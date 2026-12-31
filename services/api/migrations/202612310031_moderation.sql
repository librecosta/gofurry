-- +goose Up
-- A legacy interaction limit must be resolved on its original terms before rollout.
-- +goose StatementBegin
DO $function$
BEGIN
 IF EXISTS(SELECT FROM community_limits WHERE until_at IS NULL OR until_at>now()) THEN
   RAISE EXCEPTION 'Resolve active legacy interaction limits before migrating';
 END IF;
END
$function$;
-- +goose StatementEnd
ALTER TABLE community_limits RENAME TO archived_community_limits;
ALTER TABLE community_reviews DROP CONSTRAINT community_reviews_status_check,
 ADD CHECK(status IN ('published','pending','rejected','hidden','deleted','banned'));
ALTER TABLE support_tickets DROP CONSTRAINT support_tickets_kind_check,
 ADD CHECK(kind IN ('feedback','report','review','appeal','rights','submission','contribution','support','profile_report','service_appeal'));

CREATE TABLE moderation_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 person uuid REFERENCES users ON DELETE SET NULL,
 product text NOT NULL CHECK(product IN ('main','start','workspace')),
 subject text NOT NULL CHECK(subject IN ('product','review','avatar','name','cover','bio','website')),
 object_key text NOT NULL,
 version text NOT NULL,
 previous text NOT NULL CHECK(previous IN ('active','frozen','banned')),
 state text NOT NULL CHECK(state IN ('active','frozen','banned')),
 code text NOT NULL, explanation text NOT NULL, note text NOT NULL,
 actor uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz, ticket text REFERENCES support_tickets ON DELETE SET NULL,
 CHECK(expires_at IS NULL OR state='banned' AND subject='product' AND expires_at>created_at),
 CHECK(subject='product' OR product='main' AND state<>'frozen'),
 UNIQUE(person,product,id)
);
CREATE INDEX moderation_object ON moderation_events(person,subject,object_key,id DESC);
CREATE INDEX moderation_history ON moderation_events(person,id DESC);
-- A single pointer owns each product revision, including after automatic expiry.
CREATE TABLE product_status (
 person uuid REFERENCES users ON DELETE CASCADE,
 product text CHECK(product IN ('main','start','workspace')),
 revision bigint NOT NULL, PRIMARY KEY(person,product),
 FOREIGN KEY(person,product,revision) REFERENCES moderation_events(person,product,id) ON DELETE CASCADE
);
CREATE VIEW effective_products AS
 SELECT p.person,p.product,p.revision,
   CASE WHEN e.expires_at<=statement_timestamp() THEN 'active' ELSE e.state END AS state
 FROM product_status p JOIN moderation_events e ON e.id=p.revision;
-- +goose StatementBegin
CREATE FUNCTION service_status(who uuid, scope text) RETURNS text LANGUAGE sql STABLE AS $function$
 SELECT coalesce((SELECT state FROM effective_products WHERE person=who AND product=scope),'active')
$function$;
-- +goose StatementEnd
CREATE TABLE profile_reports (
 ticket text PRIMARY KEY REFERENCES support_tickets ON DELETE CASCADE,
 person uuid REFERENCES users ON DELETE SET NULL, subject text NOT NULL,
 version text NOT NULL, snapshot text, preview bytea, retain_until timestamptz NOT NULL
);
CREATE INDEX report_subject ON profile_reports(person,subject,version);
CREATE TABLE service_appeals (
 ticket text PRIMARY KEY REFERENCES support_tickets ON DELETE CASCADE,
 decision bigint NOT NULL REFERENCES moderation_events
);
CREATE INDEX appeal_decision ON service_appeals(decision);
CREATE TABLE profile_image_hashes (
 prefix text PRIMARY KEY, digest text NOT NULL
);
-- +goose StatementBegin
CREATE FUNCTION profile_key(field text, value text) RETURNS text LANGUAGE sql STABLE STRICT AS $function$
 SELECT CASE WHEN field IN ('cover','avatar') THEN coalesce((SELECT digest FROM profile_image_hashes WHERE prefix=value),value)
 ELSE encode(sha256(convert_to(btrim(value),'UTF8')),'hex') END
$function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE FUNCTION field_blocked(who uuid, field text, value text) RETURNS boolean LANGUAGE sql STABLE AS $function$
 SELECT coalesce((SELECT state='banned' FROM moderation_events WHERE person=who AND subject=field
   AND object_key=profile_key(field,value) ORDER BY id DESC LIMIT 1),false)
$function$;
-- +goose StatementEnd
CREATE VIEW profile_values AS
 SELECT id AS person,'name'::text AS subject,display_name AS value FROM users
 UNION ALL SELECT id,'avatar',avatar_prefix FROM users UNION ALL SELECT owner,'cover',cover_prefix FROM profile_details
 UNION ALL SELECT owner,'bio',bio FROM profile_details UNION ALL SELECT owner,'website',website FROM profile_details
 UNION ALL SELECT id,'behavior',uid::text FROM users;
CREATE VIEW profile_fields AS
 SELECT u.id AS person,u.uid,v.subject,v.value,profile_key(v.subject,v.value) AS object_key,
 encode(sha256(convert_to(v.value||CASE WHEN v.subject='cover' THEN d.cover_revision::text ELSE '' END,'UTF8')),'hex') AS version,
 coalesce(e.id,0) AS revision,coalesce(e.state,'active') AS state
 FROM users u LEFT JOIN profile_details d ON d.owner=u.id JOIN profile_values v ON v.person=u.id
 LEFT JOIN LATERAL (SELECT m.id,m.state FROM moderation_events m WHERE m.person=u.id AND m.subject=v.subject
    AND m.object_key=profile_key(v.subject,v.value) ORDER BY id DESC LIMIT 1) e ON true
 WHERE v.value IS NOT NULL;
CREATE VIEW current_restrictions AS
 SELECT e.* FROM moderation_events e JOIN effective_products p ON p.revision=e.id WHERE p.state<>'active'
 UNION ALL
 SELECT e.* FROM moderation_events e JOIN profile_fields f ON f.revision=e.id WHERE f.state='banned'
 UNION ALL
 SELECT e.* FROM community_reviews r JOIN LATERAL (SELECT m.* FROM moderation_events m
   WHERE m.subject='review' AND m.person=r.author AND m.object_key=r.id ORDER BY id DESC LIMIT 1) e ON true
 WHERE r.status='banned' AND e.state='banned';
-- +goose StatementBegin
CREATE FUNCTION service_details(who uuid) RETURNS jsonb LANGUAGE sql STABLE AS $function$
 SELECT coalesce(jsonb_agg(jsonb_build_object('decision',e.id::text,'product',e.product,'subject',e.subject,'state',e.state,
 'reason',e.explanation,'expires',e.expires_at,'created',e.created_at,'review',CASE WHEN e.subject='review' THEN e.object_key END,
 'appeal',(SELECT a.ticket FROM service_appeals a JOIN support_tickets t ON a.ticket=t.id WHERE a.decision=e.id AND t.status IN ('open','waiting','in_progress') LIMIT 1))
 ORDER BY e.id DESC),'[]') FROM current_restrictions e WHERE e.person=who
$function$;
-- +goose StatementEnd

CREATE OR REPLACE VIEW community_authors AS
 SELECT u.id,u.uid,coalesce(CASE WHEN NOT field_blocked(u.id,'name',u.display_name) THEN u.display_name END,'UID '||u.uid) AS name,
 CASE WHEN NOT field_blocked(u.id,'avatar',u.avatar_prefix) THEN u.avatar_prefix END AS avatar_prefix,
 CASE WHEN coalesce(p.show_membership,true) THEN u.membership_tier END AS membership_tier,
 coalesce(p.profile,true) AS profile,coalesce(p.history,false) AS history
 FROM users u JOIN account_lifecycle a ON a.id=u.id LEFT JOIN community_preferences p ON p.owner=u.id
 WHERE a.state='active' AND a.close_at IS NULL AND service_status(u.id,'main')<>'banned';
