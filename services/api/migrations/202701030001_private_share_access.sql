-- +goose Up
-- Legacy blocks carry no reason. A restored or formerly pending image can
-- have exactly the same pin as an unrated addition. Keep those rows closed
-- until the owner confirms the current version. New members need no rating.
DROP FUNCTION share_visit(text,bigint,boolean,text,integer,uuid,text);
DROP FUNCTION share_projection(gallery_shares,boolean,text,integer,uuid,text);
DROP FUNCTION share_import_valid(uuid,bigint,uuid,uuid,boolean);
DROP FUNCTION share_members(uuid);

-- Historical declarations and corrections remain evidence, never policy.
ALTER TABLE share_reports ALTER COLUMN declared DROP NOT NULL;
-- Keep only version IDs for staff review of a reported link. No media,
-- filenames or retention locks. Older cases retain their original target.
ALTER TABLE share_reports ADD COLUMN versions uuid[];
UPDATE share_decisions SET ended_at=now() WHERE scope='rating' AND ended_at IS NULL;
CREATE OR REPLACE VIEW share_current AS SELECT * FROM share_decisions
 WHERE scope NOT IN ('restore','rating') AND ended_at IS NULL AND (until_at IS NULL OR until_at>statement_timestamp());

ALTER TABLE share_imports DROP COLUMN adult;
ALTER TABLE gallery_shares DROP COLUMN nsfw;
DROP TABLE gallery_ratings;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.gallery_invalidate_share()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
 IF TG_TABLE_NAME='gallery_images' THEN
   UPDATE share_items SET blocked=true WHERE owner=OLD.user_id AND image=OLD.id AND NOT blocked;
   RETURN NEW;
 END IF;
 UPDATE gallery_shares SET phase='revoked',password_hash=NULL,version=version+1,updated_at=now()
 WHERE target=OLD.id AND kind=TG_ARGV[0] AND phase<>'revoked';
 RETURN OLD;
END $function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_members(k uuid)
 RETURNS TABLE(pic uuid, hidden boolean)
 LANGUAGE sql
 STABLE
AS $function$
 SELECT i.id,EXISTS(
  SELECT FROM share_current b WHERE b.owner=i.user_id AND b.scope='content' AND b.digest=i.original_sha256)
 FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.content_id=m.pinned
 WHERE m.link=k AND m.present AND NOT m.blocked AND i.trash_id IS NULL AND i.pending_since IS NULL
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_notices(uid uuid, k uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'scope',d.scope,'reason',d.explanation,
  'created',d.created_at,'until',d.until_at,'appeal',t.id) ORDER BY d.created_at DESC),'[]')
 FROM share_current d LEFT JOIN support_tickets t ON t.kind='appeal' AND t.owner=uid AND t.object_id=d.id::text
 WHERE d.owner=uid AND (k IS NULL AND d.scope IN ('suspend','freeze') OR d.scope='share' AND d.link=k OR
  d.scope='content' AND EXISTS(SELECT FROM share_items m JOIN gallery_images i ON i.id=m.image
    WHERE m.link=k AND m.present AND i.original_sha256=d.digest AND i.content_id=m.pinned))
$function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_sync(s gallery_shares, cap integer, initial boolean)
 RETURNS boolean
 LANGUAGE plpgsql
AS $function$
DECLARE stamp bigint; full_link boolean;
BEGIN
 IF NOT initial AND NOT s.sync THEN RETURN false; END IF;
 stamp:=share_source_revision(s);
 IF stamp IS NULL THEN RAISE EXCEPTION 'gallery_changed'; END IF;
 IF initial THEN
   -- A new link has no incumbents or confirmations to merge. The caller
   -- rejects overflow, so never hydrate more than the permitted prefix.
   WITH candidates AS MATERIALIZED (
     SELECT * FROM share_scope(s) ORDER BY pos,pic LIMIT cap+1),
   added AS (
     INSERT INTO share_items(owner,link,image,pinned,rank,path)
     SELECT s.owner,s.id,w.pic,i.content_id,w.pos,w.dirs
     FROM (SELECT * FROM candidates ORDER BY pos,pic LIMIT cap) w
     JOIN gallery_images i ON i.id=w.pic AND i.user_id=s.owner)
   SELECT count(*)>cap INTO full_link FROM candidates;
 ELSE
   IF share_locked(s.owner,s.id,true) THEN cap:=0; END IF;
   SELECT x.overflow INTO full_link FROM share_sync_state x WHERE x.link=s.id AND x.revision=stamp
     AND (NOT x.overflow OR x.capacity>=cap);
   IF FOUND THEN RETURN full_link; END IF;

   -- One scope evaluation. Keep all surviving members, even beyond a new
   -- limit. Insert only the additions that actually fit in the free slots.
   WITH delta AS MATERIALIZED (
     SELECT w.pic,w.pos,w.dirs,m.image FROM share_scope(s) w
     FULL JOIN (SELECT image FROM share_items WHERE link=s.id AND present) m ON m.image=w.pic),
   updates AS (
     UPDATE share_items x SET present=d.pic IS NOT NULL,
      left_at=CASE WHEN d.pic IS NULL THEN statement_timestamp() END,
      rank=coalesce(d.pos,x.rank),path=coalesce(d.dirs,x.path)
     FROM delta d WHERE x.link=s.id AND x.image=d.image
       AND (d.pic IS NULL OR x.rank<>d.pos OR x.path<>d.dirs)),
   room AS (
     SELECT greatest(0,cap-count(*)) AS slots FROM delta WHERE image IS NOT NULL AND pic IS NOT NULL),
   fresh AS MATERIALIZED (
     SELECT pic,pos,dirs FROM delta WHERE image IS NULL ORDER BY pos,pic LIMIT (SELECT slots+1 FROM room)),
   added AS (
     INSERT INTO share_items(owner,link,image,pinned,rank,path)
     SELECT s.owner,s.id,w.pic,i.content_id,w.pos,w.dirs
     FROM (SELECT * FROM fresh ORDER BY pos,pic LIMIT (SELECT slots FROM room)) w
     JOIN gallery_images i ON i.id=w.pic AND i.user_id=s.owner
     ON CONFLICT(link,image) DO UPDATE SET present=true,left_at=NULL,rank=excluded.rank,path=excluded.path)
   SELECT count(*)>(SELECT slots FROM room) INTO full_link FROM fresh;
 END IF;
 IF s.sync THEN
   INSERT INTO share_sync_state(link,revision,capacity,overflow) VALUES(s.id,stamp,cap,full_link)
   ON CONFLICT(link) DO UPDATE SET revision=excluded.revision,capacity=excluded.capacity,overflow=excluded.overflow;
 END IF;
 RETURN full_link;
