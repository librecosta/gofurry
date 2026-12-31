-- +goose Up
CREATE INDEX profile_report_expiry ON profile_reports(retain_until,ticket)
 WHERE preview IS NOT NULL OR snapshot IS NOT NULL;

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
     -- Aggregate attribution once per owner. Apply visibility before taking a page.
     WITH authors AS (
       SELECT t.owner,bool_or(s.kind=typ) recommended,bool_or(s.kind<>typ) corrected
       FROM contribution_links l JOIN submissions s ON s.ticket=l.ticket JOIN support_tickets t ON t.id=s.ticket
       WHERE ((typ='site' AND l.site=target) OR (typ='game' AND l.game=target))
        AND t.owner IS NOT NULL AND s.credit AND s.outcome='accepted' GROUP BY t.owner
     ), batch AS (
       SELECT a AS person,z.recommended,z.corrected FROM authors z JOIN community_authors a ON a.id=z.owner
       ORDER BY z.recommended DESC,a.uid LIMIT (page_size+1) OFFSET page_start
     )
     SELECT jsonb_agg(community_identity(person,avatar_base)||jsonb_build_object('recommended',recommended,'corrected',corrected)
       ORDER BY recommended DESC,(person).uid) INTO records FROM batch;
     RETURN jsonb_build_object('items',coalesce(records-page_size,'[]'),'more',coalesce(jsonb_array_length(records)>page_size,false));
   END IF;
   IF page_start=0 OR NOT coalesce((req->>'append')::boolean,false) OR cmd='summary' THEN
   SELECT jsonb_build_object('yes',count(*) FILTER(WHERE positive),'no',count(*) FILTER(WHERE NOT positive),
      'texts',count(*) FILTER(WHERE body<>''),
      'text_yes',count(*) FILTER(WHERE body<>'' AND positive)) INTO result FROM visible_reviews
    WHERE coalesce(site,game)=target AND (site IS NOT NULL)=(typ='site');
   IF cmd='summary' THEN RETURN result; END IF;
   SELECT result||jsonb_build_object('own',(SELECT community_review_item(v,viewer,avatar_base) FROM community_reviews v
      WHERE v.author=viewer AND v.status<>'deleted' AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=(typ='site'))) INTO result;
   END IF;
   -- Keep full text and identities out of the sort. For popular order count
   -- eligible likes once, otherwise restrict like aggregation to the page.
   WITH candidates AS MATERIALIZED (
     SELECT v.id,v.created_at,v.positive,
       CASE WHEN v.status='banned' THEN 'review' WHEN m.state='banned' THEN 'account' END AS locked
     FROM community_reviews v JOIN account_lifecycle a ON a.id=v.author AND a.state='active' AND a.close_at IS NULL
     LEFT JOIN effective_products m ON m.person=v.author AND m.product='main'
     WHERE v.status IN ('published','banned') AND v.body<>'' AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=(typ='site')
   ), eligible AS (
     SELECT * FROM candidates WHERE req->>'positive' IS NULL OR (locked IS NULL AND positive=(req->>'positive')::boolean)
   ), ranked AS MATERIALIZED (
     SELECT e.id,count(a.id) AS popularity,bool_or(l.person=viewer) AS liked
     FROM eligible e JOIN review_likes l ON l.review=e.id JOIN community_authors a ON a.id=l.person
     WHERE sort_key='popular' AND e.locked IS NULL GROUP BY e.id
   ), batch AS MATERIALIZED (
     SELECT e.*,CASE WHEN sort_key='popular' AND e.locked IS NULL THEN coalesce(z.popularity,0) END AS popularity,z.liked
     FROM eligible e LEFT JOIN ranked z USING(id)
     ORDER BY (e.id=focus_id) DESC,popularity DESC NULLS LAST,
       CASE WHEN sort_key='oldest' THEN e.created_at END,e.created_at DESC,e.id DESC
     LIMIT (page_size+1) OFFSET page_start
   ), counts AS (
     SELECT l.review,count(*) AS likes,bool_or(l.person=viewer) AS liked
     FROM batch b JOIN review_likes l ON l.review=b.id JOIN community_authors a ON a.id=l.person
     WHERE sort_key IS DISTINCT FROM 'popular' AND b.locked IS NULL GROUP BY l.review
   )
   SELECT jsonb_agg(
     jsonb_build_object('id',r.id,'created',r.created_at,'author',CASE WHEN a.id IS NOT NULL THEN community_identity(a,avatar_base) END)
     || CASE WHEN b.locked IS NOT NULL THEN jsonb_build_object('lock',b.locked)
        ELSE jsonb_build_object('body',r.body,'positive',r.positive,'spoiler',r.spoiler,'edited',r.edited_at,
          'mine',coalesce(viewer=r.author,false),'likes',coalesce(c.likes,b.popularity,0),'liked',coalesce(c.liked,b.liked,false))
        END
     ORDER BY (b.id=focus_id) DESC,b.popularity DESC NULLS LAST,
        CASE WHEN sort_key='oldest' THEN b.created_at END,b.created_at DESC,b.id DESC)
   INTO records FROM batch b JOIN community_reviews r ON r.id=b.id
   LEFT JOIN community_authors a ON a.id=r.author LEFT JOIN counts c ON c.review=b.id;
 END IF;
 RETURN result||jsonb_build_object('items',coalesce(records-page_size,'[]'),'more',coalesce(jsonb_array_length(records)>page_size,false));