CREATE OR REPLACE VIEW public_relation_users AS SELECT * FROM community_authors WHERE profile;
CREATE OR REPLACE VIEW profile_presentation AS
 SELECT u.id,u.uid,coalesce(p.profile,true) AS profile,
 jsonb_build_object('joined',u.created_at,'bio',CASE WHEN NOT field_blocked(u.id,'bio',d.bio) THEN d.bio END,
 'cover',CASE WHEN d.cover_prefix IS NOT NULL AND NOT field_blocked(u.id,'cover',d.cover_prefix) THEN
 jsonb_build_object('asset',split_part(d.cover_prefix,'/',3),'width',d.cover_width,'height',d.cover_height,'framing',d.framing) END) AS presentation,
 coalesce(d.cover_revision,0::bigint) AS revision
 FROM users u LEFT JOIN profile_details d ON d.owner=u.id LEFT JOIN community_preferences p ON p.owner=u.id;
-- +goose StatementBegin
CREATE FUNCTION public_review(r community_reviews, viewer uuid, base text) RETURNS jsonb LANGUAGE sql STABLE AS $function$
 SELECT CASE WHEN r.status='banned' OR service_status(r.author,'main')='banned' THEN
   jsonb_build_object('id',r.id,'created',r.created_at,'lock',CASE WHEN r.status='banned' THEN 'review' ELSE 'account' END,
   'author',(SELECT community_identity(a,base) FROM community_authors a WHERE a.id=r.author))
 ELSE community_review_item(r,viewer,base) END
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION moderation_change(entry text, operator_id uuid, cmd text, req jsonb) RETURNS bigint LANGUAGE plpgsql AS $function$
DECLARE
 who uuid; scope text:=req->>'product'; field text:=req->>'subject'; desired text:=req->>'state';
 rev bigint:=0; expected bigint:=(req->>'revision')::bigint; prior text:='active'; obj text:=''; ver text:='';
 src text:=nullif(req->>'ticket',''); reason text:=req->>'reason'; r community_reviews; f profile_fields;
 step bigint; expires timestamptz:=nullif(req->>'expires','')::timestamptz;
 zh text; en text; n bigint; original bigint;
BEGIN
 IF cmd='review' THEN
   SELECT author INTO who FROM community_reviews WHERE id=entry;
 ELSE
   SELECT id INTO who FROM users WHERE uid=entry::int;
 END IF;
 PERFORM 1 FROM account_lifecycle WHERE id=who AND state='active' AND close_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN 0; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('community:'||who,0));
 IF cmd='product' THEN
   field:='product';
   SELECT revision,state INTO rev,prior FROM effective_products WHERE person=who AND product=scope;
   IF NOT FOUND THEN rev:=0;prior:='active'; END IF;
   original:=rev;
   zh:='GoFurry '||initcap(scope)||' 服务'; en:='GoFurry '||initcap(scope);
 ELSIF cmd='field' THEN
   scope:='main';
   SELECT * INTO f FROM profile_fields WHERE person=who AND subject=field;
   IF NOT FOUND OR f.version IS DISTINCT FROM req->>'version' THEN RETURN 0; END IF;
   obj:=f.object_key; ver:=f.version; prior:=f.state; rev:=f.revision; original:=rev;
   zh:=CASE field WHEN 'avatar' THEN '头像' WHEN 'name' THEN '昵称' WHEN 'bio' THEN '个人简介' WHEN 'website' THEN '个人网站' ELSE '个人封面' END;
   en:='Your profile '||field;
 ELSE
   scope:='main'; field:='review';
   SELECT * INTO r FROM community_reviews WHERE id=entry AND author=who FOR UPDATE;
   IF NOT FOUND OR r.status NOT IN ('published','banned') THEN RETURN 0; END IF;
   rev:=r.revision; ver:=rev::text; obj:=entry;
   IF r.status='banned' THEN prior:='banned'; END IF;
   SELECT id INTO original FROM current_restrictions WHERE person=who AND subject='review' AND object_key=obj;
   zh:='你的评价'; en:='Your review';
 END IF;
 IF expected IS DISTINCT FROM rev OR prior=desired OR (prior<>'active' AND desired<>'active')
    OR (expires IS NOT NULL AND expires<=clock_timestamp()) THEN RETURN 0; END IF;
 IF src IS NOT NULL THEN
   PERFORM 1 FROM support_tickets WHERE id=src AND status NOT IN ('closed','resolved','cancelled') FOR UPDATE;
   IF NOT FOUND THEN RETURN 0; END IF;
   IF desired='active' THEN
     IF NOT EXISTS(SELECT FROM service_appeals WHERE ticket=src AND decision=original) THEN RETURN 0; END IF;
   ELSIF NOT (field='review' AND EXISTS(SELECT FROM review_reports WHERE ticket=src AND review=obj AND revision=rev)
           OR EXISTS(SELECT FROM profile_reports WHERE ticket=src AND person=who AND subject=field AND version=ver)) THEN RETURN 0;
   END IF;
 END IF;
 INSERT INTO moderation_events(person,product,subject,object_key,version,previous,state,code,explanation,note,actor,expires_at,ticket)
 VALUES(who,scope,field,obj,ver,prior,desired,req->>'code',reason,req->>'note',operator_id,expires,src) RETURNING id INTO step;
 IF field='product' THEN
   INSERT INTO product_status VALUES(who,scope,step) ON CONFLICT(person,product) DO UPDATE SET revision=excluded.revision;
 ELSIF field='review' THEN
   UPDATE community_reviews SET status=CASE WHEN desired='active' THEN 'published' ELSE 'banned' END,
     explanation=CASE WHEN desired='active' THEN '' ELSE reason END,revision=revision+1 WHERE id=entry;
   INSERT INTO review_actions(actor,subject,command,reason,revision) VALUES(operator_id,entry,CASE WHEN desired='active' THEN 'unban' ELSE 'ban' END,reason,rev+1);
 END IF;
 UPDATE inbox_clock SET last_number=last_number+1 RETURNING last_number INTO n;
 INSERT INTO inbox_events(number,topic,priority,owner,community_key,texts,expires_at)
 VALUES(n,'governance','important',who,'moderation:'||step,
   jsonb_build_object('zh',jsonb_build_object('title',zh||CASE desired WHEN 'active' THEN '已恢复' WHEN 'frozen' THEN '已冻结' ELSE '已被封禁' END,'summary',reason),
   'en',jsonb_build_object('title',en||CASE desired WHEN 'active' THEN ' restored' WHEN 'frozen' THEN ' frozen' ELSE ' restricted' END,'summary',reason)),now()+interval '180 days');
 RETURN step;