END $function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_command(uid uuid, r jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE op text:=r->>'action'; s gallery_shares; cap storage_policy; used int; overflow boolean:=false; initial boolean:=op='create';
 opts jsonb:=r->'options'; stamp timestamptz:=clock_timestamp(); cnt int; target_id uuid:=(r->>'target')::uuid; result jsonb;
BEGIN
 SELECT p.* INTO STRICT cap FROM users u JOIN storage_policy p ON p.tier=u.membership_tier WHERE u.id=share_command.uid;
 SELECT count(*) INTO used FROM gallery_shares WHERE owner=uid AND phase IN ('active','paused') AND (expires IS NULL OR expires>stamp);
 IF op='list' THEN
   WITH page AS (
    SELECT a.*,(CASE WHEN a.phase IN ('active','paused') AND a.expires<=stamp THEN 'expired' ELSE a.phase END) AS status
    FROM gallery_shares a WHERE a.owner=uid AND a.removed_at IS NULL AND position(lower(coalesce(r->>'q','')) in lower(a.title))>0
     AND (target_id IS NULL OR a.target=target_id OR EXISTS(SELECT FROM share_items m WHERE m.link=a.id AND m.image=target_id AND m.present))
     AND (coalesce(r->>'filter','')='' OR (r->>'filter'='restricted' AND (share_locked(uid,a.id,false) OR EXISTS(SELECT FROM share_members(a.id) v WHERE v.hidden))) OR r->>'filter'=CASE WHEN a.phase IN ('active','paused') AND a.expires<=stamp THEN 'expired' ELSE a.phase END)
    ORDER BY a.created_at DESC,a.id LIMIT 31 OFFSET coalesce((r->>'page')::int,0)*30)
   SELECT jsonb_agg((to_jsonb(d)-'password_hash'-'owner'-'draining'-'removed_at'-'history_due'-'history_count'
     ||jsonb_build_object('recover_until',CASE WHEN d.status='expired' AND d.compacted_at IS NULL
          AND d.expires+interval '2160 hours'>stamp THEN d.expires+interval '2160 hours' END))||jsonb_build_object('notices',share_notices(uid,d.id),'limited',c.limited,'locked',d.password_hash IS NOT NULL,'total',coalesce(d.history_count,c.total),'blocked',c.blocked,'cover',c.cover) ORDER BY d.created_at DESC,d.id)
   INTO result FROM page d CROSS JOIN LATERAL (
     SELECT count(*) AS total,count(*) FILTER(WHERE m.blocked) AS blocked,
      count(*) FILTER(WHERE v.hidden) AS limited,
      (array_agg(m.image ORDER BY m.rank) FILTER(WHERE NOT v.hidden))[1] AS cover
     FROM share_items m LEFT JOIN share_members(d.id) v ON v.pic=m.image WHERE d.compacted_at IS NULL AND m.link=d.id AND m.present) c;
   RETURN jsonb_build_object('notices',share_notices(uid,NULL),'links',coalesce(result,'[]'),'used',used,'limit',cap.links,'max',cap.items);
 END IF;
 IF op IN ('create','edit','rotate','confirm','resume') AND share_locked(uid,(r->>'id')::uuid,true)
  THEN RAISE EXCEPTION 'share_restricted'; END IF;
 IF initial THEN
  IF used>=cap.links THEN RAISE EXCEPTION 'link_limit'; END IF;
  IF r->>'kind'='album' AND NOT EXISTS(SELECT FROM gallery_albums WHERE id=target_id AND owner=uid)
    OR r->>'kind'='folder' AND NOT EXISTS(SELECT FROM gallery_folders WHERE id=target_id AND user_id=uid AND trash_id IS NULL)
    THEN RAISE EXCEPTION 'gallery_changed'; END IF;
  INSERT INTO gallery_shares(owner,slug,kind,target,sync,title,description,download,strip,allow_save,bulk,identity_visible,names,credits,paths)
   VALUES(uid,r->>'slug',r->>'kind',target_id,r->>'kind' IN ('folder','album') AND coalesce((r->>'sync')::boolean,false),
   '','','view',true,false,false,false,false,false,false) RETURNING * INTO s;
  IF s.kind IN ('folder','album') THEN
    IF share_sync(s,cap.items,true) THEN RAISE EXCEPTION 'item_limit'; END IF;
  ELSE
    INSERT INTO share_items(owner,link,image,pinned,rank)
    SELECT uid,s.id,i.id,i.content_id,min(n) FROM jsonb_array_elements_text(r->'images') WITH ORDINALITY x(pic,n)
    JOIN gallery_images i ON i.id=pic::uuid AND i.user_id=uid AND i.trash_id IS NULL AND i.pending_since IS NULL GROUP BY i.id;
    GET DIAGNOSTICS cnt=ROW_COUNT;
    IF cnt<>(SELECT count(DISTINCT v::uuid) FROM jsonb_array_elements_text(r->'images') v)
      OR (s.kind='image' AND cnt<>1) THEN RAISE EXCEPTION 'gallery_changed'; END IF;
  END IF;
 ELSE
  SELECT * INTO s FROM gallery_shares WHERE owner=uid AND id=(r->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR s.version IS DISTINCT FROM (r->>'version')::bigint THEN RAISE EXCEPTION 'gallery_changed'; END IF;
  stamp:=clock_timestamp();
  IF s.removed_at IS NOT NULL THEN RAISE EXCEPTION 'gallery_changed'; END IF;
  IF op='forget' THEN
    IF s.phase='revoked' OR (s.phase IN ('active','paused') AND s.expires<=stamp) THEN
      UPDATE gallery_shares SET removed_at=stamp,version=version+1,slug=NULL,password_hash=NULL,
        target=NULL,allow_save=false,history_due=stamp WHERE id=s.id;
      RETURN jsonb_build_object('id',s.id);
    END IF;
    RAISE EXCEPTION 'gallery_changed';
  END IF;
  IF s.compacted_at IS NOT NULL OR (s.expires<=stamp-interval '2160 hours' AND s.phase<>'revoked')
    THEN RAISE EXCEPTION 'share_expiry'; END IF;
  IF op='edit' AND s.expires<=stamp AND s.phase IN ('active','paused') THEN
    IF NOT EXISTS(SELECT FROM account_lifecycle WHERE id=uid AND state='active' AND close_at IS NULL)
       THEN RAISE EXCEPTION 'gallery_changed'; END IF;
    IF share_sync(s,cap.items,false) THEN RAISE EXCEPTION 'item_limit'; END IF;
    IF EXISTS(SELECT FROM share_members(s.id) WHERE hidden) THEN RAISE EXCEPTION 'share_restricted'; END IF;
    IF NOT EXISTS(SELECT FROM share_members(s.id)) THEN RAISE EXCEPTION 'share_empty'; END IF;
  END IF;
  IF op='items' THEN
   IF s.phase='active' AND (s.expires IS NULL OR s.expires>stamp) THEN overflow:=share_sync(s,CASE WHEN used>cap.links THEN 0 ELSE cap.items END,false); END IF;
   SELECT jsonb_agg(d) INTO result FROM (
    SELECT m.image,i.original_filename AS name,m.blocked,m.alias,i.content_id FROM share_items m JOIN gallery_images i ON m.image=i.id
    WHERE m.link=s.id AND m.present AND i.trash_id IS NULL AND i.pending_since IS NULL ORDER BY m.rank,m.image LIMIT 2000) d;
   RETURN jsonb_build_object('items',coalesce(result,'[]'),'overflow',overflow);
  END IF;
  IF s.phase IN ('restricted','revoked') THEN RAISE EXCEPTION 'gallery_changed'; END IF;
 END IF;
 SELECT count(*) INTO cnt FROM share_items WHERE link=s.id AND present;
 IF initial AND EXISTS(SELECT FROM share_members(s.id) WHERE hidden) THEN RAISE EXCEPTION 'share_restricted'; END IF;
 IF initial AND cnt=0 THEN RAISE EXCEPTION 'share_empty'; END IF;
 IF op IN ('resume','confirm','rotate','edit','create') THEN
    IF cnt>cap.items THEN RAISE EXCEPTION 'item_limit'; END IF;
    IF NOT initial AND used+(CASE WHEN s.expires<=stamp THEN 1 ELSE 0 END)>cap.links THEN RAISE EXCEPTION 'link_limit'; END IF;
 END IF;
 IF op IN ('edit','create') THEN
   IF NOT initial AND s.expires<=clock_timestamp()-interval '2160 hours' THEN RAISE EXCEPTION 'share_expiry'; END IF;
   s.title:=trim(opts->>'title');s.description:=opts->>'description';s.download:=opts->>'download';
   s.expires:=(opts->>'expires')::timestamptz;
   IF s.expires<=stamp THEN RAISE EXCEPTION 'share_expiry'; END IF;
   s.strip:=(opts->>'strip')::boolean;s.allow_save:=(opts->>'allow_save')::boolean;s.bulk:=(opts->>'bulk')::boolean;
   s.identity_visible:=(opts->>'identity_visible')::boolean;s.names:=(opts->>'names')::boolean;s.credits:=(opts->>'credits')::boolean;s.paths:=(opts->>'paths')::boolean;
   IF r ? 'hash' THEN s.password_hash:=nullif(r->>'hash',''); END IF;
 ELSIF op='pause' THEN s.phase:='paused';
 ELSIF op='resume' AND (s.expires IS NULL OR s.expires>stamp) THEN s.phase:='active';
 ELSIF op='revoke' THEN s.phase:='revoked';s.password_hash:=NULL;
 ELSIF op='rotate' THEN s.slug:=r->>'slug';
 ELSIF op='confirm' THEN
   UPDATE share_items m SET pinned=i.content_id,blocked=false,alias=gen_random_uuid()
   FROM gallery_images i WHERE m.link=s.id AND m.image=i.id AND m.present AND m.blocked
   AND m.alias=(r->>'item')::uuid AND i.content_id=(r->>'content')::uuid AND i.trash_id IS NULL AND i.pending_since IS NULL;
   IF NOT FOUND THEN RAISE EXCEPTION 'gallery_changed'; END IF;
   IF EXISTS(SELECT FROM share_members(s.id) WHERE hidden AND pic IN
     (SELECT id FROM gallery_images WHERE content_id=(r->>'content')::uuid)) THEN RAISE EXCEPTION 'share_restricted'; END IF;
 ELSE RAISE EXCEPTION 'gallery_changed'; END IF;
 IF op IN ('create','edit','confirm') THEN
   IF s.download='original' AND s.strip AND EXISTS(SELECT FROM share_items m JOIN gallery_images i ON i.id=m.image
     WHERE m.link=s.id AND m.present AND NOT m.blocked AND (i.original_bytes>16777216 OR i.resources->'original'->>'mime' NOT IN ('image/jpeg','image/png','image/webp','image/gif')))
     THEN RAISE EXCEPTION 'privacy_unsupported'; END IF;
 END IF;
 UPDATE gallery_shares SET title=s.title,description=s.description,phase=s.phase,slug=s.slug,version=s.version+1,updated_at=stamp,
   expires=s.expires,download=s.download,strip=s.strip,allow_save=s.allow_save,bulk=s.bulk,identity_visible=s.identity_visible,
   names=s.names,credits=s.credits,paths=s.paths,password_hash=s.password_hash WHERE id=s.id RETURNING * INTO s;
 RETURN jsonb_build_object('id',s.id,'slug',s.slug,'version',s.version,'expires',s.expires);
END $function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_projection(s gallery_shares, op text, idx integer, asset uuid, env text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE rows_json jsonb; total int; label text; hero uuid; restricted boolean;
BEGIN
 IF NOT share_available(s) THEN RETURN NULL; END IF;
 IF s.sync AND NOT share_synced(s) THEN RAISE lock_not_available; END IF;
 IF s.identity_visible THEN SELECT CASE WHEN NOT field_blocked(id,'name',display_name) THEN display_name END INTO label FROM users WHERE id=s.owner; END IF;
 IF s.kind='album' THEN SELECT cover INTO hero FROM gallery_albums WHERE id=s.target AND owner=s.owner; END IF;

 WITH members AS MATERIALIZED (
   SELECT m.alias,m.rank,i.id,
    EXISTS(SELECT FROM share_current b WHERE b.owner=s.owner AND b.scope='content' AND b.digest=i.original_sha256) AS hidden,
    u.content_id IS NOT NULL AS ready
   FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.user_id=s.owner AND i.content_id=m.pinned
   LEFT JOIN gallery_uploads u ON u.content_id=i.content_id AND u.state='confirmed' AND u.environment=env
   WHERE m.link=s.id AND m.present AND NOT m.blocked AND i.trash_id IS NULL AND i.pending_since IS NULL),
 summary AS (
   SELECT count(*) FILTER(WHERE NOT hidden AND ready) AS n,bool_or(hidden) AS limited FROM members),
 page AS (
   SELECT * FROM members WHERE ready AND NOT hidden AND (asset IS NULL OR alias=asset)
   ORDER BY (id IS NOT DISTINCT FROM hero) DESC,rank,id LIMIT 36 OFFSET idx*36)
 SELECT n,limited,(SELECT jsonb_agg(jsonb_build_object(
    'id',p.alias,'path',CASE WHEN s.paths THEN m.path END,'name',CASE WHEN s.names THEN i.original_filename END,
    'author',CASE WHEN s.credits THEN i.author_name END,'source',CASE WHEN s.credits THEN i.source_url END,
    'pinned',i.content_id,'resources',i.resources) ORDER BY (p.id IS NOT DISTINCT FROM hero) DESC,p.rank,p.id)
   FROM page p JOIN gallery_images i ON i.id=p.id JOIN share_items m ON m.link=s.id AND m.image=p.id)
 INTO total,restricted,rows_json FROM summary;

 IF op='save' AND NOT s.allow_save OR op IN ('save','download') AND s.download='view' THEN RETURN NULL; END IF;
 IF total=0 AND restricted THEN RETURN '{"gate":"restricted"}'; END IF;
 RETURN jsonb_build_object('title',s.title,'description',s.description,'kind',s.kind,'download',s.download,'strip',s.strip,'bulk',s.bulk,
   'save',s.allow_save,'identity',label,'items',coalesce(rows_json,'[]'),'total',total,'expires',s.expires);
END $function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_visit(code text, expected bigint, op text, idx integer, asset uuid, env text)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE s gallery_shares;
BEGIN
 SELECT * INTO s FROM gallery_shares WHERE slug=code AND version=expected;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF s.sync AND NOT share_synced(s) THEN
   SELECT * INTO s FROM gallery_shares WHERE id=s.id AND slug=code AND version=expected FOR UPDATE NOWAIT;
   IF NOT FOUND OR NOT share_available(s) THEN RETURN NULL; END IF;
   IF NOT share_synced(s) THEN PERFORM share_sync(s,share_capacity(s),false); END IF;
 END IF;
 RETURN (SELECT share_projection(l,op,idx,asset,env) FROM gallery_shares l
         WHERE l.id=s.id AND l.slug=code AND l.version=expected);
END $function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_import_valid(k uuid, v bigint, a uuid, p uuid)
 RETURNS boolean
 LANGUAGE plpgsql
AS $function$
DECLARE s gallery_shares;
BEGIN
 SELECT * INTO s FROM gallery_shares WHERE id=k AND version=v AND allow_save AND download<>'view' FOR UPDATE;
 IF NOT FOUND OR NOT share_available(s) THEN RETURN false; END IF;
 IF s.sync THEN
   IF s.kind='album' THEN
     PERFORM FROM gallery_albums WHERE id=s.target AND owner=s.owner FOR SHARE;
   ELSE
     PERFORM FROM gallery_folders WHERE id=s.target AND user_id=s.owner AND trash_id IS NULL FOR SHARE;
   END IF;
   IF NOT FOUND THEN RETURN false; END IF;
   IF NOT share_synced(s) THEN PERFORM share_sync(s,share_capacity(s),false); END IF;
 END IF;
 RETURN share_available(s)
   AND EXISTS(SELECT FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.content_id=p
   WHERE EXISTS(SELECT FROM share_members(k) WHERE pic=i.id AND NOT hidden) AND m.link=k AND m.alias=a AND m.pinned=p AND NOT m.blocked AND m.present AND i.trash_id IS NULL AND i.pending_since IS NULL
   FOR SHARE OF i,m);
END $function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.support_submit(account_id uuid, guest_key text, person text, ip_key text, new_id text, req jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE purpose text:=coalesce(nullif(req->>'kind',''),'feedback'); urgent boolean:=req->>'category' IN ('child_safety','intimate','danger');
 link_row gallery_shares; target share_reports; decision share_decisions; related_id text; previous_ticket support_tickets;
 day_start timestamptz:=date_trunc('day',now(),'UTC');
 t support_tickets%ROWTYPE; seen support_requests%ROWTYPE; prev text;
 stamp timestamptz:=clock_timestamp(); cmd text:=req->>'action'; txt text:=nullif(req->>'body','');
 subject text:=req->>'title'; cat text:=req->>'category'; item_id uuid; att uuid[];
 token_id uuid:=(req->>'token')::uuid; fingerprint bytea:=sha256(convert_to(req::text,'UTF8'));
 principal_id text:=coalesce(account_id::text,guest_key); object_kind text; object_key text;
BEGIN
 IF principal_id IS NULL OR cmd IS NULL OR cmd NOT IN ('create','reply','close','cancel') OR token_id IS NULL THEN RAISE EXCEPTION 'support_invalid'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('support-request:'||principal_id,0));
 SELECT * INTO seen FROM support_requests WHERE principal=principal_id AND token=token_id;
 IF FOUND THEN
   IF fingerprint<>seen.intent THEN RAISE EXCEPTION 'support_conflict'; END IF;
   RETURN (SELECT jsonb_build_object('id',id,'number',number) FROM support_tickets WHERE id=seen.ticket);
 END IF;
 IF cmd<>'create' THEN
   SELECT kind INTO purpose FROM support_tickets WHERE id=req->>'id' AND (owner=account_id OR guest=guest_key);
 END IF;
 IF purpose='feedback' AND cmd IN ('create','reply') THEN PERFORM support_admit(person,ip_key,account_id,cmd,0); END IF;
 IF cmd IN ('create','reply') AND (txt IS NULL OR length(txt)>5000) THEN RAISE EXCEPTION 'support_invalid'; END IF;
 IF cmd='create' THEN
   IF purpose IN ('report','appeal') THEN
     PERFORM pg_advisory_xact_lock(hashtextextended('ticket-ip:'||ip_key,0));
     PERFORM pg_advisory_xact_lock(hashtextextended('ticket-user:'||person,0));
     IF purpose='report' THEN
       IF cat IS NULL OR cat NOT IN ('child_safety','intimate','danger','rights','spam','other') THEN RAISE EXCEPTION 'support_invalid'; END IF;
       SELECT * INTO link_row FROM gallery_shares WHERE id=(req->>'link')::uuid AND version=(req->>'version')::bigint FOR UPDATE;
       IF NOT FOUND OR NOT share_available(link_row) OR req ?| ARRAY['item','pinned','adult']
         THEN RAISE EXCEPTION 'support_missing'; END IF;
       target.owner:=link_row.owner;target.link:=link_row.id;target.version:=link_row.version;
       target.phase:=link_row.phase;target.ticket:=new_id;
       SELECT array_agg(m.pinned ORDER BY m.rank,m.image) INTO target.versions
         FROM share_items m JOIN share_members(link_row.id) v ON v.pic=m.image AND NOT v.hidden
         WHERE m.link=link_row.id AND (NOT link_row.sync OR EXISTS(SELECT FROM share_scope(link_row) WHERE pic=m.image));
       object_kind:='share';
       object_key:=target.link::text;
       target.case_key:=target.link::text||':'||target.version||':'||cat;
       PERFORM pg_advisory_xact_lock(hashtextextended(target.case_key,0));
       SELECT a.* INTO previous_ticket FROM share_reports b JOIN support_tickets a ON a.id=b.ticket
        WHERE b.case_key=target.case_key AND a.principal=person AND a.created_at>stamp-interval '24 hours' LIMIT 1;
       SELECT a.id INTO related_id FROM share_reports b JOIN support_tickets a ON a.id=b.ticket
        WHERE b.case_key=target.case_key AND a.status IN ('open','in_progress','waiting') ORDER BY a.number LIMIT 1;
     ELSE
       SELECT * INTO decision FROM share_decisions WHERE id=(req->>'decision')::uuid AND owner=account_id AND scope NOT IN ('restore','rating') FOR UPDATE;
       IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
       SELECT * INTO previous_ticket FROM support_tickets WHERE kind='appeal' AND object_id=decision.id::text AND owner=account_id;
       IF NOT FOUND AND (decision.ended_at IS NOT NULL OR decision.until_at<=now()) THEN RAISE EXCEPTION 'support_conflict'; END IF;
       object_kind:='decision';object_key:=decision.id::text;cat:='appeal';urgent:=false;
     END IF;
     IF previous_ticket.id IS NOT NULL THEN
       IF previous_ticket.guest IS DISTINCT FROM guest_key THEN RAISE EXCEPTION 'support_duplicate'; END IF;
       RETURN jsonb_build_object('id',previous_ticket.id,'number',previous_ticket.number,'existing',true);
     END IF;
     IF EXISTS(SELECT FROM support_tickets WHERE guest=guest_key) THEN RAISE EXCEPTION 'support_conflict'; END IF;
     IF (SELECT count(*) FROM support_tickets WHERE network=ip_key AND created_at>=day_start AND (account_id IS NOT NULL OR guest IS NOT NULL))
       >=(CASE WHEN account_id IS NULL THEN 12 ELSE 100 END)+(CASE WHEN urgent THEN 2 ELSE 0 END) THEN RAISE EXCEPTION 'support_rate'; END IF;
     IF (SELECT count(*) FROM support_tickets WHERE principal=person AND created_at>=day_start AND kind=purpose
        AND (category IN ('child_safety','intimate','danger'))=urgent)
       >=(CASE WHEN urgent THEN CASE WHEN account_id IS NULL THEN 1 ELSE 2 END WHEN account_id IS NULL THEN 3 ELSE 10 END)
       THEN RAISE EXCEPTION 'support_daily'; END IF;
     INSERT INTO support_tickets(id,kind,title,category,owner,guest,principal,network,source,priority,object_type,object_id,content_version,related)
     VALUES(new_id,purpose,subject,cat,account_id,guest_key,person,ip_key,'main',CASE WHEN urgent THEN 0 WHEN cat='rights' THEN 1 ELSE 2 END,
        object_kind,object_key,target.version::text,related_id) RETURNING * INTO t;
     IF purpose='report' THEN INSERT INTO share_reports SELECT target.*; END IF;
   ELSIF purpose='feedback' THEN
   IF length(subject) NOT BETWEEN 1 AND 150 OR cat NOT IN ('bug','suggestion','experience','correction','other') THEN RAISE EXCEPTION 'support_invalid'; END IF;
   IF EXISTS(SELECT FROM support_tickets WHERE guest=guest_key) THEN RAISE EXCEPTION 'support_conflict'; END IF;
   IF EXISTS(SELECT FROM support_tickets a JOIN support_history h ON h.ticket=a.id AND h.revision=1
     WHERE a.principal=person AND a.created_at>stamp-interval '10 minutes' AND a.title=subject AND h.body=txt) THEN RAISE EXCEPTION 'support_duplicate'; END IF;
   object_kind:=nullif(req->>'object_type','');
   IF object_kind='site' THEN SELECT public_id INTO object_key FROM site_public_navigation WHERE public_id=req->>'object_id';
   ELSIF object_kind='game' THEN SELECT public_id INTO object_key FROM game_channel_public WHERE public_id=req->>'object_id';
   ELSIF object_kind='publication' THEN SELECT id INTO object_key FROM publications WHERE slug=req->>'object_id' AND live IS NOT NULL AND kind<>'notice';
   END IF;
   IF object_kind IS NOT NULL AND object_key IS NULL THEN RAISE EXCEPTION 'support_invalid'; END IF;
   INSERT INTO support_tickets(id,title,category,owner,guest,principal,network,source,page,priority,object_type,object_id)
   VALUES(new_id,subject,cat,account_id,guest_key,person,ip_key,req->>'source',nullif(req->>'page',''),
     CASE WHEN cat IN ('experience','suggestion') THEN 3 ELSE 2 END,object_kind,object_key) RETURNING * INTO t;
   ELSE RAISE EXCEPTION 'support_invalid'; END IF;
 ELSE
   SELECT * INTO t FROM support_tickets WHERE id=req->>'id' AND (owner=account_id OR guest=guest_key) FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'support_missing'; END IF;
   prev:=t.status;
   IF t.public_revision IS DISTINCT FROM (req->>'revision')::bigint THEN RAISE EXCEPTION 'support_conflict'; END IF;
   IF prev IN ('resolved','closed','cancelled') THEN RAISE EXCEPTION 'support_conflict'; END IF;
   IF cmd='reply' THEN
     IF (SELECT count(*) FROM support_history WHERE ticket=t.id AND actor IS NULL AND action='reply' AND occurred_at>stamp-interval '10 minutes') >= (CASE WHEN account_id IS NULL THEN 3 ELSE 5 END)
       THEN RAISE EXCEPTION 'support_rate'; END IF;
     IF EXISTS(SELECT FROM support_history WHERE ticket=t.id AND actor IS NULL AND body=txt AND occurred_at>stamp-interval '10 minutes') THEN RAISE EXCEPTION 'support_duplicate'; END IF;
   END IF;
   UPDATE support_tickets SET revision=revision+1,public_revision=public_revision+1,updated_at=stamp,activity_at=stamp,
    status=CASE WHEN cmd='close' THEN 'closed' WHEN cmd='cancel' THEN 'cancelled'
                WHEN status='waiting' THEN CASE WHEN assigned IS NULL THEN 'open' ELSE 'in_progress' END ELSE status END,
    closed_at=CASE WHEN cmd IN ('cancel','close') THEN stamp END,
    last_reply_at=CASE WHEN cmd='reply' THEN stamp ELSE last_reply_at END WHERE id=t.id RETURNING * INTO t;
 END IF;
 INSERT INTO support_history(ticket,revision,action,body,previous,status)
 VALUES(t.id,t.revision,cmd,CASE WHEN cmd IN ('create','reply') THEN txt END,prev,t.status) RETURNING id INTO item_id;
 SELECT array_agg(x::uuid) INTO att FROM jsonb_array_elements_text(req->'files') x;
 IF cardinality(att)>0 THEN
   IF account_id IS NULL OR cardinality(att)>3 OR cmd NOT IN ('create','reply') THEN RAISE EXCEPTION 'support_invalid'; END IF;
   PERFORM 1 FROM support_files WHERE id=ANY(att) ORDER BY id FOR UPDATE;
   IF (SELECT count(*)<>cardinality(att) OR sum(bytes)>3145728 FROM support_files WHERE id=ANY(att)
      AND mime='image/webp' AND bytes<=1048576 AND principal=principal_id AND ready AND NOT removing AND message IS NULL AND expires_at>clock_timestamp())
     THEN RAISE EXCEPTION 'support_attachment'; END IF;
   UPDATE support_files SET message=item_id,expires_at=NULL WHERE id=ANY(att);
 END IF;
 INSERT INTO support_requests VALUES(principal_id,token_id,fingerprint,t.id,stamp);
 IF cmd='create' OR (cmd='reply' AND t.priority<=1 AND t.assigned IS NOT NULL) THEN
   INSERT INTO support_alerts(event,ticket,kind,group_key,due_at)
   SELECT item_id,t.id,CASE WHEN cmd='create' AND t.priority<2 THEN 'urgent' ELSE cmd END,
    CASE WHEN cmd='reply' THEN 'reply:'||coalesce(t.related,t.id)
         WHEN t.priority<2 THEN 'p'||t.priority||':'||coalesce(t.related,t.id)
         WHEN t.kind='feedback' THEN 'digest' ELSE t.kind||':'||coalesce(t.related,t.id) END,
    CASE WHEN cmd='reply' THEN stamp+interval '5 minutes' WHEN t.priority<2 THEN stamp
         ELSE date_trunc('hour',stamp,'UTC')+interval '1 hour' END
   FROM support_alert_config WHERE enabled AND NOT (cmd='create' AND t.related IS NOT NULL AND EXISTS(
     SELECT FROM support_alerts WHERE ticket=t.related AND completed_at>stamp-interval '1 hour'));
 END IF;
 RETURN jsonb_build_object('id',t.id,'number',t.number);
END $function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.report_context(t support_tickets)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE r share_reports:=report_source(t); s gallery_shares; current_id uuid; member boolean; state text; history jsonb; related jsonb;
BEGIN
 IF r.ticket IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO s FROM gallery_shares WHERE id=r.link AND owner=r.owner;
 SELECT content_id INTO current_id FROM gallery_images WHERE id=r.image AND user_id=r.owner;
 SELECT true INTO member FROM share_members(r.link) v JOIN share_items m ON m.link=r.link AND m.image=v.pic
 WHERE m.alias=r.item AND v.pic=r.image AND (NOT s.sync OR EXISTS(SELECT FROM share_scope(s) WHERE pic=r.image));
 state:=CASE WHEN s.id IS NULL THEN 'missing' WHEN s.phase<>'active' THEN s.phase WHEN s.expires<=now() THEN 'expired'
    WHEN r.image IS NOT NULL AND (member IS NULL OR current_id IS DISTINCT FROM r.content) THEN 'changed'
    WHEN NOT EXISTS(SELECT FROM account_lifecycle lc WHERE lc.id=r.owner AND lc.state='active' AND close_at IS NULL) THEN 'inactive'
    ELSE 'active' END;
 SELECT jsonb_agg(j) INTO history FROM (
   SELECT d.id,d.scope,d.content,d.reason,d.explanation,d.adult,d.previous,d.actor,d.created_at,d.until_at,d.ended_at,d.restores,
    d.scope NOT IN ('restore','rating') AND d.ended_at IS NULL AND (d.until_at IS NULL OR d.until_at>now()) AS active
   FROM share_decisions d WHERE d.owner=r.owner AND (d.report=r.ticket OR d.scope IN ('suspend','freeze')
    OR d.scope='share' AND d.link=r.link OR d.scope IN ('rating','content') AND d.digest=r.digest)
   ORDER BY d.ended_at IS NULL DESC,d.id DESC LIMIT 50) j;
 SELECT jsonb_agg(j) INTO related FROM (SELECT a.id,a.number,a.status,count(*) OVER() AS total FROM share_reports b
   JOIN support_tickets a ON a.id=b.ticket WHERE b.case_key=r.case_key ORDER BY a.number LIMIT 20) j;
 RETURN jsonb_build_object('link',r.link,'version',r.version,'currentVersion',s.version,'phase',r.phase,'state',state,
    'image',r.image,'content',r.content,'current',current_id,'uid',(SELECT uid FROM users WHERE id=r.owner),
    'versions',ARRAY(SELECT i.content_id FROM unnest(r.versions) WITH ORDINALITY x(content,pos)
      JOIN gallery_images i ON i.content_id=x.content AND i.user_id=r.owner
      JOIN share_members(r.link) m ON m.pic=i.id
      WHERE NOT s.sync OR EXISTS(SELECT FROM share_scope(s) WHERE pic=i.id) ORDER BY pos),'stamp',decision_stamp(r.owner),
    'history',coalesce(history,'[]'),'related',related,'decision',CASE WHEN t.kind='appeal' THEN t.object_id END);
END $function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.apply_decision(t support_tickets, op_id uuid, privileged boolean, req jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
AS $function$
DECLARE r share_reports:=report_source(t); s gallery_shares; prior share_decisions; result uuid;
 operation text:=req->>'scope'; ends timestamptz:=(req->>'until')::timestamptz;
BEGIN
 IF r.ticket IS NULL OR operation IS NULL OR operation NOT IN ('freeze','suspend','share','content','restore')
    OR nullif(trim(req->>'reason'),'') IS NULL OR nullif(trim(req->>'explanation'),'') IS NULL
    OR ends<=clock_timestamp() OR (operation='restore' AND ends IS NOT NULL) THEN RETURN NULL; END IF;
 PERFORM 1 FROM account_lifecycle WHERE id=r.owner AND state='active' AND close_at IS NULL FOR UPDATE;
 IF NOT FOUND OR decision_stamp(r.owner) IS DISTINCT FROM (req->>'stamp')::uuid THEN RETURN NULL; END IF;
 SELECT * INTO s FROM gallery_shares WHERE id=r.link AND owner=r.owner FOR UPDATE;
 IF operation<>'restore' AND (s.id IS NULL OR s.version IS DISTINCT FROM (req->>'version')::bigint) THEN RETURN NULL; END IF;
 IF operation='content' THEN
   IF r.content IS NULL THEN
     SELECT i.id,i.content_id,i.original_sha256 INTO r.image,r.content,r.digest
     FROM gallery_images i JOIN share_members(r.link) v ON v.pic=i.id
     WHERE i.user_id=r.owner AND i.content_id=(req->>'content')::uuid AND i.content_id=ANY(r.versions)
       AND (NOT s.sync OR EXISTS(SELECT FROM share_scope(s) WHERE pic=i.id));
     IF NOT FOUND THEN RETURN NULL; END IF;
   ELSIF NOT EXISTS(SELECT FROM gallery_images WHERE id=r.image AND user_id=r.owner AND content_id=r.content AND original_sha256=r.digest)
     THEN RETURN NULL; END IF;
 END IF;
 IF operation='restore' OR t.kind='appeal' THEN
   SELECT * INTO prior FROM share_current WHERE id=(req->>'decision')::uuid AND owner=r.owner AND
    (report=r.ticket OR scope IN ('freeze','suspend') OR scope='share' AND link=r.link OR scope='content' AND digest=r.digest);
   IF NOT FOUND OR (t.kind='appeal' AND t.object_id<>prior.id::text) THEN RETURN NULL; END IF;
   IF operation='restore' THEN ends:=NULL;r.content:=prior.content;r.digest:=prior.digest; END IF;
 END IF;
 IF NOT privileged AND (operation IN ('freeze','suspend') OR prior.scope IN ('freeze','suspend')) THEN RETURN NULL; END IF;
 -- Serialize affected links with grant issuance and final import confirmation.
 IF operation IN ('freeze','suspend') OR prior.scope IN ('freeze','suspend') THEN
   PERFORM 1 FROM gallery_shares WHERE owner=r.owner AND phase IN ('active','paused') ORDER BY id FOR UPDATE;
 ELSIF operation='content' OR prior.scope='content' THEN
   PERFORM 1 FROM gallery_shares l WHERE l.owner=r.owner AND EXISTS(
     SELECT FROM share_items m JOIN gallery_images i ON i.id=m.image WHERE m.link=l.id AND i.original_sha256=r.digest)
     ORDER BY l.id FOR UPDATE;
 END IF;
 IF prior.id IS NOT NULL THEN UPDATE share_decisions SET ended_at=now() WHERE id=prior.id; END IF;
 INSERT INTO share_decisions(ticket,report,actor,owner,scope,link,content,digest,reason,explanation,until_at,restores)
 VALUES(t.id,r.ticket,op_id,r.owner,operation,r.link,r.content,r.digest,
  req->>'reason',req->>'explanation',ends,prior.id) RETURNING id INTO result;
 RETURN result;
END $function$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.share_publish_notices()
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE d share_decisions; n bigint; zh text; en text; expired boolean;
BEGIN
 FOR d IN SELECT * FROM share_decisions WHERE scope<>'rating' AND (notified_at IS NULL OR
    (until_at<=now() AND ended_at IS NULL AND expiry_notified_at IS NULL))
    ORDER BY created_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
   expired:=coalesce(d.until_at<=now() AND d.ended_at IS NULL,false);
   UPDATE share_decisions SET notified_at=coalesce(notified_at,now()),expiry_notified_at=CASE WHEN expired THEN now() END WHERE id=d.id;
   IF d.ended_at IS NOT NULL OR NOT EXISTS(SELECT FROM users WHERE id=d.owner) THEN CONTINUE; END IF;
   SELECT v.zh,v.en INTO zh,en FROM (VALUES
    ('share','一条分享已被限制','A shared link has been restricted'),
    ('content','图片对外传播已受限','Sharing has been restricted for an image'),
    ('freeze','新增分享已受限','New sharing has been restricted'),
    ('suspend','账号分享已暂停','Link access has been suspended'),
    ('restore','一项分享处置已解除','A sharing restriction has been lifted')
   ) v(k,zh,en) WHERE v.k=CASE WHEN expired THEN 'restore' ELSE d.scope END;
   UPDATE inbox_clock SET last_number=last_number+1 RETURNING last_number INTO n;
   INSERT INTO inbox_events(number,topic,priority,owner,texts,expires_at)
    VALUES(n,'governance','important',d.owner,jsonb_build_object(
     'zh',jsonb_build_object('title',zh,'summary','请在工作空间查看分享管理。'),
     'en',jsonb_build_object('title',en,'summary','Review your links in Workspace.')),now()+interval '365 days');
 END LOOP;
END $function$;
-- +goose StatementEnd

-- +goose Down
-- A downgrade cannot reconstruct declarations for newly shared content.
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Private share access requires a forward migration'; END $$;
-- +goose StatementEnd