END
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.review_change(person_id uuid, entry text, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE r community_reviews; cmd text:=req->>'action'; txt text:=req->>'body'; verdict text:='published';
 desired boolean:=(req->>'positive')::boolean; reveal boolean:=(req->>'spoiler')::boolean;
 is_site boolean:=req->>'kind'='site'; target text:=req->>'target'; expected bigint:=(req->>'revision')::bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('community:'||person_id,0));
 IF (cmd='save' OR cmd='like' AND (req->>'liked')::boolean) AND service_status(person_id,'main')<>'active'
  THEN RAISE EXCEPTION 'support_limited'; END IF;
 IF NOT EXISTS(SELECT FROM community_targets WHERE kind=req->>'kind' AND public_id=target) THEN RAISE EXCEPTION 'support_missing'; END IF;
 IF cmd='like' AND NOT (req->>'liked')::boolean THEN
   DELETE FROM review_likes l USING community_reviews v WHERE l.person=person_id AND l.review=v.id AND v.id=req->>'id'
     AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=is_site;
   -- Withdrawal remains possible for hidden reviews. Disclose no counts for those.
   RETURN coalesce((SELECT jsonb_build_object('id',req->>'id','liked',false,'likes',(
     SELECT count(*) FROM review_likes l JOIN community_authors a ON a.id=l.person WHERE l.review=v.id)
   ) FROM visible_reviews v WHERE v.id=req->>'id' AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=is_site), jsonb_build_object('id',req->>'id','liked',false));
 END IF;
 IF cmd='like' THEN
   SELECT * INTO r FROM community_reviews WHERE id=req->>'id' AND status='published' AND body<>'' AND author<>person_id
    AND coalesce(site,game)=target AND (site IS NOT NULL)=is_site FOR UPDATE;
   IF NOT FOUND OR NOT EXISTS(SELECT FROM community_authors WHERE id=r.author) THEN RAISE EXCEPTION 'support_missing'; END IF;
   IF (req->>'liked')::boolean THEN
     INSERT INTO review_likes VALUES(r.id,person_id) ON CONFLICT DO NOTHING;
     IF FOUND AND coalesce((SELECT likes FROM community_preferences WHERE owner=r.author),true) THEN
       PERFORM community_notice(r.author,r.id,'like:'||r.id||':'||person_id,'有人赞了你的评测','Someone liked your review');
     END IF;
   ELSE DELETE FROM review_likes WHERE review=r.id AND person=person_id;
   END IF;
   RETURN jsonb_build_object('id',r.id,'liked',true,'likes',(
      SELECT count(*) FROM review_likes l JOIN community_authors a ON a.id=l.person WHERE l.review=r.id));
 END IF;
 SELECT * INTO r FROM community_reviews WHERE author=person_id AND status<>'deleted'
   AND coalesce(site,game)=target AND (site IS NOT NULL)=is_site FOR UPDATE;
 IF cmd='delete' THEN
   IF r.id IS NULL OR r.id<>req->>'id' OR expected<>r.revision THEN RAISE EXCEPTION 'support_conflict'; END IF;
   UPDATE community_reviews SET status='deleted',revision=revision+1 WHERE id=r.id;
   DELETE FROM review_likes WHERE review=r.id;
   RETURN jsonb_build_object('id',r.id);
 END IF;
 IF r.status='banned' THEN RAISE EXCEPTION 'support_limited'; END IF;
 IF desired IS NULL OR txt IS NULL OR length(txt)>2000 OR (reveal AND (is_site OR txt='')) THEN RAISE EXCEPTION 'support_invalid'; END IF;
 IF r.id IS NOT NULL AND r.positive=desired AND r.body=txt AND r.spoiler=reveal AND (req->>'id' IN ('',r.id)) THEN
   RETURN jsonb_build_object('id',r.id,'status',r.status);
 END IF;
 IF coalesce(r.revision,0)<>expected OR coalesce(r.id,'')<>req->>'id' THEN RAISE EXCEPTION 'support_conflict'; END IF;
 IF r.status IN ('hidden','rejected','pending') OR EXISTS(SELECT FROM community_reviews WHERE author=person_id AND status='deleted'
    AND explanation<>'' AND coalesce(site,game)=target AND (site IS NOT NULL)=is_site)
    THEN verdict:='pending'; END IF;
 SELECT coalesce((SELECT effect FROM community_rules WHERE enabled AND position(term in lower(txt))>0
    ORDER BY effect DESC LIMIT 1),verdict) INTO verdict;
 IF r.id IS NULL THEN
   INSERT INTO community_reviews(id,author,site,game,positive,body,spoiler,status)
   VALUES(entry,person_id,CASE WHEN is_site THEN target END,CASE WHEN NOT is_site THEN target END,desired,txt,reveal,verdict) RETURNING * INTO r;
 ELSE
   UPDATE community_reviews SET positive=desired,body=txt,spoiler=reveal,status=verdict,explanation='',revision=revision+1,edited_at=now()
   WHERE id=r.id RETURNING * INTO r;
   IF txt='' THEN DELETE FROM review_likes WHERE review=r.id; END IF;
 END IF;
 IF verdict='rejected' THEN PERFORM community_notice(person_id,r.id,NULL,'评价未通过内容检查','Review declined by content checks'); END IF;
 RETURN jsonb_build_object('id',r.id,'status',verdict);
