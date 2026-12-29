-- +goose Up
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

-- These are membership generations, independent of management/API versions.
-- No per-link fan-out on writes and no eager backfill of legacy shares.
ALTER TABLE gallery_folders ADD COLUMN share_revision bigint NOT NULL DEFAULT 0;
ALTER TABLE gallery_albums ADD COLUMN share_revision bigint NOT NULL DEFAULT 0;
CREATE TABLE share_sync_state (
 link uuid PRIMARY KEY REFERENCES gallery_shares ON DELETE CASCADE,
 revision bigint NOT NULL, capacity integer NOT NULL, overflow boolean NOT NULL
);

-- Forget and history compaction can leave a governance anchor behind.
-- It no longer has a source and must not retain a checkpoint.
-- +goose StatementBegin
CREATE FUNCTION share_forget_source() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM share_sync_state WHERE link=OLD.id;
 RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER share_detached AFTER UPDATE OF target,sync ON gallery_shares
 FOR EACH ROW WHEN (OLD.sync AND (NOT NEW.sync OR NEW.target IS DISTINCT FROM OLD.target))
 EXECUTE FUNCTION share_forget_source();

-- Walk up from the changed branches, once per level for an entire statement.
-- Read the parent from the actual updated row, including after a concurrent move.
-- +goose StatementBegin
CREATE FUNCTION share_changed_folders(ids uuid[]) RETURNS void LANGUAGE plpgsql AS $$
DECLARE seen uuid[]:='{}';
BEGIN
 WHILE cardinality(ids)>0 LOOP
   WITH changed AS (
     UPDATE gallery_folders SET share_revision=share_revision+1
     WHERE id=ANY(ids) AND NOT (id=ANY(seen)) RETURNING parent_id)
   SELECT seen||ids,array_agg(DISTINCT parent_id) FILTER(WHERE parent_id IS NOT NULL)
   INTO seen,ids FROM changed;
 END LOOP;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION share_moved_folder() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM share_changed_folders(array_remove(ARRAY[OLD.parent_id,NEW.parent_id],NULL));
 RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER share_folder_change AFTER UPDATE OF name,parent_id,trash_id ON gallery_folders
 FOR EACH ROW WHEN ((OLD.name,OLD.parent_id,OLD.trash_id) IS DISTINCT FROM (NEW.name,NEW.parent_id,NEW.trash_id))
 EXECUTE FUNCTION share_moved_folder();

-- +goose StatementBegin
CREATE FUNCTION share_changed_images() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE folders uuid[]; changed uuid[];
BEGIN
 IF TG_OP='UPDATE' THEN
   WITH delta AS (
    SELECT o.folder_id AS src,n.folder_id AS dst,n.id,
     (o.trash_id,o.pending_since) IS DISTINCT FROM (n.trash_id,n.pending_since) AS visibility
    FROM previous o JOIN current_rows n USING(id)
    WHERE (o.folder_id,o.created_at,o.trash_id,o.pending_since)
       IS DISTINCT FROM (n.folder_id,n.created_at,n.trash_id,n.pending_since))
   SELECT array_remove(array_agg(DISTINCT src)||array_agg(DISTINCT dst),NULL),
          array_agg(id) FILTER(WHERE visibility) INTO folders,changed FROM delta;
   IF changed IS NOT NULL THEN
     UPDATE gallery_albums SET share_revision=share_revision+1 WHERE id=ANY(ARRAY(
       SELECT DISTINCT m.album FROM current_rows i JOIN album_members m ON m.owner=i.user_id AND m.image=i.id
       WHERE i.id=ANY(changed)));
   END IF;
 ELSE
   SELECT array_agg(DISTINCT folder_id) INTO folders FROM current_rows WHERE folder_id IS NOT NULL;
 END IF;
 -- Byte replacement is already blocked by changed_bytes. It never re-pins.
 PERFORM share_changed_folders(folders);
 RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER share_added_images AFTER INSERT ON gallery_images REFERENCING NEW TABLE AS current_rows
 FOR EACH STATEMENT EXECUTE FUNCTION share_changed_images();
CREATE TRIGGER share_removed_images AFTER DELETE ON gallery_images REFERENCING OLD TABLE AS current_rows
 FOR EACH STATEMENT EXECUTE FUNCTION share_changed_images();
CREATE TRIGGER share_updated_images AFTER UPDATE ON gallery_images REFERENCING OLD TABLE AS previous NEW TABLE AS current_rows
 FOR EACH STATEMENT EXECUTE FUNCTION share_changed_images();

-- +goose StatementBegin
CREATE FUNCTION share_changed_albums() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
   UPDATE gallery_albums SET share_revision=share_revision+1
   WHERE id=ANY(ARRAY(SELECT album FROM previous UNION SELECT album FROM current_rows));
 ELSE
   UPDATE gallery_albums SET share_revision=share_revision+1 WHERE id=ANY(ARRAY(SELECT DISTINCT album FROM current_rows));
 END IF;
 RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER share_added_members AFTER INSERT ON album_members REFERENCING NEW TABLE AS current_rows
 FOR EACH STATEMENT EXECUTE FUNCTION share_changed_albums();
CREATE TRIGGER share_removed_members AFTER DELETE ON album_members REFERENCING OLD TABLE AS current_rows
 FOR EACH STATEMENT EXECUTE FUNCTION share_changed_albums();
CREATE TRIGGER share_sorted_members AFTER UPDATE ON album_members REFERENCING OLD TABLE AS previous NEW TABLE AS current_rows
 FOR EACH STATEMENT EXECUTE FUNCTION share_changed_albums();