END
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION managed_users(req jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE AS $function$
DECLARE term text:=btrim(req->>'q'); scope text:=req->>'product'; filter text:=req->>'status';
 skip_rows int:=(req->>'page')::int*20; result jsonb; who uuid; records jsonb;
BEGIN
 IF req->>'section'='user' THEN
   SELECT id INTO who FROM users WHERE uid=term::int;
   IF who IS NULL THEN RETURN NULL; END IF;
 ELSE
   SELECT jsonb_agg(item ORDER BY uid DESC) INTO records FROM (
    SELECT u.uid,jsonb_build_object('uid',u.uid,'name',u.display_name,'avatar',u.avatar_prefix,'joined',u.created_at,'tier',u.membership_tier,
      'main',service_status(u.id,'main'),'start',service_status(u.id,'start'),'workspace',service_status(u.id,'workspace')) item
    FROM users u WHERE (term='' OR u.uid::text=term OR position(lower(term) in lower(u.display_name))>0)
     AND (filter='' OR EXISTS(SELECT FROM unnest(ARRAY['main','start','workspace']) s
       WHERE (scope='' OR scope=s) AND service_status(u.id,s)=filter))
    ORDER BY u.uid DESC LIMIT 21 OFFSET skip_rows) page;
   RETURN jsonb_build_object('items',coalesce(records-20,'[]'),'more',coalesce(jsonb_array_length(records)>20,false));
 END IF;
 SELECT jsonb_build_object('uid',u.uid,'name',u.display_name,'avatar',u.avatar_prefix,'joined',u.created_at,'tier',u.membership_tier,
 'profile',coalesce(p.profile,true),'active',a.state='active' AND a.close_at IS NULL,
 'products',(SELECT jsonb_agg(jsonb_build_object('product',s,'state',coalesce(ep.state,'active'),'revision',coalesce(ep.revision,0),
 'created',m.created_at,'expires',m.expires_at,'reason',m.explanation,'actor',m.actor,'ticket',m.ticket))
 FROM unnest(ARRAY['main','start','workspace']) s LEFT JOIN effective_products ep ON ep.person=u.id AND ep.product=s
 LEFT JOIN moderation_events m ON m.id=ep.revision),
 'fields',(SELECT coalesce(jsonb_agg(jsonb_build_object('subject',f.subject,'state',f.state,'version',f.version,'revision',f.revision,
 'value',CASE WHEN f.subject NOT IN ('avatar','cover') THEN f.value END)), '[]') FROM profile_fields f
 WHERE f.person=u.id AND f.subject<>'behavior' AND (f.subject IN ('name','avatar') OR coalesce(p.profile,true))),
 'tickets',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT t.id,t.number,t.kind,t.status FROM support_tickets t
  WHERE t.id IN (SELECT ticket FROM profile_reports WHERE person=who UNION ALL SELECT ticket FROM review_reports rr JOIN community_reviews r ON rr.review=r.id WHERE r.author=who
   UNION ALL SELECT sa.ticket FROM service_appeals sa JOIN moderation_events e ON e.id=sa.decision WHERE e.person=who) ORDER BY t.number DESC LIMIT 30) x))
 INTO result FROM users u JOIN account_lifecycle a ON a.id=u.id LEFT JOIN community_preferences p ON p.owner=u.id WHERE u.id=who;
 SELECT jsonb_agg(to_jsonb(x)-'person'-'object_key'||jsonb_build_object('review',CASE WHEN x.subject='review' THEN x.object_key END,'operator',op.actor_name) ORDER BY x.id DESC) INTO records
 FROM (SELECT * FROM moderation_events WHERE person=who ORDER BY id DESC LIMIT 21 OFFSET skip_rows) x
 LEFT JOIN management_operations op ON op.revision=x.id AND op.actor_id=x.actor AND op.action='community.'||CASE WHEN x.subject IN ('review','product') THEN x.subject ELSE 'field' END;
 RETURN result||jsonb_build_object('items',coalesce(records-20,'[]'),'more',coalesce(jsonb_array_length(records)>20,false));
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
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.community_review_item(r community_reviews, viewer uuid, avatar_base text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
 SELECT jsonb_build_object('id',r.id,'positive',r.positive,'body',r.body,'spoiler',r.spoiler,
   'created',r.created_at,'edited',r.edited_at,'mine',coalesce(r.author=viewer,false),
   'author',(SELECT community_identity(a,avatar_base) FROM community_authors a WHERE a.id=r.author),
   'likes',(SELECT count(*) FROM review_likes l JOIN community_authors a ON a.id=l.person WHERE l.review=r.id),
   'liked',EXISTS(SELECT FROM review_likes WHERE review=r.id AND person=viewer))
 || CASE WHEN r.author=viewer THEN jsonb_build_object('revision',r.revision,'status',r.status,'paused',service_status(viewer,'main')='banned','reason',r.explanation) ELSE '{}' END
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
CREATE OR REPLACE FUNCTION public.community_submit(person_id uuid, network_id text, entry text, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE request_id uuid:=(req->>'token')::uuid; fingerprint bytea:=sha256(convert_to(req::text,'UTF8'));
 seen support_requests; ticket_kind text:='submission'; category_name text:=req->>'kind'; identifier_key text:=nullif(req->>'identifier','');
 target text:=req->>'target'; existing text; entity community_targets; r community_reviews; t support_tickets; event_id uuid; f profile_fields; act moderation_events;
BEGIN
 IF person_id IS NULL OR request_id IS NULL OR length(req->>'body') NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'support_invalid'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('support-request:'||person_id,0));
 SELECT * INTO seen FROM support_requests WHERE principal=person_id::text AND token=request_id;
 IF FOUND THEN
   IF seen.intent<>fingerprint THEN RAISE EXCEPTION 'support_conflict'; END IF;
   RETURN jsonb_build_object('id',seen.ticket);
 END IF;
 IF req->>'action'='service_appeal' THEN
   SELECT * INTO act FROM current_restrictions WHERE person=person_id AND id=(req->>'revision')::bigint;
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   ticket_kind:='service_appeal'; category_name:=act.subject;
   SELECT t1.id INTO existing FROM support_tickets t1 JOIN service_appeals a ON a.ticket=t1.id
    WHERE a.decision=act.id AND t1.owner=person_id AND t1.status IN ('open','in_progress','waiting') LIMIT 1;
 ELSIF service_status(person_id,'main')<>'active' THEN RAISE EXCEPTION 'support_limited';
 ELSIF req->>'action'='profile_report' THEN
   SELECT x.* INTO f FROM profile_fields x JOIN community_authors a ON x.person=a.id AND a.profile
    WHERE x.uid=(req->>'uid')::int AND x.person<>person_id AND x.subject=req->>'field' AND x.state='active';
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   ticket_kind:='profile_report'; category_name:=req->>'category';
   SELECT t1.id INTO existing FROM support_tickets t1 JOIN profile_reports b ON b.ticket=t1.id
    WHERE b.person=f.person AND b.subject=f.subject AND b.version=f.version AND t1.owner=person_id LIMIT 1;
   IF existing IS NULL AND (SELECT count(*) FROM support_tickets WHERE owner=person_id AND kind='profile_report'
    AND created_at>=date_trunc('day',now(),'UTC'))>=10 THEN RAISE EXCEPTION 'support_daily'; END IF;
 ELSIF req->>'action'='report' THEN
   ticket_kind:='review'; category_name:=req->>'category';
   SELECT v.* INTO r FROM community_reviews v JOIN community_authors a ON a.id=v.author
    JOIN community_targets x ON x.public_id=coalesce(v.site,v.game) AND (x.kind='site')=(v.site IS NOT NULL)
    WHERE v.id=req->>'id' AND v.status='published' AND v.body<>'' AND v.author<>person_id FOR UPDATE OF v;
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   SELECT a.id INTO existing FROM support_tickets a JOIN review_reports b ON b.ticket=a.id
    WHERE b.review=r.id AND a.owner=person_id AND b.revision=r.revision LIMIT 1;
   IF existing IS NULL AND (SELECT count(*) FROM support_tickets WHERE owner=person_id AND kind='review'
    AND created_at>=date_trunc('day',now(),'UTC'))>=10 THEN RAISE EXCEPTION 'support_daily'; END IF;
 ELSE
   IF category_name IN ('site','game') THEN
     SELECT x.* INTO entity FROM community_targets x WHERE kind=category_name AND (
       kind='game' AND EXISTS(SELECT FROM game_sources WHERE game_id=x.id AND active AND platform_code='steam' AND external_key=identifier_key)
       OR kind='site' AND EXISTS(SELECT FROM site_addresses WHERE active AND site_id=x.id AND url=identifier_key)) LIMIT 1;
     IF FOUND THEN RETURN jsonb_build_object('duplicate',community_label(entity,req->>'locale')); END IF;
   ELSIF NOT EXISTS(SELECT FROM community_targets WHERE kind||'_fix'=category_name AND public_id=target) THEN
     RAISE EXCEPTION 'support_missing';
   END IF;
   existing:=submission_check(person_id,category_name,identifier_key,'');
 END IF;
 IF existing IS NULL THEN
   INSERT INTO support_tickets(id,owner,principal,network,kind,category,title,source)
    VALUES(entry,person_id,person_id::text,network_id,ticket_kind,category_name,req->>'title','main') RETURNING * INTO t;
   IF ticket_kind='profile_report' THEN
     INSERT INTO profile_reports(ticket,person,subject,version,snapshot,retain_until)
      VALUES(entry,f.person,f.subject,f.version,CASE WHEN f.subject IN ('bio','website','name') THEN f.value END,
       now()+coalesce(nullif(current_setting('gofurry.report_retention',true),'')::interval,interval '90 days'));
   ELSIF ticket_kind='service_appeal' THEN
     INSERT INTO service_appeals VALUES(entry,act.id);
   ELSIF ticket_kind='submission' THEN
     INSERT INTO submissions(ticket,kind,identifier,site_name,rating,site,game,correction,reference,credit)
      VALUES(entry,category_name,identifier_key,nullif(req->>'name',''),nullif(req->>'rating',''),
       CASE WHEN category_name='site_fix' THEN target END,CASE WHEN category_name='game_fix' THEN target END,
       nullif(req->>'category',''),nullif(req->>'reference',''),(req->>'credit')::boolean);
     INSERT INTO community_preferences(owner,credit) VALUES(person_id,(req->>'credit')::boolean)
      ON CONFLICT(owner) DO UPDATE SET credit=excluded.credit;
   ELSE
     INSERT INTO review_reports VALUES(entry,r.id,r.revision,r.body);
   END IF;
   INSERT INTO support_history(ticket,revision,action,body,status) VALUES(entry,1,'create',req->>'body','open') RETURNING id INTO event_id;
   INSERT INTO support_alerts(event,ticket,kind,group_key,due_at)
     SELECT event_id,entry,'create','digest',date_trunc('hour',now(),'UTC')+interval '1 hour' FROM support_alert_config WHERE enabled;
 END IF;
 INSERT INTO support_requests VALUES(person_id::text,request_id,fingerprint,coalesce(existing,entry),now());
 RETURN jsonb_build_object('id',coalesce(existing,entry),'existing',existing IS NOT NULL);
END
$function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.community_manage(entry text, operator_id uuid, cmd text, req jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
AS $function$
DECLARE expected bigint:=(req->>'revision')::bigint; message text:=req->>'reason'; next_rev bigint;
 r community_reviews; new_status text;
BEGIN
 IF cmd IN ('product','field','review') THEN RETURN moderation_change(entry,operator_id,cmd,req); END IF;
 IF cmd='rule' THEN
   IF expected=0 THEN
     INSERT INTO community_rules(id,term,effect,enabled) VALUES(entry,lower(req->>'term'),req->>'effect',(req->>'enabled')::boolean)
       ON CONFLICT DO NOTHING RETURNING revision INTO next_rev;
   ELSE
     UPDATE community_rules SET enabled=(req->>'enabled')::boolean,effect=req->>'effect',revision=revision+1
       WHERE id=entry AND revision=expected RETURNING revision INTO next_rev;
   END IF;
   message:=(req->>'effect')||':'||(req->>'enabled');
 ELSE
   new_status:=CASE cmd WHEN 'publish' THEN 'published' WHEN 'reject' THEN 'rejected' WHEN 'hide' THEN 'hidden' WHEN 'delete' THEN 'deleted' END;
   UPDATE community_reviews SET status=new_status,revision=revision+1,explanation=message
    WHERE id=entry AND revision=expected AND status NOT IN ('deleted','banned',new_status) RETURNING * INTO r;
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
CREATE OR REPLACE FUNCTION public.community_manage_list(req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE records jsonb; term text:=coalesce(req->>'q',''); section text:=req->>'section';
 skip_rows int:=(req->>'page')::int*20;
BEGIN
 IF section IN ('users','user') THEN RETURN managed_users(req); END IF;
 IF section IN ('site','game') THEN
   SELECT jsonb_agg(x) INTO records FROM (
    SELECT public_id AS id,slug,status FROM sites s WHERE section='site' AND status<>'archived'
     AND (s.public_id=term OR position(lower(term) in lower(slug))>0 OR EXISTS(SELECT FROM site_localizations WHERE site_id=s.id AND position(lower(term) in lower(name))>0)
      OR EXISTS(SELECT FROM site_addresses WHERE site_id=s.id AND url=term))
    UNION ALL
    SELECT public_id,slug,status FROM games g WHERE section='game' AND status<>'archived'
     AND (g.public_id=term OR position(lower(term) in lower(slug))>0 OR EXISTS(SELECT FROM game_localizations WHERE game_id=g.id AND position(lower(term) in lower(name))>0)
      OR EXISTS(SELECT FROM game_sources WHERE game_id=g.id AND platform_code='steam' AND external_key=term))
    ORDER BY id LIMIT 21 OFFSET skip_rows
   ) x;
 ELSIF section='rules' THEN
   SELECT jsonb_agg(x) INTO records FROM (SELECT * FROM community_rules ORDER BY term LIMIT 21 OFFSET skip_rows) x;
 ELSE
   SELECT jsonb_agg(x) INTO records FROM (
    SELECT r.id,r.body,r.status,r.created_at,r.spoiler,r.positive,r.explanation,r.revision,
      r.site,r.game,coalesce(s.slug,g.slug) AS slug,u.uid,u.display_name AS name
    FROM community_reviews r LEFT JOIN users u ON u.id=r.author
    LEFT JOIN sites s ON s.public_id=r.site LEFT JOIN games g ON g.public_id=r.game
    WHERE (coalesce(req->>'status','')='' OR r.status=req->>'status')
     AND (term='' OR term IN (r.id,u.uid::text,r.site,r.game) OR position(lower(term) in lower(r.body))>0)
    ORDER BY (r.id=term) DESC,r.created_at DESC,r.id LIMIT 21 OFFSET skip_rows
   ) x;
 END IF;
 RETURN jsonb_build_object('items',coalesce(records-20,'[]'),'more',coalesce(jsonb_array_length(records)>20,false));
END
$function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.profile_relationship(subject uuid, viewer uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
 SELECT jsonb_build_object(
   'following_count',(SELECT count(*) FROM profile_follows f JOIN public_relation_users p ON p.id=f.following_id WHERE f.follower_id=subject),
   'follower_count',(SELECT count(*) FROM profile_follows f JOIN public_relation_users p ON p.id=f.follower_id WHERE f.following_id=subject)
 ) || CASE WHEN viewer IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(
   'following',EXISTS(SELECT FROM profile_follows WHERE follower_id=viewer AND following_id=subject),
   'follows_you',EXISTS(SELECT FROM profile_follows WHERE follower_id=subject AND following_id=viewer),
   'can_follow',viewer<>subject AND service_status(viewer,'main')='active'
 ) END
 FROM public_relation_users a WHERE a.id=subject
$function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_available(s gallery_shares)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
 SELECT service_status(s.owner,'workspace')='active' AND s.phase='active' AND s.removed_at IS NULL AND NOT share_locked(s.owner,s.id,false)
   AND (s.expires IS NULL OR s.expires>clock_timestamp())
   AND EXISTS(SELECT FROM account_lifecycle WHERE id=s.owner AND state='active' AND close_at IS NULL)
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
 ELSIF staff AND t.kind='profile_report' THEN
   meta:=meta||jsonb_build_object('reported',(SELECT jsonb_build_object('uid',u.uid,'subject',b.subject,
    'version',b.version,'snapshot',CASE WHEN b.retain_until>now() THEN b.snapshot END,
    'preview',b.retain_until>now() AND b.preview IS NOT NULL,'changed',b.version IS DISTINCT FROM f.version,
    'current',CASE WHEN b.subject IN ('name','website','bio') THEN f.value END,'revision',f.revision,'state',f.state)
    FROM profile_reports b LEFT JOIN users u ON b.person=u.id LEFT JOIN profile_fields f ON f.person=u.id AND f.subject=b.subject
     AND (f.subject IN ('avatar','name') OR coalesce((SELECT profile FROM community_preferences WHERE owner=u.id),true))
    WHERE b.ticket=t.id));
 ELSIF staff AND t.kind='service_appeal' THEN
   meta:=meta||jsonb_build_object('decision',(SELECT jsonb_build_object('subject',e.subject,'state',e.state,'product',e.product,
    'reason',e.explanation,'expires',e.expires_at,'created',e.created_at,'current',c.id IS NOT NULL,
    'version',f.version,'revision',coalesce(r.revision,e.id),'review',r.id)
    FROM service_appeals a JOIN moderation_events e ON e.id=a.decision LEFT JOIN current_restrictions c ON c.id=e.id
    LEFT JOIN profile_fields f ON f.person=e.person AND f.revision=e.id
    LEFT JOIN community_reviews r ON e.subject='review' AND r.id=e.object_key WHERE a.ticket=t.id));
 ELSIF staff AND t.kind='review' THEN
   meta:=meta||jsonb_build_object('review',(SELECT to_jsonb(rr)-'ticket'||jsonb_build_object('uid',u.uid,'current',r.body,'state',r.status,
    'changed',rr.revision IS DISTINCT FROM r.revision) FROM review_reports rr LEFT JOIN community_reviews r ON r.id=rr.review
    LEFT JOIN users u ON u.id=r.author WHERE rr.ticket=t.id));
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
CREATE OR REPLACE FUNCTION public.support_operate(key_id text, operator_id uuid, operator_name text, cmd text, req jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
AS $function$
DECLARE t support_tickets%ROWTYPE; prev text; visible boolean; txt text:=nullif(req->>'body',''); note_id uuid;
 stamp timestamptz:=clock_timestamp(); extra jsonb:='{}'; old_priority int; deadline timestamptz;
BEGIN
 IF cmd IN ('restrict','release') THEN
   PERFORM pg_advisory_xact_lock(hashtextextended('ticket-user:'||owner::text,0)) FROM support_tickets WHERE id=key_id AND owner IS NOT NULL;
 END IF;
 SELECT * INTO t FROM support_tickets WHERE id=key_id FOR UPDATE;
 IF NOT FOUND OR t.revision IS DISTINCT FROM (req->>'revision')::bigint THEN RETURN 0; END IF;
 prev:=t.status;old_priority:=t.priority;
 IF t.kind='service_appeal' AND cmd='reopen' THEN RETURN 0; END IF;
 IF t.kind='submission' AND cmd IN ('accept','reject','duplicate','amend','revoke') THEN
   extra:=submission_decide(t,cmd,req);
   txt:=coalesce(txt,CASE cmd WHEN 'accept' THEN '投稿已采纳 · Accepted' WHEN 'reject' THEN '投稿未采纳 · Declined'
     WHEN 'duplicate' THEN '重复投稿 · Duplicate' WHEN 'amend' THEN '关联内容已修正 · Links updated' ELSE '贡献已撤销 · Credit revoked' END);
   t.status:='resolved'; t.resolved_at:=stamp; t.closed_at:=NULL; t.result:=txt;
 ELSIF t.kind='submission' AND (cmd='resolve' OR cmd='close' AND prev<>'resolved') THEN RETURN 0;
 ELSIF cmd IN ('govern','govern-owner') THEN
   IF t.status IN ('closed','cancelled') OR t.kind NOT IN ('report','appeal') THEN RETURN 0; END IF;
   note_id:=apply_decision(t,operator_id,cmd='govern-owner',req);
   IF note_id IS NULL THEN RETURN 0; END IF;
   extra:=jsonb_build_object('decision',note_id,'scope',req->>'scope');
 ELSIF cmd IN ('restrict','release') THEN
   IF t.kind<>'feedback' OR t.owner IS NULL THEN RETURN 0; END IF;
   IF cmd='restrict' THEN
    IF txt IS NULL OR coalesce(req->>'duration','') NOT IN ('hour','day','week','indefinite') THEN RETURN 0; END IF;
    deadline:=stamp+CASE req->>'duration' WHEN 'hour' THEN interval '1 hour' WHEN 'day' THEN interval '24 hours' WHEN 'week' THEN interval '168 hours' END;
    INSERT INTO support_limits(owner,ticket,actor,reason,until_at) VALUES(t.owner,t.id,operator_id,txt,deadline)
      ON CONFLICT(owner) DO UPDATE SET ticket=t.id,actor=operator_id,reason=txt,since=stamp,until_at=deadline;
    extra:=jsonb_build_object('duration',req->>'duration','until',deadline);
   ELSE
    DELETE FROM support_limits WHERE owner=t.owner;
    IF NOT FOUND THEN RETURN 0; END IF;
   END IF;
 ELSIF cmd='reopen' THEN
   IF prev NOT IN ('closed','cancelled','resolved') THEN RETURN 0; END IF;
   t.status:='in_progress'; t.closed_at:=NULL;t.resolved_at:=NULL;t.result:=NULL;
 ELSIF prev IN ('closed','cancelled') THEN RETURN 0;
 ELSIF cmd='claim' AND t.assigned IS NULL AND prev<>'resolved' THEN
   t.assigned:=operator_id; IF prev='open' THEN t.status:='in_progress'; END IF;
 ELSIF cmd='assign' THEN
   t.assigned:=(req->>'assigned')::uuid;
   extra:=jsonb_build_object('assigned',t.assigned);
 ELSIF cmd='priority' THEN
   t.priority:=(req->>'priority')::smallint;
   extra:=jsonb_build_object('priority',t.priority);
 ELSIF cmd='category' AND t.kind='feedback' THEN
   t.category:=req->>'category';extra:=jsonb_build_object('category',t.category);
 ELSIF cmd='link' AND t.kind<>'appeal' THEN
   SELECT id INTO t.related FROM support_tickets WHERE number=(req->>'number')::bigint AND id<>t.id;
   IF NOT FOUND THEN RETURN 0; END IF;
   extra:=jsonb_build_object('number',req->>'number');
 ELSIF cmd='note' AND txt IS NOT NULL THEN NULL;
 ELSIF cmd='reply' AND txt IS NOT NULL AND prev<>'resolved' THEN
    IF prev='open' THEN t.status:='in_progress'; END IF;
 ELSIF cmd='wait' AND txt IS NOT NULL AND prev<>'resolved' THEN t.status:='waiting';
 ELSIF cmd='resolve' AND prev<>'resolved' AND txt IS NOT NULL THEN
    t.status:='resolved';t.resolved_at:=stamp;t.result:=txt;
 ELSIF cmd='close' THEN t.status:='closed';t.closed_at:=stamp;
 ELSE RETURN 0; END IF;
 visible:=cmd IN ('accept','reject','duplicate','amend','revoke','reply','wait','resolve','close','reopen') OR t.status<>prev;
 UPDATE support_tickets SET status=t.status,assigned=t.assigned,priority=t.priority,category=t.category,related=t.related,
    revision=revision+1,public_revision=public_revision+visible::int,updated_at=stamp,
    activity_at=CASE WHEN visible THEN stamp ELSE activity_at END,
    last_reply_at=CASE WHEN cmd IN ('accept','reject','duplicate','amend','revoke','reply','wait','resolve') THEN stamp ELSE last_reply_at END,
    unread=unread OR (visible AND cmd<>'claim'),result=t.result,closed_at=t.closed_at,resolved_at=t.resolved_at
 WHERE id=t.id RETURNING * INTO t;
 INSERT INTO support_history(ticket,revision,actor,actor_name,action,previous,status,body,internal,detail)
 VALUES(t.id,t.revision,operator_id,operator_name,cmd,prev,t.status,
  CASE WHEN cmd IN ('accept','reject','duplicate','amend','revoke','reply','wait','resolve','note','restrict','govern','govern-owner') THEN txt END,NOT visible,extra) RETURNING id INTO note_id;
 PERFORM support_notify(t,note_id,cmd);
 IF t.priority<=1 AND old_priority>t.priority AND t.status NOT IN ('resolved','closed','cancelled') THEN
   UPDATE support_alerts SET completed_at=stamp,error_code='superseded'
    WHERE ticket=t.id AND kind IN ('create','urgent') AND completed_at IS NULL AND lease IS NULL;
   INSERT INTO support_alerts(event,ticket,kind,group_key,due_at)
    SELECT note_id,t.id,'urgent','p'||t.priority||':'||coalesce(t.related,t.id),stamp FROM support_alert_config WHERE enabled;
 END IF;
 RETURN t.revision;
END $function$;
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
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.message_page(person uuid, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE channel text:=req->>'source'; focus uuid:=(req->>'message')::uuid;
 direction text:=req->>'direction'; edge bigint:=nullif((req->>'cursor')::bigint,0);
 stamp timestamptz:=(req->>'stamp')::timestamptz; lang text:=req->>'locale';
BEGIN
 IF person IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
 IF channel='' THEN
   RETURN (WITH recent AS (
     SELECT i.*,max(number) OVER (PARTITION BY source) newest,count(*) FILTER(WHERE NOT seen) OVER (PARTITION BY source) unread,
       row_number() OVER (PARTITION BY source ORDER BY published_at DESC,number DESC) pos
     FROM message_index(person) i
   )
   SELECT jsonb_build_object('through',(SELECT last_number FROM inbox_clock),
    'focus',(SELECT source FROM recent WHERE id=focus),
    'sources',coalesce(jsonb_agg(jsonb_build_object('source',i.source,'unread',i.unread,
     'muted',coalesce(p.muted,false),'pinned',coalesce(p.pinned,false),
     'hidden',coalesce(p.hidden_through>=i.newest,false),
     'published_at',i.published_at,'topic',e.topic,'moderation',coalesce(e.community_key LIKE 'moderation:%',false),'texts',(SELECT jsonb_object_agg(k,jsonb_build_object('title',v->'title'))
       FROM jsonb_each(e.texts) t(k,v)),'resolved',e.resolved_at IS NOT NULL)
     ORDER BY coalesce(p.pinned,false) DESC,i.published_at DESC,i.number DESC),'[]'))
   FROM recent i JOIN inbox_events e USING(id)
   LEFT JOIN inbox_source_preferences p ON p.owner=person AND p.source=i.source WHERE i.pos=1);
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
     'id',e.id,'number',e.number,'read',b.seen,'published_at',e.published_at,'topic',e.topic,'moderation',coalesce(e.community_key LIKE 'moderation:%',false),
     'resolved',e.resolved_at IS NOT NULL,'day',e.day_number,'texts',
       CASE WHEN p.live IS NOT NULL AND p.kind<>'notice' THEN
         (SELECT jsonb_object_agg(k,v-'html') FROM jsonb_each(e.texts) a(k,v))
         ELSE e.texts END,
     'slug',CASE WHEN p.live IS NOT NULL AND p.kind<>'notice' THEN p.slug END,'kind',p.kind,
     'ticket',t.id,'title',CASE WHEN t.kind='feedback' THEN t.title END,
     'reply',left(nullif(h.body,CASE h.action
       WHEN 'accept' THEN '投稿已采纳 · Accepted'
       WHEN 'reject' THEN '投稿未采纳 · Declined'
       WHEN 'duplicate' THEN '重复投稿 · Duplicate'
       WHEN 'amend' THEN '关联内容已修正 · Links updated'
       WHEN 'revoke' THEN '贡献已撤销 · Credit revoked' END),240),
     'community',r.id,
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

-- +goose Down
ALTER TABLE archived_community_limits RENAME TO community_limits;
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
CREATE OR REPLACE FUNCTION public.community_review_item(r community_reviews, viewer uuid, avatar_base text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
 SELECT jsonb_build_object('id',r.id,'positive',r.positive,'body',r.body,'spoiler',r.spoiler,
   'created',r.created_at,'edited',r.edited_at,'mine',coalesce(r.author=viewer,false),
   'author',(SELECT community_identity(a,avatar_base) FROM community_authors a WHERE a.id=r.author),
   'likes',(SELECT count(*) FROM review_likes l JOIN community_authors a ON a.id=l.person WHERE l.review=r.id),
   'liked',EXISTS(SELECT FROM review_likes WHERE review=r.id AND person=viewer))
 || CASE WHEN r.author=viewer THEN jsonb_build_object('revision',r.revision,'status',r.status,'reason',r.explanation) ELSE '{}' END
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
 IF cmd<>'delete' AND EXISTS(SELECT FROM community_limits l WHERE l.person=person_id AND (until_at IS NULL OR until_at>now()))
  THEN RAISE EXCEPTION 'support_limited'; END IF;
 IF NOT EXISTS(SELECT FROM community_targets WHERE kind=req->>'kind' AND public_id=target) THEN RAISE EXCEPTION 'support_missing'; END IF;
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
CREATE OR REPLACE FUNCTION public.community_submit(person_id uuid, network_id text, entry text, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE request_id uuid:=(req->>'token')::uuid; fingerprint bytea:=sha256(convert_to(req::text,'UTF8'));
 seen support_requests; ticket_kind text:='submission'; category_name text:=req->>'kind'; identifier_key text:=nullif(req->>'identifier','');
 target text:=req->>'target'; existing text; entity community_targets; r community_reviews; t support_tickets; event_id uuid;
BEGIN
 IF person_id IS NULL OR request_id IS NULL OR length(req->>'body') NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'support_invalid'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('support-request:'||person_id,0));
 SELECT * INTO seen FROM support_requests WHERE principal=person_id::text AND token=request_id;
 IF FOUND THEN
   IF seen.intent<>fingerprint THEN RAISE EXCEPTION 'support_conflict'; END IF;
   RETURN jsonb_build_object('id',seen.ticket);
 END IF;
 IF req->>'action'='report' THEN
   ticket_kind:='review'; category_name:=req->>'category';
   SELECT v.* INTO r FROM community_reviews v JOIN community_authors a ON a.id=v.author
    JOIN community_targets x ON x.public_id=coalesce(v.site,v.game) AND (x.kind='site')=(v.site IS NOT NULL)
    WHERE v.id=req->>'id' AND v.status='published' AND v.body<>'' AND v.author<>person_id FOR UPDATE OF v;
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   SELECT a.id INTO existing FROM support_tickets a JOIN review_reports b ON b.ticket=a.id
    WHERE b.review=r.id AND a.owner=person_id AND a.status IN ('open','in_progress','waiting') LIMIT 1;
   IF existing IS NULL AND (SELECT count(*) FROM support_tickets WHERE owner=person_id AND kind='review'
    AND created_at>=date_trunc('day',now(),'UTC'))>=10 THEN RAISE EXCEPTION 'support_daily'; END IF;
 ELSE
   IF category_name IN ('site','game') THEN
     SELECT x.* INTO entity FROM community_targets x WHERE kind=category_name AND (
       kind='game' AND EXISTS(SELECT FROM game_sources WHERE game_id=x.id AND active AND platform_code='steam' AND external_key=identifier_key)
       OR kind='site' AND EXISTS(SELECT FROM site_addresses WHERE active AND site_id=x.id AND url=identifier_key)) LIMIT 1;
     IF FOUND THEN RETURN jsonb_build_object('duplicate',community_label(entity,req->>'locale')); END IF;
   ELSIF NOT EXISTS(SELECT FROM community_targets WHERE kind||'_fix'=category_name AND public_id=target) THEN
     RAISE EXCEPTION 'support_missing';
   END IF;
   existing:=submission_check(person_id,category_name,identifier_key,'');
 END IF;
 IF existing IS NULL THEN
   INSERT INTO support_tickets(id,owner,principal,network,kind,category,title,source)
    VALUES(entry,person_id,person_id::text,network_id,ticket_kind,category_name,req->>'title','main') RETURNING * INTO t;
   IF ticket_kind='submission' THEN
     INSERT INTO submissions(ticket,kind,identifier,site_name,rating,site,game,correction,reference,credit)
      VALUES(entry,category_name,identifier_key,nullif(req->>'name',''),nullif(req->>'rating',''),
       CASE WHEN category_name='site_fix' THEN target END,CASE WHEN category_name='game_fix' THEN target END,
       nullif(req->>'category',''),nullif(req->>'reference',''),(req->>'credit')::boolean);
     INSERT INTO community_preferences(owner,credit) VALUES(person_id,(req->>'credit')::boolean)
      ON CONFLICT(owner) DO UPDATE SET credit=excluded.credit;
   ELSE
     INSERT INTO review_reports VALUES(entry,r.id,r.revision,r.body);
   END IF;
   INSERT INTO support_history(ticket,revision,action,body,status) VALUES(entry,1,'create',req->>'body','open') RETURNING id INTO event_id;
   INSERT INTO support_alerts(event,ticket,kind,group_key,due_at)
     SELECT event_id,entry,'create','digest',date_trunc('hour',now(),'UTC')+interval '1 hour' FROM support_alert_config WHERE enabled;
 END IF;
 INSERT INTO support_requests VALUES(person_id::text,request_id,fingerprint,coalesce(existing,entry),now());
 RETURN jsonb_build_object('id',coalesce(existing,entry),'existing',existing IS NOT NULL);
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
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.community_manage_list(req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE records jsonb; term text:=coalesce(req->>'q',''); section text:=req->>'section';
 skip_rows int:=(req->>'page')::int*20;
BEGIN
 IF section IN ('site','game') THEN
   SELECT jsonb_agg(x) INTO records FROM (
    SELECT public_id AS id,slug,status FROM sites s WHERE section='site' AND status<>'archived'
     AND (s.public_id=term OR position(lower(term) in lower(slug))>0 OR EXISTS(SELECT FROM site_localizations WHERE site_id=s.id AND position(lower(term) in lower(name))>0)
      OR EXISTS(SELECT FROM site_addresses WHERE site_id=s.id AND url=term))
    UNION ALL
    SELECT public_id,slug,status FROM games g WHERE section='game' AND status<>'archived'
     AND (g.public_id=term OR position(lower(term) in lower(slug))>0 OR EXISTS(SELECT FROM game_localizations WHERE game_id=g.id AND position(lower(term) in lower(name))>0)
      OR EXISTS(SELECT FROM game_sources WHERE game_id=g.id AND platform_code='steam' AND external_key=term))
    ORDER BY id LIMIT 21 OFFSET skip_rows
   ) x;
 ELSIF section='rules' THEN
   SELECT jsonb_agg(x) INTO records FROM (SELECT * FROM community_rules ORDER BY term LIMIT 21 OFFSET skip_rows) x;
 ELSE
   SELECT jsonb_agg(x) INTO records FROM (
    SELECT r.id,r.body,r.status,r.created_at,r.spoiler,r.positive,r.explanation,r.revision,
      r.site,r.game,coalesce(s.slug,g.slug) AS slug,u.uid,u.display_name AS name,
      coalesce(l.revision,0) AS limit_revision, l.until_at,l.reason,
      (l.person IS NOT NULL AND (l.until_at IS NULL OR l.until_at>now())) AS limited
    FROM community_reviews r LEFT JOIN users u ON u.id=r.author LEFT JOIN community_limits l ON l.person=u.id
    LEFT JOIN sites s ON s.public_id=r.site LEFT JOIN games g ON g.public_id=r.game
    WHERE (coalesce(req->>'status','')='' OR r.status=req->>'status')
     AND (term='' OR term IN (r.id,u.uid::text,r.site,r.game) OR position(lower(term) in lower(r.body))>0)
    ORDER BY (r.id=term) DESC,r.created_at DESC,r.id LIMIT 21 OFFSET skip_rows
   ) x;
 END IF;
 RETURN jsonb_build_object('items',coalesce(records-20,'[]'),'more',coalesce(jsonb_array_length(records)>20,false));
END
$function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.profile_relationship(subject uuid, viewer uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
 SELECT jsonb_build_object(
   'following_count',(SELECT count(*) FROM profile_follows f JOIN public_relation_users p ON p.id=f.following_id WHERE f.follower_id=subject),
   'follower_count',(SELECT count(*) FROM profile_follows f JOIN public_relation_users p ON p.id=f.follower_id WHERE f.following_id=subject)
 ) || CASE WHEN viewer IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(
   'following',EXISTS(SELECT FROM profile_follows WHERE follower_id=viewer AND following_id=subject),
   'follows_you',EXISTS(SELECT FROM profile_follows WHERE follower_id=subject AND following_id=viewer),
   'can_follow',viewer<>subject AND NOT EXISTS(SELECT FROM community_limits WHERE person=viewer AND (until_at IS NULL OR until_at>now()))
 ) END
 FROM public_relation_users a WHERE a.id=subject
$function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_available(s gallery_shares)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
 SELECT s.phase='active' AND s.removed_at IS NULL AND NOT share_locked(s.owner,s.id,false)
   AND (s.expires IS NULL OR s.expires>clock_timestamp())
   AND EXISTS(SELECT FROM account_lifecycle WHERE id=s.owner AND state='active' AND close_at IS NULL)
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
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_operate(key_id text, operator_id uuid, operator_name text, cmd text, req jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
AS $function$
DECLARE t support_tickets%ROWTYPE; prev text; visible boolean; txt text:=nullif(req->>'body',''); note_id uuid;
 stamp timestamptz:=clock_timestamp(); extra jsonb:='{}'; old_priority int; deadline timestamptz;
BEGIN
 IF cmd IN ('restrict','release') THEN
   PERFORM pg_advisory_xact_lock(hashtextextended('ticket-user:'||owner::text,0)) FROM support_tickets WHERE id=key_id AND owner IS NOT NULL;
 END IF;
 SELECT * INTO t FROM support_tickets WHERE id=key_id FOR UPDATE;
 IF NOT FOUND OR t.revision IS DISTINCT FROM (req->>'revision')::bigint THEN RETURN 0; END IF;
 prev:=t.status;old_priority:=t.priority;
 IF t.kind='submission' AND cmd IN ('accept','reject','duplicate','amend','revoke') THEN
   extra:=submission_decide(t,cmd,req);
   txt:=coalesce(txt,CASE cmd WHEN 'accept' THEN '投稿已采纳 · Accepted' WHEN 'reject' THEN '投稿未采纳 · Declined'
     WHEN 'duplicate' THEN '重复投稿 · Duplicate' WHEN 'amend' THEN '关联内容已修正 · Links updated' ELSE '贡献已撤销 · Credit revoked' END);
   t.status:='resolved'; t.resolved_at:=stamp; t.closed_at:=NULL; t.result:=txt;
 ELSIF t.kind='submission' AND (cmd='resolve' OR cmd='close' AND prev<>'resolved') THEN RETURN 0;
 ELSIF cmd IN ('govern','govern-owner') THEN
   IF t.status IN ('closed','cancelled') OR t.kind NOT IN ('report','appeal') THEN RETURN 0; END IF;
   note_id:=apply_decision(t,operator_id,cmd='govern-owner',req);
   IF note_id IS NULL THEN RETURN 0; END IF;
   extra:=jsonb_build_object('decision',note_id,'scope',req->>'scope');
 ELSIF cmd IN ('restrict','release') THEN
   IF t.kind<>'feedback' OR t.owner IS NULL THEN RETURN 0; END IF;
   IF cmd='restrict' THEN
    IF txt IS NULL OR coalesce(req->>'duration','') NOT IN ('hour','day','week','indefinite') THEN RETURN 0; END IF;
    deadline:=stamp+CASE req->>'duration' WHEN 'hour' THEN interval '1 hour' WHEN 'day' THEN interval '24 hours' WHEN 'week' THEN interval '168 hours' END;
    INSERT INTO support_limits(owner,ticket,actor,reason,until_at) VALUES(t.owner,t.id,operator_id,txt,deadline)
      ON CONFLICT(owner) DO UPDATE SET ticket=t.id,actor=operator_id,reason=txt,since=stamp,until_at=deadline;
    extra:=jsonb_build_object('duration',req->>'duration','until',deadline);
   ELSE
    DELETE FROM support_limits WHERE owner=t.owner;
    IF NOT FOUND THEN RETURN 0; END IF;
   END IF;
 ELSIF cmd='reopen' THEN
   IF prev NOT IN ('closed','cancelled','resolved') THEN RETURN 0; END IF;
   t.status:='in_progress'; t.closed_at:=NULL;t.resolved_at:=NULL;t.result:=NULL;
 ELSIF prev IN ('closed','cancelled') THEN RETURN 0;
 ELSIF cmd='claim' AND t.assigned IS NULL AND prev<>'resolved' THEN
   t.assigned:=operator_id; IF prev='open' THEN t.status:='in_progress'; END IF;
 ELSIF cmd='assign' THEN
   t.assigned:=(req->>'assigned')::uuid;
   extra:=jsonb_build_object('assigned',t.assigned);
 ELSIF cmd='priority' THEN
   t.priority:=(req->>'priority')::smallint;
   extra:=jsonb_build_object('priority',t.priority);
 ELSIF cmd='category' AND t.kind='feedback' THEN
   t.category:=req->>'category';extra:=jsonb_build_object('category',t.category);
 ELSIF cmd='link' AND t.kind<>'appeal' THEN
   SELECT id INTO t.related FROM support_tickets WHERE number=(req->>'number')::bigint AND id<>t.id;
   IF NOT FOUND THEN RETURN 0; END IF;
   extra:=jsonb_build_object('number',req->>'number');
 ELSIF cmd='note' AND txt IS NOT NULL THEN NULL;
 ELSIF cmd='reply' AND txt IS NOT NULL AND prev<>'resolved' THEN
    IF prev='open' THEN t.status:='in_progress'; END IF;
 ELSIF cmd='wait' AND txt IS NOT NULL AND prev<>'resolved' THEN t.status:='waiting';
 ELSIF cmd='resolve' AND prev<>'resolved' AND txt IS NOT NULL THEN
    t.status:='resolved';t.resolved_at:=stamp;t.result:=txt;
 ELSIF cmd='close' THEN t.status:='closed';t.closed_at:=stamp;
 ELSE RETURN 0; END IF;
 visible:=cmd IN ('accept','reject','duplicate','amend','revoke','reply','wait','resolve','close','reopen') OR t.status<>prev;
 UPDATE support_tickets SET status=t.status,assigned=t.assigned,priority=t.priority,category=t.category,related=t.related,
    revision=revision+1,public_revision=public_revision+visible::int,updated_at=stamp,
    activity_at=CASE WHEN visible THEN stamp ELSE activity_at END,
    last_reply_at=CASE WHEN cmd IN ('accept','reject','duplicate','amend','revoke','reply','wait','resolve') THEN stamp ELSE last_reply_at END,
    unread=unread OR (visible AND cmd<>'claim'),result=t.result,closed_at=t.closed_at,resolved_at=t.resolved_at
 WHERE id=t.id RETURNING * INTO t;
 INSERT INTO support_history(ticket,revision,actor,actor_name,action,previous,status,body,internal,detail)
 VALUES(t.id,t.revision,operator_id,operator_name,cmd,prev,t.status,
  CASE WHEN cmd IN ('accept','reject','duplicate','amend','revoke','reply','wait','resolve','note','restrict','govern','govern-owner') THEN txt END,NOT visible,extra) RETURNING id INTO note_id;
 PERFORM support_notify(t,note_id,cmd);
 IF t.priority<=1 AND old_priority>t.priority AND t.status NOT IN ('resolved','closed','cancelled') THEN
   UPDATE support_alerts SET completed_at=stamp,error_code='superseded'
    WHERE ticket=t.id AND kind IN ('create','urgent') AND completed_at IS NULL AND lease IS NULL;
   INSERT INTO support_alerts(event,ticket,kind,group_key,due_at)
    SELECT note_id,t.id,'urgent','p'||t.priority||':'||coalesce(t.related,t.id),stamp FROM support_alert_config WHERE enabled;
 END IF;
 RETURN t.revision;
END $function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_sweep()
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE l support_limits%ROWTYPE; t support_tickets%ROWTYPE;
BEGIN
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
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.message_page(person uuid, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE channel text:=req->>'source'; focus uuid:=(req->>'message')::uuid;
 direction text:=req->>'direction'; edge bigint:=nullif((req->>'cursor')::bigint,0);
 stamp timestamptz:=(req->>'stamp')::timestamptz; lang text:=req->>'locale';
BEGIN
 IF person IS NULL THEN RAISE EXCEPTION 'support_missing'; END IF;
 IF channel='' THEN
   RETURN (WITH recent AS (
     SELECT i.*,max(number) OVER (PARTITION BY source) newest,count(*) FILTER(WHERE NOT seen) OVER (PARTITION BY source) unread,
       row_number() OVER (PARTITION BY source ORDER BY published_at DESC,number DESC) pos
     FROM message_index(person) i
   )
   SELECT jsonb_build_object('through',(SELECT last_number FROM inbox_clock),
    'focus',(SELECT source FROM recent WHERE id=focus),
    'sources',coalesce(jsonb_agg(jsonb_build_object('source',i.source,'unread',i.unread,
     'muted',coalesce(p.muted,false),'pinned',coalesce(p.pinned,false),
     'hidden',coalesce(p.hidden_through>=i.newest,false),
     'published_at',i.published_at,'topic',e.topic,'texts',(SELECT jsonb_object_agg(k,jsonb_build_object('title',v->'title'))
       FROM jsonb_each(e.texts) t(k,v)),'resolved',e.resolved_at IS NOT NULL)
     ORDER BY coalesce(p.pinned,false) DESC,i.published_at DESC,i.number DESC),'[]'))
   FROM recent i JOIN inbox_events e USING(id)
   LEFT JOIN inbox_source_preferences p ON p.owner=person AND p.source=i.source WHERE i.pos=1);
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
     'ticket',t.id,'title',CASE WHEN t.kind='feedback' THEN t.title END,
     'reply',left(nullif(h.body,CASE h.action
       WHEN 'accept' THEN '投稿已采纳 · Accepted'
       WHEN 'reject' THEN '投稿未采纳 · Declined'
       WHEN 'duplicate' THEN '重复投稿 · Duplicate'
       WHEN 'amend' THEN '关联内容已修正 · Links updated'
       WHEN 'revoke' THEN '贡献已撤销 · Credit revoked' END),240),
     'community',r.id,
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
CREATE OR REPLACE VIEW community_authors AS  SELECT u.id,
    u.uid,
    COALESCE(u.display_name, 'UID '::text || u.uid) AS name,
    u.avatar_prefix,
        CASE
            WHEN COALESCE(p.show_membership, true) THEN u.membership_tier
            ELSE NULL::text
        END AS membership_tier,
    COALESCE(p.profile, true) AS profile,
    COALESCE(p.history, false) AS history
   FROM users u
     JOIN account_lifecycle a ON a.id = u.id
     LEFT JOIN community_preferences p ON p.owner = u.id
  WHERE a.state = 'active'::text AND a.close_at IS NULL;
CREATE OR REPLACE VIEW public_relation_users AS  SELECT id,
    uid,
    name,
    avatar_prefix,
    membership_tier,
    profile,
    history
   FROM community_authors a
  WHERE profile AND NOT (EXISTS ( SELECT
           FROM community_limits l
          WHERE l.person = a.id AND (l.until_at IS NULL OR l.until_at > now())));
CREATE OR REPLACE VIEW profile_presentation AS  SELECT u.id,
    u.uid,
    a.profile,
    jsonb_build_object('joined', u.created_at, 'bio', d.bio, 'cover',
        CASE
            WHEN d.cover_prefix IS NOT NULL THEN jsonb_build_object('asset', split_part(d.cover_prefix, '/'::text, 3), 'width', d.cover_width, 'height', d.cover_height, 'framing', d.framing)
            ELSE NULL::jsonb
        END) AS presentation,
    COALESCE(d.cover_revision, 0::bigint) AS revision
   FROM users u
     JOIN community_authors a ON a.id = u.id
     LEFT JOIN profile_details d ON d.owner = u.id;
DROP FUNCTION managed_users, moderation_change, public_review, service_details;
DROP VIEW current_restrictions,profile_fields,profile_values;
DROP FUNCTION field_blocked,profile_key,service_status;
DROP VIEW effective_products;
DROP TABLE product_status,service_appeals,profile_reports,moderation_events,profile_image_hashes;
ALTER TABLE community_reviews DROP CONSTRAINT community_reviews_status_check,
 ADD CHECK(status IN ('published','pending','rejected','hidden','deleted'));
ALTER TABLE support_tickets DROP CONSTRAINT support_tickets_kind_check,
 ADD CHECK(kind IN ('feedback','report','review','appeal','rights','submission','contribution','support'));
