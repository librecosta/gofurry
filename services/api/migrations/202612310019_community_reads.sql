-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION community_review_item(r community_reviews, viewer uuid, avatar_base text)
 RETURNS jsonb LANGUAGE sql STABLE AS $function$
 SELECT jsonb_build_object('id',r.id,'positive',r.positive,'body',r.body,'spoiler',r.spoiler,
   'created',r.created_at,'edited',r.edited_at,'mine',coalesce(r.author=viewer,false),
   'author',(SELECT community_identity(a,avatar_base) FROM community_authors a WHERE a.id=r.author),
   'likes',(SELECT count(*) FROM review_likes l JOIN community_authors a ON a.id=l.person WHERE l.review=r.id),
   'liked',EXISTS(SELECT FROM review_likes WHERE review=r.id AND person=viewer))
 || CASE WHEN r.author=viewer THEN jsonb_build_object('revision',r.revision,'status',r.status,'reason',r.explanation) ELSE '{}' END
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION community_read(viewer uuid, avatar_base text, req jsonb)
 RETURNS jsonb LANGUAGE plpgsql STABLE AS $function$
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
   SELECT jsonb_agg(community_label(x::community_targets,lang,true) ORDER BY x.public_id) INTO records FROM (
     SELECT t.* FROM community_targets t WHERE t.kind=typ AND
     (target<>'' AND t.public_id=target OR target='' AND (t.public_id=req->>'q'
       OR position(lower(req->>'q') in lower(community_label(t,lang)->>'name'))>0))
     ORDER BY t.public_id LIMIT 20
   ) x;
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
    SELECT s.ticket,s.kind,s.accepted_at,s.credit,jsonb_agg(community_label(x,lang) ORDER BY x.public_id) FILTER(WHERE x.public_id IS NOT NULL) AS targets
    FROM support_tickets t JOIN submissions s ON s.ticket=t.id
    LEFT JOIN contribution_links l ON l.ticket=t.id
    LEFT JOIN community_targets x ON x.public_id=coalesce(l.site,l.game) AND (x.kind='site')=(l.site IS NOT NULL)
    WHERE t.owner=person_id AND s.outcome='accepted' AND (cmd='contributions' OR s.credit)
    GROUP BY s.ticket HAVING cmd='contributions' OR count(x.public_id)>0
   ), batch AS (SELECT * FROM facts ORDER BY accepted_at DESC,ticket LIMIT 21 OFFSET page_start)
   SELECT result||jsonb_build_object('total',(SELECT count(*) FROM facts),'sites',(SELECT count(*) FROM facts WHERE kind IN ('site','site_fix'))),
     jsonb_agg(CASE WHEN cmd='contributions' THEN to_jsonb(b) ELSE to_jsonb(b)-'ticket'-'credit' END ORDER BY accepted_at DESC,ticket)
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

-- +goose Down
DROP FUNCTION community_read,community_review_item;