END
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_sweep()
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE l support_limits%ROWTYPE; t support_tickets%ROWTYPE;
BEGIN
 UPDATE profile_reports SET preview=NULL,snapshot=NULL WHERE ticket IN (
   SELECT ticket FROM profile_reports WHERE retain_until<=now() AND (preview IS NOT NULL OR snapshot IS NOT NULL)
   ORDER BY retain_until,ticket LIMIT 100 FOR UPDATE SKIP LOCKED);
 FOR l IN SELECT * FROM support_limits WHERE until_at<=now() ORDER BY until_at LIMIT 32 LOOP
    SELECT * INTO t FROM support_tickets WHERE id=l.ticket FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN CONTINUE; END IF;
    DELETE FROM support_limits WHERE owner=l.owner AND since=l.since AND until_at<=now();
    IF FOUND THEN
      PERFORM support_notify(t,uuidv7(),'release');
    END IF;
 END LOOP;
 DELETE FROM support_files WHERE id IN (SELECT id FROM support_files WHERE removed AND message IS NULL AND created_at<now()-interval '24 hours' LIMIT 500);
 DELETE FROM support_requests WHERE (principal,token) IN
  (SELECT principal,token FROM support_requests WHERE created_at<now()-interval '7 days' LIMIT 500);
 UPDATE support_alerts SET completed_at=now(),error_code='exhausted' WHERE attempts>=5 AND completed_at IS NULL AND due_at<=now();
 IF (SELECT enabled FROM support_alert_config) THEN
  INSERT INTO support_alerts(ticket,kind,group_key,due_at)
   SELECT id,'idle','digest',date_trunc('hour',now(),'UTC')+interval '1 hour'
   FROM support_tickets idle_ticket WHERE status='open' AND created_at<=now()-interval '48 hours' AND assigned IS NULL
     AND NOT EXISTS(SELECT FROM support_alerts a WHERE a.ticket=idle_ticket.id AND a.kind='idle')
   ORDER BY created_at LIMIT 100 ON CONFLICT DO NOTHING;
 END IF;
