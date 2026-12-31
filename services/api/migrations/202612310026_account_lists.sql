-- +goose Up
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.community_read(viewer uuid, avatar_base text, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE cmd text:=req->>'action'; target text:=req->>'target'; typ text:=req->>'kind'; lang text:=req->>'locale';
 page_start int:=(req->>'page')::int*20; result jsonb:='{}'; records jsonb; person_id uuid:=viewer;
 author community_authors; entity community_targets; sort_key text:=req->>'sort'; focus_id text:=req->>'id';
BEGIN
 IF cmd='messages' THEN RETURN message_page(viewer,req);
 ELSIF cmd='settings' THEN
   RETURN jsonb_build_object('profile',coalesce(p.profile,true),'history',coalesce(p.history,false),
    'credit',coalesce(p.credit,false),'likes',coalesce(p.likes,true),
    'limit',(SELECT reason FROM community_limits WHERE person=viewer AND (until_at IS NULL OR until_at>now())))
    FROM (SELECT viewer AS id) v LEFT JOIN community_preferences p ON p.owner=v.id;
 ELSIF cmd='search' THEN
   WITH candidates AS (
     SELECT t AS entity,substring(a.url FROM '^https?://([^/:?#]+)') AS domain
     FROM community_targets t
     LEFT JOIN site_public_navigation s ON t.kind='site' AND s.id=t.id AND s.visit_allowed
     LEFT JOIN site_addresses a ON a.site_id=s.id AND a.kind='primary' AND a.active
     WHERE t.kind=typ AND (target<>'' AND t.public_id=target OR target='' AND (
       t.public_id=req->>'q' OR position(lower(req->>'q') in lower(substring(a.url FROM '^https?://([^/:?#]+)')))>0
       OR t.kind='site' AND EXISTS(SELECT FROM site_localizations WHERE site_id=t.id AND position(lower(req->>'q') in lower(name))>0)
       OR t.kind='game' AND EXISTS(SELECT FROM game_published_localizations WHERE game_id=t.id AND position(lower(req->>'q') in lower(name))>0)))
     ORDER BY t.public_id LIMIT 20
   )
   SELECT jsonb_agg(community_label(c.entity,lang,true)||jsonb_build_object('domain',domain)
     ORDER BY (c.entity).public_id) INTO records FROM candidates c;
   RETURN jsonb_build_object('items',coalesce(records,'[]'));
 ELSIF cmd IN ('profile','history') THEN
   SELECT * INTO author FROM community_authors a WHERE a.uid=(req->>'uid')::integer AND (a.profile OR a.id=viewer);
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   person_id:=author.id;
   result:=jsonb_build_object('author',community_identity(author,avatar_base),'history',author.history);
   IF cmd='history' AND NOT author.history THEN RAISE EXCEPTION 'support_missing'; END IF;
 END IF;
 IF cmd IN ('profile','contributions') THEN
   WITH facts AS MATERIALIZED (
    SELECT s.ticket,s.kind,s.accepted_at,s.credit,array_agg(x ORDER BY x.public_id) FILTER(WHERE x.public_id IS NOT NULL) AS links
    FROM support_tickets t JOIN submissions s ON s.ticket=t.id
    LEFT JOIN contribution_links l ON l.ticket=t.id
    LEFT JOIN community_targets x ON x.public_id=coalesce(l.site,l.game) AND (x.kind='site')=(l.site IS NOT NULL)
    WHERE t.owner=person_id AND s.outcome='accepted' AND (cmd='contributions' OR s.credit)
    GROUP BY s.ticket HAVING cmd='contributions' OR count(x.public_id)>0
   ), matched AS (
     SELECT * FROM facts WHERE cmd='profile' OR coalesce(typ,'')=''
       OR (typ='site' AND kind IN ('site','site_fix'))
       OR (typ='game' AND kind IN ('game','game_fix'))
   ), batch AS (SELECT * FROM matched ORDER BY accepted_at DESC,ticket LIMIT 21 OFFSET page_start)
   SELECT result||CASE WHEN cmd='contributions' THEN jsonb_build_object('all',(SELECT count(*) FROM facts)) ELSE '{}'::jsonb END
     ||jsonb_build_object('total',(SELECT count(*) FROM matched),'sites',(SELECT count(*) FROM facts WHERE kind IN ('site','site_fix'))),
     jsonb_agg(jsonb_build_object('kind',b.kind,'accepted_at',b.accepted_at,
       'targets',(SELECT jsonb_agg(community_label(x,lang,cmd='contributions') ORDER BY x.public_id) FROM unnest(b.links) x))
       || CASE WHEN cmd='contributions' THEN jsonb_build_object('ticket',b.ticket,'credit',b.credit) ELSE '{}' END
       ORDER BY accepted_at DESC,ticket)
   INTO result,records FROM batch b;
 ELSIF cmd IN ('mine','history') THEN
   WITH eligible AS MATERIALIZED (
     SELECT v.id,v.created_at,v.positive,t.kind,t.public_id FROM community_reviews v JOIN community_targets t
       ON t.public_id=coalesce(v.site,v.game) AND (t.kind='site')=(v.site IS NOT NULL)
     WHERE v.author=person_id AND v.status<>'deleted' AND (cmd='mine' OR v.status='published' AND v.body<>'')
   ), matched AS (
     SELECT * FROM eligible e WHERE (typ='' OR typ=e.kind)
       AND ((req->>'positive') IS NULL OR e.positive=(req->>'positive')::boolean)
   ), batch AS (
     SELECT * FROM matched ORDER BY (id=focus_id) DESC,created_at DESC,id DESC LIMIT 21 OFFSET page_start
   )
   SELECT result||jsonb_build_object('total',(SELECT count(*) FROM matched),'all',(SELECT count(*) FROM eligible),
     'yes',(SELECT count(*) FROM eligible WHERE positive)),
     jsonb_agg(community_review_item(r,viewer,avatar_base)||jsonb_build_object('target',community_label(x,lang,true))
       ORDER BY (r.id=focus_id) DESC,r.created_at DESC,r.id DESC)
   INTO result,records FROM batch b JOIN community_reviews r ON r.id=b.id
     JOIN community_targets x ON x.public_id=b.public_id AND x.kind=b.kind;
 ELSE
   SELECT * INTO entity FROM community_targets WHERE kind=typ AND public_id=target;
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   IF cmd='contributors' THEN
     SELECT jsonb_agg(community_identity(a,avatar_base)||jsonb_build_object('recommended',z.recommended,'corrected',z.corrected)
      ORDER BY z.recommended DESC,a.uid) INTO records
     FROM (SELECT t.owner,bool_or(s.kind=typ) recommended,bool_or(s.kind<>typ) corrected FROM contribution_links l
       JOIN submissions s ON s.ticket=l.ticket JOIN support_tickets t ON t.id=s.ticket
       WHERE (CASE WHEN typ='site' THEN l.site ELSE l.game END)=target AND t.owner IS NOT NULL AND s.credit AND s.outcome='accepted'
       GROUP BY t.owner) z JOIN community_authors a ON a.id=z.owner;
     RETURN jsonb_build_object('items',coalesce(records,'[]'));
   END IF;
   SELECT jsonb_build_object('yes',count(*) FILTER(WHERE positive),'no',count(*) FILTER(WHERE NOT positive),
      'texts',count(*) FILTER(WHERE body<>'')) INTO result FROM visible_reviews
    WHERE coalesce(site,game)=target AND (site IS NOT NULL)=(typ='site');
   IF cmd='summary' THEN RETURN result; END IF;
   SELECT result||jsonb_build_object('own',(SELECT community_review_item(v,viewer,avatar_base) FROM community_reviews v
      WHERE v.author=viewer AND v.status<>'deleted' AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=(typ='site'))) INTO result;
   WITH candidates AS (
     SELECT v AS entry,CASE WHEN sort_key='popular' THEN
        (SELECT count(*) FROM review_likes l JOIN community_authors a ON a.id=l.person WHERE l.review=v.id) END AS popularity
     FROM community_reviews v JOIN community_authors a ON a.id=v.author
     WHERE v.status='published' AND v.body<>'' AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=(typ='site')
       AND ((req->>'positive') IS NULL OR v.positive=(req->>'positive')::boolean)
   ), batch AS (
     SELECT entry,row_number() OVER (ORDER BY ((entry).id=focus_id) DESC,popularity DESC,
        CASE WHEN sort_key='oldest' THEN (entry).created_at END,(entry).created_at DESC,(entry).id DESC) AS seq
     FROM candidates ORDER BY seq LIMIT 21 OFFSET page_start
   )
   SELECT jsonb_agg(community_review_item(entry,viewer,avatar_base) ORDER BY seq) INTO records FROM batch;
 END IF;
 RETURN result||jsonb_build_object('items',coalesce(records-20,'[]'),'more',coalesce(jsonb_array_length(records)>20,false));
END
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_view(account_id uuid, guest_key text, staff boolean, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE key_id text:=nullif(req->>'id',''); t support_tickets%ROWTYPE; rows_json jsonb; meta jsonb; term text:=coalesce(req->>'q','');
 filter_state text:=coalesce(req->>'status',''); reverse_sort boolean:=staff AND coalesce(req->>'sort','')='oldest';
 skip_rows int:=greatest(coalesce((req->>'page')::int,1)-1,0)*20;
BEGIN
 IF key_id IS NULL THEN
   IF NOT staff AND account_id IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
   WITH matching AS NOT MATERIALIZED (
     SELECT a.id, a.updated_at, a.activity_at, jsonb_build_object('id',a.id,'number',a.number,'title',a.title,'category',a.category,'kind',a.kind,
       'status',a.status,'created',a.created_at,'updated',CASE WHEN staff THEN a.updated_at ELSE a.activity_at END,
       'unread',a.unread) || CASE WHEN staff THEN jsonb_build_object('priority',a.priority,'uid',u.uid,
       'name',u.display_name,'assigned',a.assigned,'anonymous',a.guest IS NOT NULL) WHEN a.kind='submission' THEN jsonb_build_object('outcome',s.outcome) ELSE '{}' END AS item
     FROM support_tickets a LEFT JOIN users u ON u.id=a.owner LEFT JOIN submissions s ON s.ticket=a.id
     WHERE (staff OR a.owner=account_id)
       AND (staff OR coalesce(req->>'kind','')='' OR (req->>'kind' IN ('feedback','submission') AND a.kind=req->>'kind'))
       AND (filter_state='' OR a.status=filter_state OR filter_state='done' AND a.status IN ('closed','resolved','cancelled'))
       AND (term='' OR a.number::text=ltrim(term,'#') OR position(lower(term) in lower(a.title))>0
            OR staff AND (u.uid::text=term OR EXISTS(SELECT FROM support_history h WHERE h.ticket=a.id AND h.revision=1 AND position(lower(term) in lower(h.body))>0)))
       AND (NOT staff OR (coalesce(req->>'assigned','')='' OR a.assigned::text=req->>'assigned')
         AND (coalesce(req->>'category','')='' OR a.category=req->>'category')
         AND (coalesce(req->>'relation','')='' OR req->>'relation'='decision' AND (a.kind='appeal' OR EXISTS(SELECT FROM share_decisions WHERE report=a.id))
           OR req->>'relation'='duplicate' AND (a.related IS NOT NULL OR EXISTS(SELECT FROM support_tickets WHERE related=a.id)))
         AND (coalesce(req->>'kind','')='' OR a.kind=req->>'kind')
         AND (coalesce(req->>'priority','')='' OR a.priority::text=req->>'priority'))
   ), page AS (
     SELECT item FROM matching a
     ORDER BY CASE WHEN reverse_sort THEN a.updated_at END,
       CASE WHEN staff THEN a.updated_at ELSE a.activity_at END DESC,a.id DESC LIMIT 21 OFFSET skip_rows
   )
   SELECT jsonb_build_object('items',items-20,'more',jsonb_array_length(items)>20)
     || CASE WHEN staff THEN '{}'::jsonb ELSE jsonb_build_object('total',(SELECT count(*) FROM matching)) END
   INTO rows_json FROM (SELECT coalesce(jsonb_agg(item),'[]') AS items FROM page) batch;
   RETURN rows_json;
 END IF;
 SELECT * INTO t FROM support_tickets WHERE id=key_id AND (staff OR owner=account_id OR guest=guest_key) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
 IF NOT staff AND t.unread AND skip_rows=0 THEN UPDATE support_tickets SET unread=false WHERE id=t.id AND revision=t.revision; END IF;
 meta:=jsonb_build_object('id',t.id,'number',t.number,'title',t.title,'category',t.category,'kind',t.kind,
    'source',t.source,'page',t.page,'status',t.status,'created',t.created_at,'updated',t.activity_at,'result',t.result,
    'target',t.object_type,'revision',CASE WHEN staff THEN t.revision ELSE t.public_revision END,
    'publisher',official_publisher());
 IF t.kind='submission' THEN
   meta:=meta||jsonb_build_object('submission',(SELECT to_jsonb(s)-'ticket' ||
    CASE WHEN staff THEN jsonb_build_object('targets',coalesce((SELECT jsonb_agg(coalesce(site,game)) FROM contribution_links WHERE ticket=t.id),'[]'),
      'related',(SELECT coalesce(jsonb_agg(z),'[]') FROM (
        SELECT a.id,a.number,a.status FROM submissions b JOIN support_tickets a ON a.id=b.ticket
        WHERE b.ticket<>t.id AND b.kind=s.kind AND coalesce(b.identifier,b.site,b.game)=coalesce(s.identifier,s.site,s.game)
        ORDER BY a.number LIMIT 20) z)) ELSE '{}' END
    FROM submissions s WHERE s.ticket=t.id));
 ELSIF staff AND t.kind='review' THEN
   meta:=meta||jsonb_build_object('review',(SELECT to_jsonb(rr)-'ticket' FROM review_reports rr WHERE rr.ticket=t.id));
 END IF;
 IF staff THEN
   meta:=meta||jsonb_build_object('context',report_context(t),'assigned',t.assigned,'priority',t.priority,'related',t.related,
     'reference',t.object_type||':'||t.object_id,'anonymous',t.guest IS NOT NULL,
     'uid',(SELECT uid FROM users WHERE id=t.owner),'name',(SELECT display_name FROM users WHERE id=t.owner),
     'restriction',(SELECT jsonb_build_object('reason',reason,'until',until_at) FROM support_limits WHERE owner=t.owner AND (until_at IS NULL OR until_at>now())));
 END IF;
 WITH messages AS MATERIALIZED (
  -- Page over the conversation itself. Staff still receive the full audit trail.
  SELECT h.* FROM support_history h WHERE h.ticket=t.id AND (staff OR (NOT h.internal AND (
    (nullif(btrim(h.body),'') IS NOT NULL AND h.body IS DISTINCT FROM CASE h.action
       WHEN 'accept' THEN '投稿已采纳 · Accepted'
       WHEN 'reject' THEN '投稿未采纳 · Declined'
       WHEN 'duplicate' THEN '重复投稿 · Duplicate'
       WHEN 'revoke' THEN '贡献已撤销 · Credit revoked' END)
    OR EXISTS(SELECT FROM support_files f WHERE f.message=h.id)
  )))
  ORDER BY revision DESC LIMIT 21 OFFSET skip_rows
 ), files AS (
  SELECT message,jsonb_agg(jsonb_build_object('id',id,'bytes',bytes,'mime',mime,'expired',removing) ORDER BY created_at) AS attachments
  FROM support_files WHERE message IN (SELECT id FROM messages) GROUP BY message
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',h.id,'action',CASE WHEN NOT staff AND h.action='claim' THEN 'status' ELSE h.action END,
 'official',h.actor IS NOT NULL,'body',h.body,'status',h.status,'previous',h.previous,'at',h.occurred_at,'files',coalesce(f.attachments,'[]'))
 || CASE WHEN staff THEN jsonb_build_object('staff',h.actor_name,'actor',h.actor,'internal',h.internal,'detail',h.detail) ELSE '{}' END ORDER BY h.revision DESC),'[]')
 INTO rows_json FROM messages h LEFT JOIN files f ON f.message=h.id;
 RETURN meta||jsonb_build_object('history',rows_json-20,'more',jsonb_array_length(rows_json)>20);
