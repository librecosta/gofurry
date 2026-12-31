-- +goose Up
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.community_read(viewer uuid, avatar_base text, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE cmd text:=req->>'action'; target text:=req->>'target'; typ text:=req->>'kind'; lang text:=req->>'locale';
 page_size int:=CASE WHEN cmd='reviews' THEN 12 ELSE 20 END;
 page_start int:=coalesce((req->>'page')::int,0)*page_size; result jsonb:='{}'; records jsonb; person_id uuid:=viewer;
 author community_authors; entity community_targets; sort_key text:=req->>'sort'; focus_id text:=req->>'id';
BEGIN
 IF cmd='services' THEN RETURN jsonb_build_object('restrictions',service_details(viewer)); ELSIF cmd='messages' THEN RETURN message_page(viewer,req);
 ELSIF cmd='overview' THEN
   IF viewer IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
   -- Same visible, non-deleted set as mine. Count accepted tickets before any link expansion.
   RETURN jsonb_build_object(
     'reviews',(SELECT jsonb_build_object('total',count(*),'recommended',count(*) FILTER (WHERE v.positive))
       FROM community_reviews v JOIN community_targets t
         ON t.public_id=coalesce(v.site,v.game) AND (t.kind='site')=(v.site IS NOT NULL)
       WHERE v.author=viewer AND v.status<>'deleted'),
     'contributions',(SELECT jsonb_build_object('total',count(*),'sites',count(*) FILTER (WHERE s.kind IN ('site','site_fix')))
       FROM support_tickets t JOIN submissions s ON s.ticket=t.id
       WHERE t.owner=viewer AND s.outcome='accepted'),
     'tickets',(SELECT jsonb_build_object('total',count(*),
       'active',count(*) FILTER (WHERE status IN ('open','in_progress','waiting')),
       'waiting',count(*) FILTER (WHERE status='waiting')) FROM support_tickets WHERE owner=viewer));
 ELSIF cmd='settings' THEN
   RETURN jsonb_build_object('profile',coalesce(p.profile,true),'history',coalesce(p.history,false),
    'show_contribution_history',coalesce(p.show_contribution_history,true),
    'show_membership',coalesce(p.show_membership,true),
    'credit',coalesce(p.credit,false),'likes',coalesce(p.likes,true),
    'limit',(SELECT explanation FROM current_restrictions WHERE person=viewer AND subject='product' AND product='main'))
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
   SELECT * INTO author FROM community_authors a WHERE a.uid=(req->>'uid')::integer AND a.profile;
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   person_id:=author.id;
   result:=jsonb_build_object('author',community_identity(author,avatar_base),'history',author.history);
   IF cmd='profile' AND EXISTS(SELECT FROM community_preferences WHERE owner=person_id AND NOT show_contribution_history) THEN
     RETURN result || jsonb_build_object('contributions_hidden',true);
   END IF;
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
     jsonb_agg((CASE WHEN cmd='mine' THEN community_review_item(r,viewer,avatar_base) ELSE public_review(r,viewer,avatar_base) END)||jsonb_build_object('target',community_label(x,lang,true))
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
      'texts',count(*) FILTER(WHERE body<>''),
      'text_yes',count(*) FILTER(WHERE body<>'' AND positive)) INTO result FROM visible_reviews
    WHERE coalesce(site,game)=target AND (site IS NOT NULL)=(typ='site');
   IF cmd='summary' THEN RETURN result; END IF;
   SELECT result||jsonb_build_object('own',(SELECT community_review_item(v,viewer,avatar_base) FROM community_reviews v
      WHERE v.author=viewer AND v.status<>'deleted' AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=(typ='site'))) INTO result;
   WITH candidates AS (
     SELECT v AS entry,CASE WHEN sort_key='popular' AND v.status='published' AND service_status(v.author,'main')<>'banned' THEN
        (SELECT count(*) FROM review_likes l JOIN community_authors a ON a.id=l.person WHERE l.review=v.id) END AS popularity
     FROM community_reviews v JOIN account_lifecycle a ON a.id=v.author AND a.state='active' AND a.close_at IS NULL
     WHERE v.status IN ('published','banned') AND v.body<>'' AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=(typ='site')
       AND ((req->>'positive') IS NULL OR v.status='published' AND service_status(v.author,'main')<>'banned' AND v.positive=(req->>'positive')::boolean)
   ), batch AS (
     SELECT entry,row_number() OVER (ORDER BY ((entry).id=focus_id) DESC,popularity DESC NULLS LAST,
        CASE WHEN sort_key='oldest' THEN (entry).created_at END,(entry).created_at DESC,(entry).id DESC) AS seq
     FROM candidates ORDER BY seq LIMIT (page_size+1) OFFSET page_start
   )
   SELECT jsonb_agg(public_review(entry,viewer,avatar_base) ORDER BY seq) INTO records FROM batch;
 END IF;
 RETURN result||jsonb_build_object('items',coalesce(records-page_size,'[]'),'more',coalesce(jsonb_array_length(records)>page_size,false));
END
$function$;
-- +goose StatementEnd

-- +goose Down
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
 IF cmd='services' THEN RETURN jsonb_build_object('restrictions',service_details(viewer)); ELSIF cmd='messages' THEN RETURN message_page(viewer,req);
 ELSIF cmd='overview' THEN
   IF viewer IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
   -- Same visible, non-deleted set as mine. Count accepted tickets before any link expansion.
   RETURN jsonb_build_object(
     'reviews',(SELECT jsonb_build_object('total',count(*),'recommended',count(*) FILTER (WHERE v.positive))
       FROM community_reviews v JOIN community_targets t
         ON t.public_id=coalesce(v.site,v.game) AND (t.kind='site')=(v.site IS NOT NULL)
       WHERE v.author=viewer AND v.status<>'deleted'),
     'contributions',(SELECT jsonb_build_object('total',count(*),'sites',count(*) FILTER (WHERE s.kind IN ('site','site_fix')))
       FROM support_tickets t JOIN submissions s ON s.ticket=t.id
       WHERE t.owner=viewer AND s.outcome='accepted'),
     'tickets',(SELECT jsonb_build_object('total',count(*),
       'active',count(*) FILTER (WHERE status IN ('open','in_progress','waiting')),
       'waiting',count(*) FILTER (WHERE status='waiting')) FROM support_tickets WHERE owner=viewer));
 ELSIF cmd='settings' THEN
   RETURN jsonb_build_object('profile',coalesce(p.profile,true),'history',coalesce(p.history,false),
    'show_contribution_history',coalesce(p.show_contribution_history,true),
    'show_membership',coalesce(p.show_membership,true),
    'credit',coalesce(p.credit,false),'likes',coalesce(p.likes,true),
    'limit',(SELECT explanation FROM current_restrictions WHERE person=viewer AND subject='product' AND product='main'))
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
   SELECT * INTO author FROM community_authors a WHERE a.uid=(req->>'uid')::integer AND a.profile;
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   person_id:=author.id;
   result:=jsonb_build_object('author',community_identity(author,avatar_base),'history',author.history);
   IF cmd='profile' AND EXISTS(SELECT FROM community_preferences WHERE owner=person_id AND NOT show_contribution_history) THEN
     RETURN result || jsonb_build_object('contributions_hidden',true);
   END IF;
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
     jsonb_agg((CASE WHEN cmd='mine' THEN community_review_item(r,viewer,avatar_base) ELSE public_review(r,viewer,avatar_base) END)||jsonb_build_object('target',community_label(x,lang,true))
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
     SELECT v AS entry,CASE WHEN sort_key='popular' AND v.status='published' AND service_status(v.author,'main')<>'banned' THEN
        (SELECT count(*) FROM review_likes l JOIN community_authors a ON a.id=l.person WHERE l.review=v.id) END AS popularity
     FROM community_reviews v JOIN account_lifecycle a ON a.id=v.author AND a.state='active' AND a.close_at IS NULL
     WHERE v.status IN ('published','banned') AND v.body<>'' AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=(typ='site')
       AND ((req->>'positive') IS NULL OR v.status='published' AND service_status(v.author,'main')<>'banned' AND v.positive=(req->>'positive')::boolean)
   ), batch AS (
     SELECT entry,row_number() OVER (ORDER BY ((entry).id=focus_id) DESC,popularity DESC,
        CASE WHEN sort_key='oldest' THEN (entry).created_at END,(entry).created_at DESC,(entry).id DESC) AS seq
     FROM candidates ORDER BY seq LIMIT 21 OFFSET page_start
   )
   SELECT jsonb_agg(public_review(entry,viewer,avatar_base) ORDER BY seq) INTO records FROM batch;
 END IF;
 RETURN result||jsonb_build_object('items',coalesce(records-20,'[]'),'more',coalesce(jsonb_array_length(records)>20,false));
END
$function$;
-- +goose StatementEnd