END $function$;
-- +goose StatementEnd

-- +goose Down
DROP INDEX profile_report_expiry;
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

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.review_change(person_id uuid, entry text, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE r community_reviews; cmd text:=req->>'action'; txt text:=req->>'body'; verdict text:='published';
 desired boolean:=(req->>'positive')::boolean; reveal boolean:=(req->>'spoiler')::boolean;
 is_site boolean:=req->>'kind'='site'; target text:=req->>'target'; expected bigint:=(req->>'revision')::bigint;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('community:'||person_id,0));
 IF (cmd='save' OR cmd='like' AND (req->>'liked')::boolean) AND service_status(person_id,'main')<>'active'
  THEN RAISE EXCEPTION 'support_limited'; END IF;
 IF NOT EXISTS(SELECT FROM community_targets WHERE kind=req->>'kind' AND public_id=target) THEN RAISE EXCEPTION 'support_missing'; END IF;
 IF cmd='like' AND NOT (req->>'liked')::boolean THEN
   DELETE FROM review_likes l USING community_reviews v WHERE l.person=person_id AND l.review=v.id AND v.id=req->>'id'
     AND coalesce(v.site,v.game)=target AND (v.site IS NOT NULL)=is_site;
   RETURN jsonb_build_object('id',req->>'id');
 END IF;
 IF cmd='like' THEN
   SELECT * INTO r FROM community_reviews WHERE id=req->>'id' AND status='published' AND body<>'' AND author<>person_id
    AND coalesce(site,game)=target AND (site IS NOT NULL)=is_site FOR UPDATE;
   IF NOT FOUND OR NOT EXISTS(SELECT FROM community_authors WHERE id=r.author) THEN RAISE EXCEPTION 'support_missing'; END IF;
   IF (req->>'liked')::boolean THEN
     INSERT INTO review_likes VALUES(r.id,person_id) ON CONFLICT DO NOTHING;
     IF FOUND AND coalesce((SELECT likes FROM community_preferences WHERE owner=r.author),true) THEN
       PERFORM community_notice(r.author,r.id,'like:'||r.id||':'||person_id,'有人赞了你的评测','Someone liked your review');
     END IF;
   ELSE DELETE FROM review_likes WHERE review=r.id AND person=person_id;
   END IF;
   RETURN jsonb_build_object('id',r.id);
 END IF;
 SELECT * INTO r FROM community_reviews WHERE author=person_id AND status<>'deleted'
   AND coalesce(site,game)=target AND (site IS NOT NULL)=is_site FOR UPDATE;
 IF cmd='delete' THEN
   IF r.id IS NULL OR r.id<>req->>'id' OR expected<>r.revision THEN RAISE EXCEPTION 'support_conflict'; END IF;
   UPDATE community_reviews SET status='deleted',revision=revision+1 WHERE id=r.id;
   DELETE FROM review_likes WHERE review=r.id;
   RETURN jsonb_build_object('id',r.id);
 END IF;
 IF r.status='banned' THEN RAISE EXCEPTION 'support_limited'; END IF;
 IF desired IS NULL OR txt IS NULL OR length(txt)>2000 OR (reveal AND (is_site OR txt='')) THEN RAISE EXCEPTION 'support_invalid'; END IF;
 IF r.id IS NOT NULL AND r.positive=desired AND r.body=txt AND r.spoiler=reveal AND (req->>'id' IN ('',r.id)) THEN
   RETURN jsonb_build_object('id',r.id,'status',r.status);
 END IF;
 IF coalesce(r.revision,0)<>expected OR coalesce(r.id,'')<>req->>'id' THEN RAISE EXCEPTION 'support_conflict'; END IF;
 IF r.status IN ('hidden','rejected','pending') OR EXISTS(SELECT FROM community_reviews WHERE author=person_id AND status='deleted'
    AND explanation<>'' AND coalesce(site,game)=target AND (site IS NOT NULL)=is_site)
    THEN verdict:='pending'; END IF;
 SELECT coalesce((SELECT effect FROM community_rules WHERE enabled AND position(term in lower(txt))>0
    ORDER BY effect DESC LIMIT 1),verdict) INTO verdict;
 IF r.id IS NULL THEN
   INSERT INTO community_reviews(id,author,site,game,positive,body,spoiler,status)
   VALUES(entry,person_id,CASE WHEN is_site THEN target END,CASE WHEN NOT is_site THEN target END,desired,txt,reveal,verdict) RETURNING * INTO r;
 ELSE
   UPDATE community_reviews SET positive=desired,body=txt,spoiler=reveal,status=verdict,explanation='',revision=revision+1,edited_at=now()
   WHERE id=r.id RETURNING * INTO r;
   IF txt='' THEN DELETE FROM review_likes WHERE review=r.id; END IF;
 END IF;
 IF verdict='rejected' THEN PERFORM community_notice(person_id,r.id,NULL,'评价未通过内容检查','Review declined by content checks'); END IF;
 RETURN jsonb_build_object('id',r.id,'status',verdict);