-- +goose StatementBegin
CREATE FUNCTION share_source_revision(s gallery_shares) RETURNS bigint LANGUAGE sql STABLE AS $$
 SELECT CASE s.kind
  WHEN 'album' THEN (SELECT share_revision FROM gallery_albums WHERE owner=s.owner AND id=s.target)
  WHEN 'folder' THEN (SELECT share_revision FROM gallery_folders WHERE user_id=s.owner AND id=s.target AND trash_id IS NULL)
 END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION share_capacity(s gallery_shares) RETURNS int LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN share_locked(s.owner,s.id,true) OR EXISTS(
   SELECT FROM gallery_shares WHERE owner=s.owner AND phase IN ('active','paused')
     AND (expires IS NULL OR expires>statement_timestamp()) OFFSET p.links)
   THEN 0 ELSE p.items END
 FROM users u JOIN storage_policy p ON p.tier=u.membership_tier WHERE u.id=s.owner
$$;
-- +goose StatementEnd

-- A higher allowance or the end of a freeze can admit previously skipped
-- candidates. A downgrade never evicts members already admitted.
-- +goose StatementBegin
CREATE FUNCTION share_synced(s gallery_shares) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT NOT s.sync OR EXISTS(
   SELECT FROM share_sync_state x WHERE x.link=s.id AND x.revision=share_source_revision(s)
   AND CASE WHEN x.overflow AND x.capacity<(
      SELECT p.items FROM users u JOIN storage_policy p ON p.tier=u.membership_tier WHERE u.id=s.owner)
     THEN x.capacity>=share_capacity(s) ELSE true END)
$$;
-- +goose StatementEnd

-- Callers hold the link lock (or just inserted the link). Capture the
-- revision BEFORE reading the scope. A later change leaves this result dirty.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION share_sync(s gallery_shares,cap int,initial boolean) RETURNS boolean LANGUAGE plpgsql AS $$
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
   -- limit. Classify only the additions that actually fit in the free slots.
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
     INSERT INTO share_items(owner,link,image,pinned,rank,path,blocked)
     SELECT s.owner,s.id,w.pic,i.content_id,w.pos,w.dirs,coalesce(a.adult,r.nsfw) IS NULL
     FROM (SELECT * FROM fresh ORDER BY pos,pic LIMIT (SELECT slots FROM room)) w
     JOIN gallery_images i ON i.id=w.pic AND i.user_id=s.owner
     LEFT JOIN gallery_ratings r ON r.content=i.content_id
     LEFT JOIN share_current a ON a.owner=s.owner AND a.scope='rating' AND a.digest=i.original_sha256
     ON CONFLICT(link,image) DO UPDATE SET present=true,left_at=NULL,rank=excluded.rank,path=excluded.path)
   SELECT count(*)>(SELECT slots FROM room) INTO full_link FROM fresh;
 END IF;
 IF s.sync THEN
   INSERT INTO share_sync_state(link,revision,capacity,overflow) VALUES(s.id,stamp,cap,full_link)
   ON CONFLICT(link) DO UPDATE SET revision=excluded.revision,capacity=excluded.capacity,overflow=excluded.overflow;
 END IF;
 RETURN full_link;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION share_available(s gallery_shares) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT s.phase='active' AND s.removed_at IS NULL AND NOT share_locked(s.owner,s.id,false)
   AND (s.expires IS NULL OR s.expires>clock_timestamp())
   AND EXISTS(SELECT FROM account_lifecycle WHERE id=s.owner AND state='active' AND close_at IS NULL)
$$;
-- +goose StatementEnd

-- STABLE makes the generation test, the visibility gate, the exact count
-- and the returned page one snapshot. Load manifests for the page only.
-- +goose StatementBegin
CREATE FUNCTION share_projection(s gallery_shares,consent boolean,op text,idx int,asset uuid,env text)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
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
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION share_visit(code text,expected bigint,adult boolean,op text,idx int,asset uuid,env text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE s gallery_shares;
BEGIN
 SELECT * INTO s FROM gallery_shares WHERE slug=code AND version=expected;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF s.sync AND NOT share_synced(s) THEN
   SELECT * INTO s FROM gallery_shares WHERE id=s.id AND slug=code AND version=expected FOR UPDATE NOWAIT;
   IF NOT FOUND OR NOT share_available(s) THEN RETURN NULL; END IF;
   IF NOT share_synced(s) THEN PERFORM share_sync(s,share_capacity(s),false); END IF;
 END IF;
 RETURN (SELECT share_projection(l,adult,op,idx,asset,env) FROM gallery_shares l
         WHERE l.id=s.id AND l.slug=code AND l.version=expected);
END $$;
-- +goose StatementEnd

-- Imports still serialize with edits. Pin the source generation until
-- settlement, so a concurrent departure cannot slip past confirmation.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION share_import_valid(k uuid,v bigint,a uuid,p uuid,confirmed boolean) RETURNS boolean LANGUAGE plpgsql AS $$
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
 RETURN share_available(s) AND (confirmed OR NOT (s.nsfw OR EXISTS(
   SELECT FROM share_members(k) WHERE adult AND NOT hidden)))
   AND EXISTS(SELECT FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.content_id=p
   WHERE EXISTS(SELECT FROM share_members(k) WHERE pic=i.id AND NOT hidden) AND m.link=k AND m.alias=a AND m.pinned=p AND NOT m.blocked AND m.present AND i.trash_id IS NULL AND i.pending_since IS NULL
   FOR SHARE OF i,m);
END $$;
-- +goose StatementEnd

-- One acknowledgement per frozen batch, not per visit. No visitor data.
CREATE TABLE share_stat_batches (
 id uuid PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX share_stat_expiry ON share_stat_batches(received_at);

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Share synchronization and aggregation require a forward migration'; END $$;
-- +goose StatementEnd
