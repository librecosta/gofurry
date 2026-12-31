-- +goose Up
-- A committed publication survives a lost HTTP response or an Edge outage.
ALTER TABLE profile_image_hashes ADD COLUMN publish_after timestamptz;
CREATE INDEX profile_publication_due ON profile_image_hashes(publish_after) WHERE publish_after IS NOT NULL;
-- Covers created before direct delivery have only private renditions.
INSERT INTO profile_image_hashes(prefix,digest,publish_after)
 SELECT cover_prefix,cover_prefix,now() FROM profile_details d
 WHERE cover_prefix IS NOT NULL AND NOT field_blocked(d.owner,'cover',d.cover_prefix)
 ON CONFLICT (prefix) DO UPDATE SET publish_after=now();

CREATE OR REPLACE VIEW current_restrictions AS
 SELECT e.* FROM moderation_events e JOIN effective_products p ON p.revision=e.id WHERE p.state<>'active'
 UNION ALL
 SELECT e.* FROM moderation_events e JOIN profile_fields f ON f.revision=e.id WHERE f.state='banned'
 -- Reset fields no longer join profile_fields. Keep the most recent removal
 -- appealable while the field is empty. Never reconstruct a deleted value.
 UNION ALL
 SELECT e.* FROM moderation_events e WHERE e.subject IN ('avatar','cover','bio','website','name')
 AND e.state='banned' AND e.person IS NOT NULL
 AND NOT EXISTS (SELECT FROM profile_values v WHERE v.person=e.person AND v.subject=e.subject AND v.value IS NOT NULL)
 AND NOT EXISTS (SELECT FROM moderation_events later WHERE later.person=e.person AND later.subject=e.subject AND later.id>e.id)
 UNION ALL
 SELECT e.* FROM community_reviews r JOIN LATERAL (SELECT m.* FROM moderation_events m
   WHERE m.subject='review' AND m.person=r.author AND m.object_key=r.id ORDER BY id DESC LIMIT 1) e ON true
 WHERE r.status='banned' AND e.state='banned';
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
     IF desired<>'active' OR (src IS NOT NULL AND NOT EXISTS(
       SELECT FROM current_restrictions x WHERE x.person=who AND x.id=expected AND x.subject=field
     )) THEN RETURN 0; END IF;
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
 VALUES(who,scope,field,obj,ver,prior,desired,req->>'code',reason,(req->>'note')||CASE WHEN cmd='field' AND desired='banned' AND field IN ('avatar','cover')
   THEN E'\n[CDN] '||f.value||CASE WHEN field='cover' THEN (SELECT cover_revision::text||'/' FROM profile_details WHERE owner=who) ELSE '' END
   ELSE '' END,operator_id,expires,src) RETURNING id INTO step;
 -- The lifecycle and profile locks above protect the exact version checked
 -- before the audit insert. Do not cancel a different, pending replacement.
 IF cmd='field' AND desired='banned' THEN
   IF field='avatar' THEN
     INSERT INTO avatar_uploads(id,user_id,object_prefix,pending,confirm_before,next_attempt)
     VALUES(split_part(f.value,'/',3)::uuid,who,f.value,false,now(),now());
     UPDATE users SET avatar_prefix=NULL,updated_at=clock_timestamp() WHERE id=who;
   ELSIF field='cover' THEN
     UPDATE profile_details SET cover_prefix=NULL,cover_width=NULL,cover_height=NULL,framing=NULL,
       cover_revision=cover_revision+1,updated_at=clock_timestamp() WHERE owner=who;
     -- retire_cover queued this version. Expedite the first sweep.
     UPDATE avatar_uploads SET confirm_before=now(),next_attempt=now() WHERE object_prefix=f.value;
   ELSIF field='name' THEN
     UPDATE users SET display_name=NULL,display_name_changed_at=NULL,updated_at=clock_timestamp() WHERE id=who;
   ELSIF field='bio' THEN
     UPDATE profile_details SET bio=NULL,updated_at=clock_timestamp() WHERE owner=who;
   ELSIF field='website' THEN
     UPDATE profile_details SET website=NULL,updated_at=clock_timestamp() WHERE owner=who;
   END IF;
 ELSIF field='product' THEN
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

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
 IF EXISTS (SELECT FROM profile_image_hashes WHERE publish_after IS NOT NULL) THEN
   RAISE EXCEPTION 'Finish pending profile publication before downgrade';
 END IF;
END $$;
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
CREATE OR REPLACE VIEW current_restrictions AS
 SELECT e.* FROM moderation_events e JOIN effective_products p ON p.revision=e.id WHERE p.state<>'active'
 UNION ALL
 SELECT e.* FROM moderation_events e JOIN profile_fields f ON f.revision=e.id WHERE f.state='banned'
 UNION ALL
 SELECT e.* FROM community_reviews r JOIN LATERAL (SELECT m.* FROM moderation_events m
   WHERE m.subject='review' AND m.person=r.author AND m.object_key=r.id ORDER BY id DESC LIMIT 1) e ON true
 WHERE r.status='banned' AND e.state='banned';
ALTER TABLE profile_image_hashes DROP COLUMN publish_after;
