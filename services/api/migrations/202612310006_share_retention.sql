-- +goose Up
SET LOCAL lock_timeout='3s';

-- Existing links start in a bounded classification queue. Never infer
-- revocation from edits or visits. The upgrade floor is not an event date.
ALTER TABLE gallery_shares ALTER COLUMN slug DROP NOT NULL,
 ADD COLUMN revoked_at timestamptz,
 ADD COLUMN compacted_at timestamptz,
 ADD COLUMN history_count integer,
 ADD COLUMN removed_at timestamptz,
 ADD COLUMN draining boolean NOT NULL DEFAULT false,
 ADD COLUMN history_due timestamptz DEFAULT '-infinity';
ALTER TABLE gallery_shares ALTER COLUMN history_due DROP DEFAULT;
CREATE INDEX share_history_due ON gallery_shares(history_due) WHERE history_due IS NOT NULL;
ALTER TABLE share_items ADD COLUMN left_at timestamptz;
CREATE INDEX share_departures ON share_items(left_at NULLS FIRST) WHERE NOT present AND NOT blocked;

-- +goose StatementBegin
CREATE FUNCTION share_deadline() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.phase='revoked' THEN
   IF TG_OP='INSERT' OR OLD.phase<>'revoked' THEN
     NEW.revoked_at:=clock_timestamp();
     NEW.history_due:=NEW.revoked_at+interval '720 hours';
   END IF;
 ELSIF NEW.phase IN ('active','paused') THEN
   NEW.history_due:=NEW.expires+interval '2160 hours';
 END IF;
 RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER share_deadline BEFORE INSERT OR UPDATE OF phase,expires ON gallery_shares
 FOR EACH ROW EXECUTE FUNCTION share_deadline();

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION share_sync(s gallery_shares,cap int,initial boolean) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE occupied int; n int;
BEGIN
 IF NOT initial AND NOT s.sync THEN RETURN false; END IF;
 IF NOT initial THEN
   IF share_locked(s.owner,s.id,true) THEN cap:=0; END IF;
   WITH wanted AS MATERIALIZED (SELECT * FROM share_scope(s)),
   delta AS (SELECT a.image,w.pos,w.dirs FROM share_items a LEFT JOIN wanted w ON w.pic=a.image WHERE a.link=s.id AND a.present)
   UPDATE share_items x SET present=d.pos IS NOT NULL,
     left_at=CASE WHEN d.pos IS NULL THEN statement_timestamp() END,rank=coalesce(d.pos,x.rank),path=coalesce(d.dirs,x.path)
     FROM delta d WHERE x.link=s.id AND x.image=d.image AND (d.pos IS NULL OR x.rank<>d.pos OR x.path<>d.dirs);
 END IF;
 SELECT count(*) INTO occupied FROM share_items WHERE link=s.id AND present;
 WITH fresh AS MATERIALIZED (
 SELECT w.pic,w.pos,w.dirs,i.content_id,coalesce(a.adult,r.nsfw) AS nsfw FROM share_scope(s) w JOIN gallery_images i ON i.id=w.pic
 LEFT JOIN gallery_ratings r ON r.content=i.content_id
 LEFT JOIN share_current a ON a.owner=s.owner AND a.scope='rating' AND a.digest=i.original_sha256
 WHERE NOT EXISTS(SELECT FROM share_items m WHERE m.link=s.id AND m.image=w.pic AND m.present)
 ORDER BY w.pos,w.pic LIMIT greatest(0,cap-occupied)+1),
 added AS (
 INSERT INTO share_items(owner,link,image,pinned,rank,path,blocked)
 SELECT s.owner,s.id,pic,content_id,pos,dirs,NOT initial AND nsfw IS NULL FROM fresh ORDER BY pos,pic LIMIT greatest(0,cap-occupied)
 ON CONFLICT(link,image) DO UPDATE SET present=true,left_at=NULL,rank=excluded.rank,path=excluded.path)
 SELECT count(*) INTO n FROM fresh;
 RETURN n>greatest(0,cap-occupied);
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION share_command(uid uuid,r jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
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
          AND d.expires+interval '2160 hours'>stamp THEN d.expires+interval '2160 hours' END))||jsonb_build_object('notices',share_notices(uid,d.id),'limited',c.limited,'effective',d.nsfw OR c.adult,'locked',d.password_hash IS NOT NULL,'total',coalesce(d.history_count,c.total),'blocked',c.blocked,'cover',c.cover) ORDER BY d.created_at DESC,d.id)
   INTO result FROM page d CROSS JOIN LATERAL (
     SELECT count(*) AS total,count(*) FILTER(WHERE m.blocked) AS blocked,
      coalesce(bool_or(v.adult AND NOT v.hidden),false) AS adult,count(*) FILTER(WHERE v.hidden) AS limited,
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
  INSERT INTO gallery_shares(owner,slug,kind,target,sync,title,description,nsfw,download,strip,allow_save,bulk,identity_visible,names,credits,paths)
   VALUES(uid,r->>'slug',r->>'kind',target_id,r->>'kind' IN ('folder','album') AND coalesce((r->>'sync')::boolean,false),
   '','',false,'view',true,false,false,false,false,false,false) RETURNING * INTO s;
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
   s.nsfw:=s.nsfw OR (opts->>'nsfw')::boolean;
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
   INSERT INTO gallery_ratings(content,nsfw) SELECT pinned,CASE WHEN op='confirm' THEN (r->>'adult')::boolean ELSE s.nsfw END
    FROM share_items WHERE link=s.id AND present AND NOT blocked AND (op='confirm' OR s.kind='image' OR (op='create' AND NOT s.nsfw))
    AND (op<>'confirm' OR pinned=(r->>'content')::uuid)
   ON CONFLICT(content) DO UPDATE SET nsfw=true WHERE excluded.nsfw AND NOT gallery_ratings.nsfw;
 END IF;
 UPDATE gallery_shares SET title=s.title,description=s.description,phase=s.phase,slug=s.slug,version=s.version+1,updated_at=stamp,
   nsfw=s.nsfw,expires=s.expires,download=s.download,strip=s.strip,allow_save=s.allow_save,bulk=s.bulk,identity_visible=s.identity_visible,
   names=s.names,credits=s.credits,paths=s.paths,password_hash=s.password_hash WHERE id=s.id RETURNING * INTO s;
 RETURN jsonb_build_object('id',s.id,'slug',s.slug,'version',s.version,'expires',s.expires);
END $$;
-- +goose StatementEnd

-- All transitions use the link lock shared with visits, edits and imports.
-- At most 100 summaries and 1,000 members per transaction, independent
-- of past churn. Never cascade a link until its members have drained.
-- +goose StatementBegin
CREATE FUNCTION maintain_share_history() RETURNS void LANGUAGE plpgsql AS $$
DECLARE stamp timestamptz:=statement_timestamp(); batch uuid[];
BEGIN
 batch:=ARRAY(SELECT id FROM gallery_shares WHERE history_due<=stamp
              ORDER BY history_due LIMIT 100 FOR UPDATE SKIP LOCKED);
 -- Legacy revocations get a full 30 + 150 days from first observation.
 UPDATE gallery_shares SET history_due=CASE
    WHEN phase='revoked' THEN stamp+interval '720 hours'
    WHEN phase IN ('active','paused') THEN expires+interval '2160 hours' END
 WHERE id=ANY(batch) AND history_due='-infinity';

 UPDATE gallery_shares s SET compacted_at=stamp,draining=true,version=version+1,
    history_count=(SELECT count(*) FROM share_items m WHERE m.link=s.id AND m.present),
    slug=NULL,target=NULL,description='',password_hash=NULL,sync=false,download='view',
    strip=true,allow_save=false,bulk=false,identity_visible=false,names=false,credits=false,paths=false
 WHERE id=ANY(batch) AND history_due<=stamp AND compacted_at IS NULL;

 DELETE FROM share_items WHERE ctid IN (
    SELECT m.ctid FROM share_items m JOIN gallery_shares s ON s.id=m.link
    WHERE m.link=ANY(batch) AND s.draining LIMIT 1000 FOR UPDATE OF m SKIP LOCKED);
 UPDATE gallery_shares s SET draining=false,history_due=CASE
    WHEN removed_at IS NOT NULL THEN stamp
    WHEN phase='revoked' THEN coalesce(revoked_at+interval '4320 hours',history_due+interval '3600 hours')
    ELSE expires+interval '4320 hours' END
 WHERE id=ANY(batch) AND draining AND NOT EXISTS(SELECT FROM share_items WHERE link=s.id);

 -- Reports reference immutable IDs without an FK. Keep only the case
 -- anchor needed by apply_decision; reports, appeals and decisions live independently.
 UPDATE gallery_shares s SET removed_at=coalesce(removed_at,stamp),title='',history_count=NULL,
    visits=0,downloads=0,last_visit=NULL,history_due=NULL
 WHERE id=ANY(batch) AND NOT draining AND compacted_at IS NOT NULL AND history_due<=stamp
 AND EXISTS(SELECT FROM share_reports r WHERE r.owner=s.owner AND r.link=s.id);
 DELETE FROM gallery_shares WHERE id=ANY(batch) AND NOT draining AND compacted_at IS NOT NULL AND history_due<=stamp;

 -- Untimed legacy departures first get a full grace period. Never discard
 -- a safety block. A new entry gets a fresh alias and a fresh rating check.
 WITH candidates AS MATERIALIZED (
    SELECT link,image,left_at FROM share_items
    WHERE NOT present AND NOT blocked AND (left_at IS NULL OR left_at<=stamp-interval '720 hours')
    ORDER BY left_at NULLS FIRST LIMIT 500
 ), locked AS MATERIALIZED (
    SELECT id FROM gallery_shares WHERE id IN (SELECT link FROM candidates) AND sync
    ORDER BY id FOR UPDATE SKIP LOCKED
 ), marked AS (
    UPDATE share_items m SET left_at=stamp FROM candidates c JOIN locked l ON l.id=c.link
    WHERE m.link=c.link AND m.image=c.image AND NOT m.present AND NOT m.blocked AND m.left_at IS NULL
 )
 DELETE FROM share_items m USING candidates c JOIN locked l ON l.id=c.link
 WHERE m.link=c.link AND m.image=c.image AND NOT m.present AND NOT m.blocked
   AND m.left_at=c.left_at AND m.left_at<=stamp-interval '720 hours';
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Share retention requires a forward migration'; END $$;
-- +goose StatementEnd
