-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION message_index(person uuid)
RETURNS TABLE(id uuid, number bigint, published_at timestamptz, source text, seen boolean)
LANGUAGE sql STABLE AS $function$
 SELECT e.id,e.number,e.published_at,
   CASE WHEN e.topic='announcement' THEN 'official'
        WHEN e.topic='community' AND e.community_ref IS NOT NULL THEN 'community'
        WHEN h.action IN ('restrict','release') THEN 'system'
        WHEN t.kind='submission' THEN 'submission'
        WHEN t.kind IS NOT NULL THEN 'support'
        ELSE 'system' END,
   s.read_at IS NOT NULL
 FROM inbox_visible(person) e
 LEFT JOIN inbox_state s ON s.owner=person AND s.event=e.id
 LEFT JOIN support_tickets t ON e.topic='ticket' AND t.id=e.ticket AND t.owner=person
 LEFT JOIN support_history h ON h.ticket=t.id AND h.id=e.ticket_event
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION message_page(person uuid,req jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $function$
DECLARE channel text:=req->>'source'; focus uuid:=(req->>'message')::uuid;
 direction text:=req->>'direction'; edge bigint:=nullif((req->>'cursor')::bigint,0);
 stamp timestamptz:=(req->>'stamp')::timestamptz; lang text:=req->>'locale';
BEGIN
 IF person IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
 IF channel='' THEN
   RETURN (WITH recent AS (
     SELECT i.*,count(*) FILTER(WHERE NOT seen) OVER (PARTITION BY source) unread,
       row_number() OVER (PARTITION BY source ORDER BY published_at DESC,number DESC) pos
     FROM message_index(person) i
   )
   SELECT jsonb_build_object('through',(SELECT last_number FROM inbox_clock),
    'focus',(SELECT source FROM recent WHERE id=focus),
    'sources',coalesce(jsonb_agg(jsonb_build_object('source',i.source,'unread',i.unread,
     'published_at',i.published_at,'topic',e.topic,'texts',(SELECT jsonb_object_agg(k,jsonb_build_object('title',v->'title'))
       FROM jsonb_each(e.texts) t(k,v)),'resolved',e.resolved_at IS NOT NULL)
     ORDER BY i.published_at DESC,i.number DESC),'[]'))
   FROM recent i JOIN inbox_events e USING(id) WHERE i.pos=1);
 END IF;
 -- Seek to an explicit event or the first unread, without loading intervening pages.
 IF direction='' THEN
   IF focus IS NOT NULL OR channel NOT IN ('official','system') THEN
     SELECT i.published_at,i.number INTO stamp,edge FROM message_index(person) i
     WHERE source=channel AND CASE WHEN focus IS NULL THEN NOT i.seen ELSE i.id=focus END
     ORDER BY i.published_at,i.number LIMIT 1;
     IF focus IS NOT NULL AND edge IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
   END IF;
   IF edge IS NULL THEN direction:='older'; stamp:='infinity'; edge:=0; END IF;
 END IF;
 RETURN (WITH pool AS MATERIALIZED (
    SELECT * FROM message_index(person) WHERE source=channel
 ), batch AS MATERIALIZED (
   (SELECT * FROM pool WHERE direction<>'newer' AND (published_at,number)<(stamp,edge)
    ORDER BY published_at DESC,number DESC LIMIT CASE WHEN direction='' THEN 8 ELSE 20 END)
   UNION ALL
   (SELECT * FROM pool WHERE direction<>'older' AND ((published_at,number)>(stamp,edge) OR direction='' AND number=edge)
    ORDER BY published_at,number LIMIT CASE WHEN direction='' THEN 12 ELSE 20 END)
 ), items AS (
   SELECT b.number,b.published_at,jsonb_build_object(
     'id',e.id,'number',e.number,'read',b.seen,'published_at',e.published_at,'topic',e.topic,
     'resolved',e.resolved_at IS NOT NULL,'day',e.day_number,'texts',
       CASE WHEN p.live IS NOT NULL AND p.kind<>'notice' THEN
         (SELECT jsonb_object_agg(k,v-'html') FROM jsonb_each(e.texts) a(k,v))
         ELSE e.texts END,
     'slug',CASE WHEN p.live IS NOT NULL AND p.kind<>'notice' THEN p.slug END,'kind',p.kind,
     'ticket',t.id,'title',t.title,'reply',left(h.body,240),'community',r.id,
     'accepted',s.outcome='accepted' AND h.action IN ('accept','amend'),
     'targets',(SELECT jsonb_agg(community_label(x,lang,true) ORDER BY x.public_id)
       FROM community_targets x JOIN (
          SELECT site,game FROM contribution_links WHERE ticket=s.ticket AND s.outcome='accepted' AND h.action IN ('accept','amend')
          UNION SELECT s.site,s.game WHERE s.site IS NOT NULL OR s.game IS NOT NULL
          UNION SELECT r.site,r.game WHERE r.id IS NOT NULL
       ) l ON x.public_id=coalesce(l.site,l.game) AND (x.kind='site')=(l.site IS NOT NULL))
   ) AS item
   FROM batch b JOIN inbox_events e ON e.id=b.id
   LEFT JOIN publications p ON p.id=e.entry
   LEFT JOIN support_tickets t ON t.id=e.ticket AND t.owner=person
   LEFT JOIN support_history h ON h.id=e.ticket_event AND h.ticket=t.id AND NOT h.internal
   LEFT JOIN submissions s ON s.ticket=t.id
   LEFT JOIN community_reviews r ON r.id=e.community_ref AND r.author=person AND r.status<>'deleted'
 )
 SELECT jsonb_build_object('anchor',CASE WHEN direction='' THEN edge END,
   'older',EXISTS(SELECT FROM pool WHERE (published_at,number)<(SELECT published_at,number FROM batch ORDER BY published_at,number LIMIT 1)),
   'newer',EXISTS(SELECT FROM pool WHERE (published_at,number)>(SELECT published_at,number FROM batch ORDER BY published_at DESC,number DESC LIMIT 1)),
   'items',coalesce(jsonb_agg(item ORDER BY published_at,number),'[]')) FROM items);
END
$function$;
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

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.community_manage(entry text, operator_id uuid, cmd text, req jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
AS $function$
DECLARE expected bigint:=(req->>'revision')::bigint; message text:=req->>'reason'; next_rev bigint;
 r community_reviews; new_status text; dest uuid; until_time timestamptz;
BEGIN
 IF cmd='rule' THEN
   IF expected=0 THEN
     INSERT INTO community_rules(id,term,effect,enabled) VALUES(entry,lower(req->>'term'),req->>'effect',(req->>'enabled')::boolean)
       ON CONFLICT DO NOTHING RETURNING revision INTO next_rev;
   ELSE
     UPDATE community_rules SET enabled=(req->>'enabled')::boolean,effect=req->>'effect',revision=revision+1
       WHERE id=entry AND revision=expected RETURNING revision INTO next_rev;
   END IF;
   message:=(req->>'effect')||':'||(req->>'enabled');
 ELSIF cmd IN ('limit','restore') THEN
   SELECT author INTO dest FROM community_reviews WHERE id=entry;
   IF dest IS NULL THEN RETURN 0; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended('community:'||dest,0));
   until_time:=CASE WHEN cmd='restore' THEN now() WHEN req->>'duration'='day' THEN now()+interval '1 day'
     WHEN req->>'duration'='week' THEN now()+interval '7 days' END;
   IF expected=0 AND cmd='limit' THEN
    INSERT INTO community_limits VALUES(dest,message,until_time,1) ON CONFLICT DO NOTHING RETURNING revision INTO next_rev;
   ELSE
    UPDATE community_limits SET reason=message,until_at=until_time,revision=revision+1
      WHERE person=dest AND revision=expected RETURNING revision INTO next_rev;
   END IF;
   IF next_rev IS NOT NULL THEN
    PERFORM community_notice(dest,NULL,NULL,CASE WHEN cmd='restore' THEN '社区互动已恢复' ELSE '社区互动已受限' END,
      CASE WHEN cmd='restore' THEN 'Community access restored' ELSE 'Community access limited' END);
   END IF;
 ELSE
   new_status:=CASE cmd WHEN 'publish' THEN 'published' WHEN 'reject' THEN 'rejected' WHEN 'hide' THEN 'hidden' WHEN 'delete' THEN 'deleted' END;
   UPDATE community_reviews SET status=new_status,revision=revision+1,explanation=message
    WHERE id=entry AND revision=expected AND status NOT IN ('deleted',new_status) RETURNING * INTO r;
   IF NOT FOUND THEN RETURN 0; END IF;
   next_rev:=r.revision;
   IF cmd='delete' THEN DELETE FROM review_likes WHERE review=entry; END IF;
   PERFORM community_notice(r.author,entry,NULL,CASE cmd WHEN 'publish' THEN '评价审核通过' WHEN 'reject' THEN '评价审核未通过'
    WHEN 'hide' THEN '评价已隐藏' ELSE '评价已移除' END,
    CASE cmd WHEN 'publish' THEN 'Review approved' WHEN 'reject' THEN 'Review declined'
    WHEN 'hide' THEN 'Review hidden' ELSE 'Review removed' END);
 END IF;
 IF next_rev IS NULL THEN RETURN 0; END IF;
 INSERT INTO review_actions(actor,subject,command,reason,revision) VALUES(operator_id,entry,cmd,message,next_rev);
 RETURN next_rev;
END
$function$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.community_manage(entry text, operator_id uuid, cmd text, req jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
AS $function$
DECLARE expected bigint:=(req->>'revision')::bigint; message text:=req->>'reason'; next_rev bigint;
 r community_reviews; new_status text; dest uuid; until_time timestamptz;
BEGIN
 IF cmd='rule' THEN
   IF expected=0 THEN
     INSERT INTO community_rules(id,term,effect,enabled) VALUES(entry,lower(req->>'term'),req->>'effect',(req->>'enabled')::boolean)
       ON CONFLICT DO NOTHING RETURNING revision INTO next_rev;
   ELSE
     UPDATE community_rules SET enabled=(req->>'enabled')::boolean,effect=req->>'effect',revision=revision+1
       WHERE id=entry AND revision=expected RETURNING revision INTO next_rev;
   END IF;
   message:=(req->>'effect')||':'||(req->>'enabled');
 ELSIF cmd IN ('limit','restore') THEN
   SELECT author INTO dest FROM community_reviews WHERE id=entry;
   IF dest IS NULL THEN RETURN 0; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended('community:'||dest,0));
   until_time:=CASE WHEN cmd='restore' THEN now() WHEN req->>'duration'='day' THEN now()+interval '1 day'
     WHEN req->>'duration'='week' THEN now()+interval '7 days' END;
   IF expected=0 AND cmd='limit' THEN
    INSERT INTO community_limits VALUES(dest,message,until_time,1) ON CONFLICT DO NOTHING RETURNING revision INTO next_rev;
   ELSE
    UPDATE community_limits SET reason=message,until_at=until_time,revision=revision+1
      WHERE person=dest AND revision=expected RETURNING revision INTO next_rev;
   END IF;
   IF next_rev IS NOT NULL THEN
    PERFORM community_notice(dest,entry,NULL,CASE WHEN cmd='restore' THEN '社区互动已恢复' ELSE '社区互动已受限' END,
      CASE WHEN cmd='restore' THEN 'Community access restored' ELSE 'Community access limited' END);
   END IF;
 ELSE
   new_status:=CASE cmd WHEN 'publish' THEN 'published' WHEN 'reject' THEN 'rejected' WHEN 'hide' THEN 'hidden' WHEN 'delete' THEN 'deleted' END;
   UPDATE community_reviews SET status=new_status,revision=revision+1,explanation=message
    WHERE id=entry AND revision=expected AND status NOT IN ('deleted',new_status) RETURNING * INTO r;
   IF NOT FOUND THEN RETURN 0; END IF;
   next_rev:=r.revision;
   IF cmd='delete' THEN DELETE FROM review_likes WHERE review=entry; END IF;
   PERFORM community_notice(r.author,entry,NULL,CASE cmd WHEN 'publish' THEN '评价审核通过' WHEN 'reject' THEN '评价审核未通过'
    WHEN 'hide' THEN '评价已隐藏' ELSE '评价已移除' END,
    CASE cmd WHEN 'publish' THEN 'Review approved' WHEN 'reject' THEN 'Review declined'
    WHEN 'hide' THEN 'Review hidden' ELSE 'Review removed' END);
 END IF;
 IF next_rev IS NULL THEN RETURN 0; END IF;
 INSERT INTO review_actions(actor,subject,command,reason,revision) VALUES(operator_id,entry,cmd,message,next_rev);
 RETURN next_rev;
END
$function$;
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
 IF cmd='settings' THEN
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
   SELECT jsonb_agg(community_review_item(r,viewer,avatar_base)||jsonb_build_object('target',community_label(x,lang))
     ORDER BY ((r).id=focus_id) DESC,(r).created_at DESC,(r).id DESC)
   INTO records FROM (
     SELECT v AS r,t AS x FROM community_reviews v JOIN community_targets t
       ON t.public_id=coalesce(v.site,v.game) AND (t.kind='site')=(v.site IS NOT NULL)
     WHERE v.author=person_id AND v.status<>'deleted' AND (cmd='mine' OR v.status='published' AND v.body<>'')
       AND (typ='' OR typ=t.kind) AND ((req->>'positive') IS NULL OR v.positive=(req->>'positive')::boolean)
     ORDER BY (v.id=focus_id) DESC,v.created_at DESC,v.id DESC LIMIT 21 OFFSET page_start
   ) page;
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
DROP FUNCTION message_page(uuid,jsonb);
DROP FUNCTION message_index(uuid);