END $function$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_view(account_id uuid, guest_key text, staff boolean, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE key_id text:=nullif(req->>'id',''); t support_tickets%ROWTYPE; rows_json jsonb; meta jsonb; term text:=coalesce(req->>'q','');
 filter_state text:=coalesce(req->>'status',''); reverse_sort boolean:=staff AND coalesce(req->>'sort','')='oldest';
 skip_rows int:=greatest(coalesce((req->>'page')::int,1)-1,0)*20;
BEGIN
 IF key_id IS NULL THEN
   IF NOT staff AND account_id IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
   WITH matching AS NOT MATERIALIZED (
     SELECT a.id, a.updated_at, a.activity_at, jsonb_build_object('id',a.id,'number',a.number,'title',a.title,'category',a.category,'kind',a.kind,
       'status',a.status,'created',a.created_at,'updated',CASE WHEN staff THEN a.updated_at ELSE a.activity_at END,
       'unread',a.unread) || CASE WHEN staff THEN jsonb_build_object('priority',a.priority,'uid',u.uid,
       'name',u.display_name,'assigned',a.assigned,'anonymous',a.guest IS NOT NULL) WHEN a.kind='submission' THEN jsonb_build_object('outcome',s.outcome) ELSE '{}' END AS item
     FROM support_tickets a LEFT JOIN users u ON u.id=a.owner LEFT JOIN submissions s ON s.ticket=a.id
     WHERE (staff OR a.owner=account_id)
       AND (filter_state='' OR a.status=filter_state OR filter_state='done' AND a.status IN ('closed','resolved','cancelled'))
       AND (term='' OR a.number::text=ltrim(term,'#') OR position(lower(term) in lower(a.title))>0
            OR staff AND (u.uid::text=term OR EXISTS(SELECT FROM support_history h WHERE h.ticket=a.id AND h.revision=1 AND position(lower(term) in lower(h.body))>0)))
       AND (NOT staff OR (coalesce(req->>'assigned','')='' OR a.assigned::text=req->>'assigned')
         AND (coalesce(req->>'category','')='' OR a.category=req->>'category')
         AND (coalesce(req->>'relation','')='' OR req->>'relation'='decision' AND (a.kind='appeal' OR EXISTS(SELECT FROM share_decisions WHERE report=a.id))
           OR req->>'relation'='duplicate' AND (a.related IS NOT NULL OR EXISTS(SELECT FROM support_tickets WHERE related=a.id)))
         AND (coalesce(req->>'kind','')='' OR a.kind=req->>'kind')
         AND (coalesce(req->>'priority','')='' OR a.priority::text=req->>'priority'))
   ), page AS (
     SELECT item FROM matching a
     ORDER BY CASE WHEN reverse_sort THEN a.updated_at END,
       CASE WHEN staff THEN a.updated_at ELSE a.activity_at END DESC,a.id DESC LIMIT 21 OFFSET skip_rows
   )
   SELECT jsonb_build_object('items',items-20,'more',jsonb_array_length(items)>20)
     || CASE WHEN staff THEN '{}'::jsonb ELSE jsonb_build_object('total',(SELECT count(*) FROM matching)) END
   INTO rows_json FROM (SELECT coalesce(jsonb_agg(item),'[]') AS items FROM page) batch;
   RETURN rows_json;
 END IF;
 SELECT * INTO t FROM support_tickets WHERE id=key_id AND (staff OR owner=account_id OR guest=guest_key) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
 IF NOT staff AND t.unread AND skip_rows=0 THEN UPDATE support_tickets SET unread=false WHERE id=t.id AND revision=t.revision; END IF;
 meta:=jsonb_build_object('id',t.id,'number',t.number,'title',t.title,'category',t.category,'kind',t.kind,
    'source',t.source,'page',t.page,'status',t.status,'created',t.created_at,'updated',t.activity_at,'result',t.result,
    'target',t.object_type,'revision',CASE WHEN staff THEN t.revision ELSE t.public_revision END,
    'publisher',official_publisher());
 IF t.kind='submission' THEN
   meta:=meta||jsonb_build_object('submission',(SELECT to_jsonb(s)-'ticket' ||
    CASE WHEN staff THEN jsonb_build_object('targets',coalesce((SELECT jsonb_agg(coalesce(site,game)) FROM contribution_links WHERE ticket=t.id),'[]'),
      'related',(SELECT coalesce(jsonb_agg(z),'[]') FROM (
        SELECT a.id,a.number,a.status FROM submissions b JOIN support_tickets a ON a.id=b.ticket
        WHERE b.ticket<>t.id AND b.kind=s.kind AND coalesce(b.identifier,b.site,b.game)=coalesce(s.identifier,s.site,s.game)
        ORDER BY a.number LIMIT 20) z)) ELSE '{}' END
    FROM submissions s WHERE s.ticket=t.id));
 ELSIF staff AND t.kind='review' THEN
   meta:=meta||jsonb_build_object('review',(SELECT to_jsonb(rr)-'ticket' FROM review_reports rr WHERE rr.ticket=t.id));
 END IF;
 IF staff THEN
   meta:=meta||jsonb_build_object('context',report_context(t),'assigned',t.assigned,'priority',t.priority,'related',t.related,
     'reference',t.object_type||':'||t.object_id,'anonymous',t.guest IS NOT NULL,
     'uid',(SELECT uid FROM users WHERE id=t.owner),'name',(SELECT display_name FROM users WHERE id=t.owner),
     'restriction',(SELECT jsonb_build_object('reason',reason,'until',until_at) FROM support_limits WHERE owner=t.owner AND (until_at IS NULL OR until_at>now())));
 END IF;
 WITH messages AS MATERIALIZED (
  -- Page over the conversation itself. Staff still receive the full audit trail.
  SELECT h.* FROM support_history h WHERE h.ticket=t.id AND (staff OR (NOT h.internal AND (
    (nullif(btrim(h.body),'') IS NOT NULL AND h.body IS DISTINCT FROM CASE h.action
       WHEN 'accept' THEN '投稿已采纳 · Accepted'
       WHEN 'reject' THEN '投稿未采纳 · Declined'
       WHEN 'duplicate' THEN '重复投稿 · Duplicate'
       WHEN 'revoke' THEN '贡献已撤销 · Credit revoked' END)
    OR EXISTS(SELECT FROM support_files f WHERE f.message=h.id)
  )))
  ORDER BY revision DESC LIMIT 21 OFFSET skip_rows
 ), files AS (
  SELECT message,jsonb_agg(jsonb_build_object('id',id,'bytes',bytes,'mime',mime,'expired',removing) ORDER BY created_at) AS attachments
  FROM support_files WHERE message IN (SELECT id FROM messages) GROUP BY message
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',h.id,'action',CASE WHEN NOT staff AND h.action='claim' THEN 'status' ELSE h.action END,
 'official',h.actor IS NOT NULL,'body',h.body,'status',h.status,'previous',h.previous,'at',h.occurred_at,'files',coalesce(f.attachments,'[]'))
 || CASE WHEN staff THEN jsonb_build_object('staff',h.actor_name,'actor',h.actor,'internal',h.internal,'detail',h.detail) ELSE '{}' END ORDER BY h.revision DESC),'[]')
 INTO rows_json FROM messages h LEFT JOIN files f ON f.message=h.id;
 RETURN meta||jsonb_build_object('history',rows_json-20,'more',jsonb_array_length(rows_json)>20);
