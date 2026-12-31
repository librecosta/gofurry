-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION forget_image_hash() RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
 IF NOT OLD.pending AND NOT EXISTS(SELECT FROM users WHERE avatar_prefix=OLD.object_prefix)
    AND NOT EXISTS(SELECT FROM profile_details WHERE cover_prefix=OLD.object_prefix) THEN
   DELETE FROM profile_image_hashes WHERE prefix=OLD.object_prefix;
 END IF;
 RETURN OLD;
END
$function$;
-- +goose StatementEnd
CREATE TRIGGER forget_image_hash AFTER DELETE ON avatar_uploads FOR EACH ROW EXECUTE FUNCTION forget_image_hash();
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_projection(s gallery_shares, consent boolean, op text, idx integer, asset uuid, env text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE rows_json jsonb; total int; label text; hero uuid; restricted boolean; mature boolean;
BEGIN
 IF NOT share_available(s) THEN RETURN NULL; END IF;
 IF s.sync AND NOT share_synced(s) THEN RAISE lock_not_available; END IF;
 IF s.identity_visible THEN SELECT CASE WHEN NOT field_blocked(id,'name',display_name) THEN display_name END INTO label FROM users WHERE id=s.owner; END IF;
 IF s.kind='album' THEN SELECT cover INTO hero FROM gallery_albums WHERE id=s.target AND owner=s.owner; END IF;

 WITH members AS MATERIALIZED (
   SELECT m.alias,m.rank,i.id,coalesce(a.adult,g.nsfw,false) AS adult,
    EXISTS(SELECT FROM share_current b WHERE b.owner=s.owner AND b.scope='content' AND b.digest=i.original_sha256) AS hidden,
    u.content_id IS NOT NULL AS ready
   FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.user_id=s.owner AND i.content_id=m.pinned
   LEFT JOIN gallery_uploads u ON u.content_id=i.content_id AND u.state='confirmed' AND u.environment=env
   LEFT JOIN gallery_ratings g ON g.content=i.content_id
   LEFT JOIN share_current a ON a.owner=s.owner AND a.scope='rating' AND a.digest=i.original_sha256
   WHERE m.link=s.id AND m.present AND NOT m.blocked AND i.trash_id IS NULL AND i.pending_since IS NULL),
 summary AS (
   SELECT count(*) FILTER(WHERE NOT hidden AND ready) AS n,bool_or(hidden) AS limited,
    bool_or(adult AND NOT hidden) AS rated FROM members),
 page AS (
   SELECT * FROM members WHERE ready AND NOT hidden AND (asset IS NULL OR alias=asset)
   ORDER BY (id IS NOT DISTINCT FROM hero) DESC,rank,id LIMIT 36 OFFSET idx*36)
 SELECT n,limited,rated,(SELECT jsonb_agg(jsonb_build_object(
    'id',p.alias,'path',CASE WHEN s.paths THEN m.path END,'name',CASE WHEN s.names THEN i.original_filename END,
    'author',CASE WHEN s.credits THEN i.author_name END,'source',CASE WHEN s.credits THEN i.source_url END,
    'pinned',i.content_id,'resources',i.resources) ORDER BY (p.id IS NOT DISTINCT FROM hero) DESC,p.rank,p.id)
   FROM page p JOIN gallery_images i ON i.id=p.id JOIN share_items m ON m.link=s.id AND m.image=p.id)
 INTO total,restricted,mature,rows_json FROM summary;

 IF NOT consent AND (s.nsfw OR mature) THEN RETURN '{"gate":"adult"}'; END IF;
 IF op='save' AND NOT s.allow_save OR op IN ('save','download') AND s.download='view' THEN RETURN NULL; END IF;
 IF total=0 AND restricted THEN RETURN '{"gate":"restricted"}'; END IF;
 RETURN jsonb_build_object('title',s.title,'description',s.description,'kind',s.kind,'download',s.download,'strip',s.strip,'bulk',s.bulk,
   'save',s.allow_save,'identity',label,'items',coalesce(rows_json,'[]'),'total',total,'expires',s.expires);
END $function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.community_submit(person_id uuid, network_id text, entry text, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE request_id uuid:=(req->>'token')::uuid; fingerprint bytea:=sha256(convert_to(req::text,'UTF8'));
 seen support_requests; ticket_kind text:='submission'; category_name text:=req->>'kind'; identifier_key text:=nullif(req->>'identifier','');
 target text:=req->>'target'; existing text; entity community_targets; r community_reviews; t support_tickets; event_id uuid; f profile_fields; act moderation_events; attachments uuid[];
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
   IF ticket_kind='service_appeal' AND jsonb_typeof(req->'files')='array' THEN
     SELECT array_agg(x::uuid) INTO attachments FROM jsonb_array_elements_text(req->'files') x;
     IF cardinality(attachments)>0 THEN
       PERFORM 1 FROM support_files WHERE id=ANY(attachments) ORDER BY id FOR UPDATE;
       IF cardinality(attachments)>3 OR (SELECT count(*)<>cardinality(attachments) OR sum(bytes)>3145728
          FROM support_files WHERE id=ANY(attachments) AND mime='image/webp' AND bytes<=1048576
          AND principal=person_id::text AND ready AND NOT removing AND message IS NULL AND expires_at>clock_timestamp())
       THEN RAISE EXCEPTION 'support_attachment'; END IF;
       UPDATE support_files SET message=event_id,expires_at=NULL WHERE id=ANY(attachments);
     END IF;
   END IF;
   INSERT INTO support_alerts(event,ticket,kind,group_key,due_at)
     SELECT event_id,entry,'create','digest',date_trunc('hour',now(),'UTC')+interval '1 hour' FROM support_alert_config WHERE enabled;
 END IF;
 INSERT INTO support_requests VALUES(person_id::text,request_id,fingerprint,coalesce(existing,entry),now());
 RETURN jsonb_build_object('id',coalesce(existing,entry),'existing',existing IS NOT NULL);
END
$function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.moderation_change(entry text, operator_id uuid, cmd text, req jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
AS $function$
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
   IF NOT FOUND OR f.version IS DISTINCT FROM req->>'version' THEN
     -- Releasing a replaced version never writes its value back to the profile.
     IF desired<>'active' OR src IS NOT NULL THEN RETURN 0; END IF;
     SELECT e.object_key,e.version,e.id,e.state INTO f.object_key,f.version,f.revision,f.state
     FROM moderation_events e WHERE e.id=expected AND e.person=who AND e.subject=field AND e.state='banned'
       AND e.version=req->>'version' AND NOT EXISTS(SELECT FROM moderation_events later
          WHERE later.person=who AND later.subject=field AND later.object_key=e.object_key AND later.id>e.id);
     IF NOT FOUND THEN RETURN 0; END IF;
   END IF;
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
CREATE OR REPLACE FUNCTION public.support_notify(t support_tickets, event_id uuid, action_name text)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE n bigint; zh text; en text;
BEGIN
 IF t.owner IS NULL THEN RETURN; END IF;
 SELECT v.zh,v.en INTO zh,en FROM (VALUES
 ('accept','你的投稿已采纳','Submission accepted'),
 ('reject','你的投稿未采纳','Submission declined'),
 ('duplicate','你的投稿与已有内容重复','Duplicate submission'),
 ('revoke','你的贡献已撤销','Contribution revoked'),
 ('amend','贡献关联已修正','Contribution links corrected'),
 ('reply','官方已回复你的工单','New official reply'),
 ('wait','工单需要你补充信息','More information requested'),
 ('resolve','你的工单已解决','Ticket resolved'),
 ('close','你的工单已关闭','Ticket closed'),
 ('reopen','你的工单已重新打开','Ticket reopened'),
 ('restrict','普通反馈提交已受限','Feedback submissions restricted'),
 ('release','普通反馈提交已恢复','Feedback submissions restored')
 ) v(k,zh,en) WHERE v.k=action_name;
 IF NOT FOUND THEN RETURN; END IF;
 IF t.kind='service_appeal' AND action_name='resolve' THEN zh:='服务申诉已有处理结果';en:='Your service appeal has been reviewed'; END IF;
 IF action_name='wait' AND t.kind='submission' THEN zh:='投稿需要你补充信息';en:='More information needed for your submission'; END IF;
 IF action_name='resolve' AND t.kind='report' THEN zh:='你的举报已有处理结果';en:='Your report has been reviewed'; END IF;
 IF action_name='resolve' AND t.kind='appeal' THEN zh:='你的申诉已有处理结果';en:='Your appeal has been reviewed'; END IF;
 UPDATE inbox_clock SET last_number=last_number+1 RETURNING last_number INTO n;
 INSERT INTO inbox_events(number,topic,priority,ticket,ticket_event,owner,texts,expires_at)
 VALUES(n,'ticket','normal',t.id,event_id,t.owner,
 jsonb_build_object('zh',jsonb_build_object('title',zh,'summary','工单 #'||t.number),
 'en',jsonb_build_object('title',en,'summary','Ticket #'||t.number)),now()+interval '4320 hours')
 ON CONFLICT(ticket_event) DO NOTHING;
END $function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.managed_users(req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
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
 SELECT jsonb_agg(to_jsonb(x)-'person'-'object_key'||jsonb_build_object('review',CASE WHEN x.subject='review' THEN x.object_key END,'operator',op.actor_name,
 'releasable',x.state='banned' AND x.subject NOT IN ('review','product') AND NOT EXISTS(SELECT FROM moderation_events later
  WHERE later.person=x.person AND later.subject=x.subject AND later.object_key=x.object_key AND later.id>x.id)) ORDER BY x.id DESC) INTO records
 FROM (SELECT * FROM moderation_events WHERE person=who ORDER BY id DESC LIMIT 21 OFFSET skip_rows) x
 LEFT JOIN management_operations op ON op.revision=x.id AND op.actor_id=x.actor AND op.action='community.'||CASE WHEN x.subject IN ('review','product') THEN x.subject ELSE 'field' END;
 RETURN result||jsonb_build_object('items',coalesce(records-20,'[]'),'more',coalesce(jsonb_array_length(records)>20,false));
END
$function$;
-- +goose StatementEnd

-- +goose Down
DROP TRIGGER forget_image_hash ON avatar_uploads;
DROP FUNCTION forget_image_hash;
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_projection(s gallery_shares, consent boolean, op text, idx integer, asset uuid, env text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE rows_json jsonb; total int; label text; hero uuid; restricted boolean; mature boolean;
BEGIN
 IF NOT share_available(s) THEN RETURN NULL; END IF;
 IF s.sync AND NOT share_synced(s) THEN RAISE lock_not_available; END IF;
 IF s.identity_visible THEN SELECT display_name INTO label FROM users WHERE id=s.owner; END IF;
 IF s.kind='album' THEN SELECT cover INTO hero FROM gallery_albums WHERE id=s.target AND owner=s.owner; END IF;

 WITH members AS MATERIALIZED (
   SELECT m.alias,m.rank,i.id,coalesce(a.adult,g.nsfw,false) AS adult,
    EXISTS(SELECT FROM share_current b WHERE b.owner=s.owner AND b.scope='content' AND b.digest=i.original_sha256) AS hidden,
    u.content_id IS NOT NULL AS ready
   FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.user_id=s.owner AND i.content_id=m.pinned
   LEFT JOIN gallery_uploads u ON u.content_id=i.content_id AND u.state='confirmed' AND u.environment=env
   LEFT JOIN gallery_ratings g ON g.content=i.content_id
   LEFT JOIN share_current a ON a.owner=s.owner AND a.scope='rating' AND a.digest=i.original_sha256
   WHERE m.link=s.id AND m.present AND NOT m.blocked AND i.trash_id IS NULL AND i.pending_since IS NULL),
 summary AS (
   SELECT count(*) FILTER(WHERE NOT hidden AND ready) AS n,bool_or(hidden) AS limited,
    bool_or(adult AND NOT hidden) AS rated FROM members),
 page AS (
   SELECT * FROM members WHERE ready AND NOT hidden AND (asset IS NULL OR alias=asset)
   ORDER BY (id IS NOT DISTINCT FROM hero) DESC,rank,id LIMIT 36 OFFSET idx*36)
 SELECT n,limited,rated,(SELECT jsonb_agg(jsonb_build_object(
    'id',p.alias,'path',CASE WHEN s.paths THEN m.path END,'name',CASE WHEN s.names THEN i.original_filename END,
    'author',CASE WHEN s.credits THEN i.author_name END,'source',CASE WHEN s.credits THEN i.source_url END,
    'pinned',i.content_id,'resources',i.resources) ORDER BY (p.id IS NOT DISTINCT FROM hero) DESC,p.rank,p.id)
   FROM page p JOIN gallery_images i ON i.id=p.id JOIN share_items m ON m.link=s.id AND m.image=p.id)
 INTO total,restricted,mature,rows_json FROM summary;

 IF NOT consent AND (s.nsfw OR mature) THEN RETURN '{"gate":"adult"}'; END IF;
 IF op='save' AND NOT s.allow_save OR op IN ('save','download') AND s.download='view' THEN RETURN NULL; END IF;
 IF total=0 AND restricted THEN RETURN '{"gate":"restricted"}'; END IF;
 RETURN jsonb_build_object('title',s.title,'description',s.description,'kind',s.kind,'download',s.download,'strip',s.strip,'bulk',s.bulk,
   'save',s.allow_save,'identity',label,'items',coalesce(rows_json,'[]'),'total',total,'expires',s.expires);
END $function$;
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
CREATE OR REPLACE FUNCTION public.moderation_change(entry text, operator_id uuid, cmd text, req jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
AS $function$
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
CREATE OR REPLACE FUNCTION public.support_notify(t support_tickets, event_id uuid, action_name text)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE n bigint; zh text; en text;
BEGIN
 IF t.owner IS NULL THEN RETURN; END IF;
 SELECT v.zh,v.en INTO zh,en FROM (VALUES
 ('accept','你的投稿已采纳','Submission accepted'),
 ('reject','你的投稿未采纳','Submission declined'),
 ('duplicate','你的投稿与已有内容重复','Duplicate submission'),
 ('revoke','你的贡献已撤销','Contribution revoked'),
 ('amend','贡献关联已修正','Contribution links corrected'),
 ('reply','官方已回复你的工单','New official reply'),
 ('wait','工单需要你补充信息','More information requested'),
 ('resolve','你的工单已解决','Ticket resolved'),
 ('close','你的工单已关闭','Ticket closed'),
 ('reopen','你的工单已重新打开','Ticket reopened'),
 ('restrict','普通反馈提交已受限','Feedback submissions restricted'),
 ('release','普通反馈提交已恢复','Feedback submissions restored')
 ) v(k,zh,en) WHERE v.k=action_name;
 IF NOT FOUND THEN RETURN; END IF;
 IF action_name='wait' AND t.kind='submission' THEN zh:='投稿需要你补充信息';en:='More information needed for your submission'; END IF;
 IF action_name='resolve' AND t.kind='report' THEN zh:='你的举报已有处理结果';en:='Your report has been reviewed'; END IF;
 IF action_name='resolve' AND t.kind='appeal' THEN zh:='你的申诉已有处理结果';en:='Your appeal has been reviewed'; END IF;
 UPDATE inbox_clock SET last_number=last_number+1 RETURNING last_number INTO n;
 INSERT INTO inbox_events(number,topic,priority,ticket,ticket_event,owner,texts,expires_at)
 VALUES(n,'ticket','normal',t.id,event_id,t.owner,
 jsonb_build_object('zh',jsonb_build_object('title',zh,'summary','工单 #'||t.number),
 'en',jsonb_build_object('title',en,'summary','Ticket #'||t.number)),now()+interval '4320 hours')
 ON CONFLICT(ticket_event) DO NOTHING;
END $function$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.managed_users(req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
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