END
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_sweep()
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE l support_limits%ROWTYPE; t support_tickets%ROWTYPE;
BEGIN
 UPDATE profile_reports SET preview=NULL,snapshot=NULL WHERE retain_until<=now() AND (preview IS NOT NULL OR snapshot IS NOT NULL);
 FOR l IN SELECT * FROM support_limits WHERE until_at<=now() ORDER BY until_at LIMIT 32 LOOP
    SELECT * INTO t FROM support_tickets WHERE id=l.ticket FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN CONTINUE; END IF;
    DELETE FROM support_limits WHERE owner=l.owner AND since=l.since AND until_at<=now();
    IF FOUND THEN
      PERFORM support_notify(t,uuidv7(),'release');
    END IF;
 END LOOP;
 DELETE FROM support_files WHERE id IN (SELECT id FROM support_files WHERE removed AND message IS NULL AND created_at<now()-interval '24 hours' LIMIT 500);
 DELETE FROM support_requests WHERE (principal,token) IN
  (SELECT principal,token FROM support_requests WHERE created_at<now()-interval '7 days' LIMIT 500);
 UPDATE support_alerts SET completed_at=now(),error_code='exhausted' WHERE attempts>=5 AND completed_at IS NULL AND due_at<=now();
 IF (SELECT enabled FROM support_alert_config) THEN
  INSERT INTO support_alerts(ticket,kind,group_key,due_at)
   SELECT id,'idle','digest',date_trunc('hour',now(),'UTC')+interval '1 hour'
   FROM support_tickets idle_ticket WHERE status='open' AND created_at<=now()-interval '48 hours' AND assigned IS NULL
     AND NOT EXISTS(SELECT FROM support_alerts a WHERE a.ticket=idle_ticket.id AND a.kind='idle')
   ORDER BY created_at LIMIT 100 ON CONFLICT DO NOTHING;
 END IF;
END $function$;
-- +goose StatementEnd