END $function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.community_read(viewer uuid, avatar_base text, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE cmd text:=req->>'action'; target text:=req->>'target'; typ text:=req->>'kind'; lang text:=req->>'locale';
 page_start int:=(req->>'page')::int*20; result jsonb:='{}'; records jsonb; person_id uuid:=viewer;
 author community_authors; entity community_targets; sort_key text:=req->>'sort'; focus_id text:=req->>'id';
BEGIN
 IF cmd='messages' THEN RETURN message_page(viewer,req);
 ELSIF cmd='settings' THEN
   RETURN jsonb_build_object('profile',coalesce(p.profile,true),'history',coalesce(p.history,false),
    'credit',coalesce(p.credit,false),'likes',coalesce(p.likes,true),
    'limit',(SELECT reason FROM community_limits WHERE person=viewer AND (until_at IS NULL OR until_at>now())))
    FROM (SELECT viewer AS id) v LEFT JOIN community_preferences p ON p.owner=v.id;
 ELSIF cmd='search' THEN
   WITH candidates AS (
     SELECT t AS entity,substring(a.url FROM '^https?://([^/:?#]+)') AS domain
     FROM community_targets t
     LEFT JOIN site_public_navigation s ON t.kind='site' AND s.id=t.id AND s.visit_allowed
     LEFT JOIN site_addresses a ON a.site_id=s.id AND a.kind='primary' AND a.active
     WHERE t.kind=typ AND (target<>'' AND t.public_id=target OR target='' AND (
       t.public_id=req->>'q' OR position(lower(req->>'q') in lower(substring(a.url FROM '^https?://([^/:?#]+)')))>0
       OR t.kind='site' AND EXISTS(SELECT FROM site_localizations WHERE site_id=t.id AND position(lower(req->>'q') in lower(name))>0)
       OR t.kind='game' AND EXISTS(SELECT FROM game_published_localizations WHERE game_id=t.id AND position(lower(req->>'q') in lower(name))>0)))
     ORDER BY t.public_id LIMIT 20
   )
   SELECT jsonb_agg(community_label(c.entity,lang,true)||jsonb_build_object('domain',domain)
     ORDER BY (c.entity).public_id) INTO records FROM candidates c;
   RETURN jsonb_build_object('items',coalesce(records,'[]'));
 ELSIF cmd IN ('profile','history') THEN
   SELECT * INTO author FROM community_authors a WHERE a.uid=(req->>'uid')::integer AND (a.profile OR a.id=viewer);
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   person_id:=author.id;
   result:=jsonb_build_object('author',community_identity(author,avatar_base),'history',author.history);
   IF cmd='history' AND NOT author.history THEN RAISE EXCEPTION 'support_missing'; END IF;
 END IF;
 IF cmd IN ('profile','contributions') THEN
   WITH facts AS MATERIALIZED (
    SELECT s.ticket,s.kind,s.accepted_at,s.credit,array_agg(x ORDER BY x.public_id) FILTER(WHERE x.public_id IS NOT NULL) AS links
    FROM support_tickets t JOIN submissions s ON s.ticket=t.id
    LEFT JOIN contribution_links l ON l.ticket=t.id
    LEFT JOIN community_targets x ON x.public_id=coalesce(l.site,l.game) AND (x.kind='site')=(l.site IS NOT NULL)
    WHERE t.owner=person_id AND s.outcome='accepted' AND (cmd='contributions' OR s.credit)
    GROUP BY s.ticket HAVING cmd='contributions' OR count(x.public_id)>0
   ), batch AS (SELECT * FROM facts ORDER BY accepted_at DESC,ticket LIMIT 21 OFFSET page_start)
   SELECT result||jsonb_build_object('total',(SELECT count(*) FROM facts),'sites',(SELECT count(*) FROM facts WHERE kind IN ('site','site_fix'))),
     jsonb_agg(jsonb_build_object('kind',b.kind,'accepted_at',b.accepted_at,
       'targets',(SELECT jsonb_agg(community_label(x,lang,cmd='contributions') ORDER BY x.public_id) FROM unnest(b.links) x))
       || CASE WHEN cmd='contributions' THEN jsonb_build_object('ticket',b.ticket,'credit',b.credit) ELSE '{}' END
       ORDER BY accepted_at DESC,ticket)
   INTO result,records FROM batch b;
 ELSIF cmd IN ('mine','history') THEN
   WITH eligible AS MATERIALIZED (
     SELECT v.id,v.created_at,v.positive,t.kind,t.public_id FROM community_reviews v JOIN community_targets t
       ON t.public_id=coalesce(v.site,v.game) AND (t.kind='site')=(v.site IS NOT NULL)
     WHERE v.author=person_id AND v.status<>'deleted' AND (cmd='mine' OR v.status='published' AND v.body<>'')
   ), matched AS (
     SELECT * FROM eligible e WHERE (typ='' OR typ=e.kind)
       AND ((req->>'positive') IS NULL OR e.positive=(req->>'positive')::boolean)
   ), batch AS (
     SELECT * FROM matched ORDER BY (id=focus_id) DESC,created_at DESC,id DESC LIMIT 21 OFFSET page_start
   )
   SELECT result||jsonb_build_object('total',(SELECT count(*) FROM matched),'all',(SELECT count(*) FROM eligible),
     'yes',(SELECT count(*) FROM eligible WHERE positive)),
     jsonb_agg(community_review_item(r,viewer,avatar_base)||jsonb_build_object('target',community_label(x,lang,true))
       ORDER BY (r.id=focus_id) DESC,r.created_at DESC,r.id DESC)
   INTO result,records FROM batch b JOIN community_reviews r ON r.id=b.id
     JOIN community_targets x ON x.public_id=b.public_id AND x.kind=b.kind;
 ELSE
   SELECT * INTO entity FROM community_targets WHERE kind=typ AND public_id=target;
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   IF cmd='contributors' THEN
     SELECT jsonb_agg(community_identity(a,avatar_base)||jsonb_build_object('recommended',z.recommended,'corrected',z.corrected)
      ORDER BY z.recommended DESC,a.uid) INTO records
     FROM (SELECT t.owner,bool_or(s.kind=typ) recommended,bool_or(s.kind<>typ) corrected FROM contribution_links l
       JOIN submissions s ON s.ticket=l.ticket JOIN support_tickets t ON t.id=s.ticket
       WHERE (CASE WHEN typ='site' THEN l.site ELSE l.game END)=target AND t.owner IS NOT NULL AND s.credit AND s.outcome='accepted'
       GROUP BY t.owner) z JOIN community_authors a ON a.id=z.owner;
     RETURN jsonb_build_object('items',coalesce(records,'[]'));
   END IF;
   SELECT jsonb_build_object('yes',count(*) FILTER(WHERE positive),'no',count(*) FILTER(WHERE NOT positive),
      'texts',count(*) FILTER(WHERE body<>'')) INTO result FROM visible_reviews
    WHERE coalesce(site,game)=target AND (site IS NOT NULL)=(typ='site');
   IF cmd='summary' THEN RETURN result; END IF;
   SELECT result||jsonb_build_object('own',(SELECT community_review_item(v,viewer,avatar_base) FROM community_reviews v
      WHERE v.author=viewer AND v.status<>'deleted' AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=(typ='site'))) INTO result;
   WITH candidates AS (
     SELECT v AS entry,CASE WHEN sort_key='popular' THEN
        (SELECT count(*) FROM review_likes l JOIN community_authors a ON a.id=l.person WHERE l.review=v.id) END AS popularity
     FROM community_reviews v JOIN community_authors a ON a.id=v.author
     WHERE v.status='published' AND v.body<>'' AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=(typ='site')
       AND ((req->>'positive') IS NULL OR v.positive=(req->>'positive')::boolean)
   ), batch AS (
     SELECT entry,row_number() OVER (ORDER BY ((entry).id=focus_id) DESC,popularity DESC,
        CASE WHEN sort_key='oldest' THEN (entry).created_at END,(entry).created_at DESC,(entry).id DESC) AS seq
     FROM candidates ORDER BY seq LIMIT 21 OFFSET page_start
   )
   SELECT jsonb_agg(community_review_item(entry,viewer,avatar_base) ORDER BY seq) INTO records FROM batch;
 END IF;
 RETURN result||jsonb_build_object('items',coalesce(records-20,'[]'),'more',coalesce(jsonb_array_length(records)>20,false));
END
$function$;
-- +goose StatementEnd
