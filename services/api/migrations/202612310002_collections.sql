-- +goose Up
CREATE OR REPLACE VIEW storage_policy AS
SELECT 'free'::text AS tier, 2000000000::bigint AS limit_bytes, 10000000000::bigint AS weekly_bytes, 2000::bigint AS weekly_files,
 50 AS links, 100 AS items, 20 AS albums
UNION ALL SELECT 'go',   15000000000,  75000000000, 10000, 200, 500, 50
UNION ALL SELECT 'plus', 50000000000, 250000000000, 30000, 500, 1000, 200
UNION ALL SELECT 'pro', 100000000000, 500000000000, 50000, 2000, 2000, 500;

CREATE TABLE gallery_albums (
 id uuid PRIMARY KEY DEFAULT uuidv7(), owner uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100), description text NOT NULL DEFAULT '' CHECK(length(description)<=2000),
 cover uuid, rank bigint NOT NULL, version bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner,id)
);
CREATE INDEX album_order ON gallery_albums(owner,rank,id);
CREATE TABLE album_members (
 owner uuid NOT NULL, album uuid NOT NULL, image uuid NOT NULL, rank bigint NOT NULL,
 PRIMARY KEY(album,image), FOREIGN KEY(owner,album) REFERENCES gallery_albums(owner,id) ON DELETE CASCADE,
 FOREIGN KEY(owner,image) REFERENCES gallery_images(user_id,id) ON DELETE CASCADE
);
CREATE INDEX album_members_order ON album_members(album,rank,image);
CREATE INDEX album_members_image ON album_members(owner,image);
ALTER TABLE gallery_albums ADD FOREIGN KEY(id,cover) REFERENCES album_members(album,image) ON DELETE SET NULL (cover);

CREATE TABLE gallery_shares (
 id uuid PRIMARY KEY DEFAULT uuidv7(), owner uuid NOT NULL REFERENCES users ON DELETE CASCADE, slug text UNIQUE NOT NULL,
 version bigint NOT NULL DEFAULT 1, phase text NOT NULL DEFAULT 'active' CHECK(phase IN ('active','paused','revoked','restricted')),
 kind text NOT NULL CHECK(kind IN ('image','selection','folder','album')), target uuid, sync boolean NOT NULL,
 title text NOT NULL CHECK(length(title)<=150), description text NOT NULL CHECK(length(description)<=2000),
 nsfw boolean NOT NULL, password_hash text, expires timestamptz, download text NOT NULL CHECK(download IN ('view','preview','original')),
 strip boolean NOT NULL, allow_save boolean NOT NULL, bulk boolean NOT NULL,
 identity_visible boolean NOT NULL, names boolean NOT NULL, credits boolean NOT NULL, paths boolean NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 visits bigint NOT NULL DEFAULT 0, downloads bigint NOT NULL DEFAULT 0, last_visit timestamptz,
 UNIQUE(owner,id), CHECK(NOT allow_save OR download<>'view')
);
CREATE INDEX shares_owner ON gallery_shares(owner,created_at DESC,id);
CREATE INDEX shares_target ON gallery_shares(owner,kind,target);
CREATE TABLE share_items (
 owner uuid NOT NULL, link uuid NOT NULL, image uuid NOT NULL, pinned uuid NOT NULL,
 alias uuid NOT NULL DEFAULT gen_random_uuid(), rank bigint NOT NULL, path text[] NOT NULL DEFAULT '{}',
 blocked boolean NOT NULL DEFAULT false, present boolean NOT NULL DEFAULT true,
 PRIMARY KEY(link,image), UNIQUE(link,alias),
 FOREIGN KEY(owner,link) REFERENCES gallery_shares(owner,id) ON DELETE CASCADE,
 FOREIGN KEY(owner,image) REFERENCES gallery_images(user_id,id) ON DELETE CASCADE
);
CREATE INDEX share_image ON share_items(owner,image);
CREATE INDEX share_order ON share_items(link,rank,image) WHERE present;
-- Ratings attach to bytes, not a mutable filename. Never downgrade an existing classification.
CREATE TABLE gallery_ratings (
 content uuid PRIMARY KEY REFERENCES gallery_images(content_id) ON DELETE CASCADE, nsfw boolean NOT NULL
);
CREATE TABLE share_imports (
 intent uuid PRIMARY KEY REFERENCES gallery_uploads ON DELETE CASCADE,
 link uuid NOT NULL, version bigint NOT NULL, item uuid NOT NULL, pinned uuid NOT NULL
);

-- +goose StatementBegin
CREATE FUNCTION gallery_invalidate_share() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='gallery_images' THEN
   UPDATE share_items SET blocked=true WHERE owner=OLD.user_id AND image=OLD.id AND NOT blocked;
   IF OLD.content_id<>NEW.content_id THEN DELETE FROM gallery_ratings WHERE content=OLD.content_id; END IF;
   RETURN NEW;
 END IF;
 UPDATE gallery_shares SET phase='revoked',password_hash=NULL,version=version+1,updated_at=now()
 WHERE target=OLD.id AND kind=TG_ARGV[0] AND phase<>'revoked';
 RETURN OLD;
END $$;
-- +goose StatementEnd
CREATE TRIGGER changed_bytes BEFORE UPDATE OF content_id,trash_id,pending_since ON gallery_images
 FOR EACH ROW WHEN (NEW.content_id<>OLD.content_id OR NEW.trash_id IS NOT NULL OR NEW.pending_since IS NOT NULL)
 EXECUTE FUNCTION gallery_invalidate_share();
CREATE TRIGGER removed_album BEFORE DELETE ON gallery_albums FOR EACH ROW EXECUTE FUNCTION gallery_invalidate_share('album');
CREATE TRIGGER removed_folder BEFORE DELETE ON gallery_folders FOR EACH ROW EXECUTE FUNCTION gallery_invalidate_share('folder');
CREATE TRIGGER trashed_folder AFTER UPDATE OF trash_id ON gallery_folders FOR EACH ROW WHEN (NEW.trash_id IS NOT NULL)
 EXECUTE FUNCTION gallery_invalidate_share('folder');

-- +goose StatementBegin
CREATE FUNCTION album_command(uid uuid,r jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE a gallery_albums; op text:=r->>'action'; k uuid:=(r->>'id')::uuid;
 cap int; ids uuid[]; pos bigint; step int; other uuid; rows_json jsonb;
BEGIN
 SELECT p.albums INTO STRICT cap FROM users u JOIN storage_policy p ON p.tier=u.membership_tier WHERE u.id=album_command.uid;
 IF op='create' THEN
   IF (SELECT count(*) FROM gallery_albums WHERE owner=uid)>=cap THEN RAISE EXCEPTION 'album_limit'; END IF;
   INSERT INTO gallery_albums(owner,name,description,rank)
    SELECT uid,trim(r->>'name'),coalesce(r->>'description',''),coalesce(min(rank),0)-1 FROM gallery_albums WHERE owner=uid RETURNING id INTO k;
 ELSIF op<>'list' THEN
   SELECT * INTO a FROM gallery_albums WHERE owner=uid AND id=k FOR UPDATE;
   IF NOT FOUND OR (op<>'add' AND a.version IS DISTINCT FROM (r->>'version')::bigint) THEN RAISE EXCEPTION 'gallery_changed'; END IF;
   SELECT array_agg(x::uuid ORDER BY n) INTO ids FROM jsonb_array_elements_text(r->'images') WITH ORDINALITY z(x,n);
   IF coalesce(cardinality(ids),0)>2000 OR EXISTS(SELECT FROM unnest(ids) x WHERE NOT EXISTS(
     SELECT FROM gallery_images i WHERE i.user_id=uid AND i.id=x AND i.trash_id IS NULL AND i.pending_since IS NULL))
     THEN RAISE EXCEPTION 'gallery_changed'; END IF;
   IF op='delete' THEN DELETE FROM gallery_albums WHERE id=k;
   ELSIF op='edit' THEN UPDATE gallery_albums SET name=trim(r->>'name'),description=coalesce(r->>'description','') WHERE id=k;
   ELSIF op='cover' AND EXISTS(SELECT FROM album_members WHERE album=k AND image=ids[1]) THEN
     UPDATE gallery_albums SET cover=ids[1] WHERE id=k;
   ELSIF op='add' THEN
     SELECT coalesce(max(rank),0) INTO pos FROM album_members WHERE album=k;
     INSERT INTO album_members(owner,album,image,rank) SELECT uid,k,x,pos+n FROM unnest(ids) WITH ORDINALITY z(x,n) ON CONFLICT DO NOTHING;
     IF NOT FOUND THEN RETURN jsonb_build_object('id',k); END IF;
   ELSIF op='remove' THEN DELETE FROM album_members WHERE album=k AND image=ANY(ids);
   ELSIF op IN ('up','down') THEN
     step:=CASE WHEN op='up' THEN -1 ELSE 1 END;
     IF ids IS NULL THEN
       SELECT id INTO other FROM gallery_albums WHERE owner=uid AND (rank-a.rank)*step>0 ORDER BY rank*step LIMIT 1;
       IF FOUND THEN UPDATE gallery_albums SET rank=CASE WHEN id=k THEN (SELECT rank FROM gallery_albums WHERE id=other) ELSE a.rank END,
         version=version+1 WHERE id IN (k,other); END IF;
     ELSE
       SELECT rank INTO pos FROM album_members WHERE album=k AND image=ids[1];
       SELECT m.image INTO other FROM album_members m JOIN gallery_images i ON i.id=m.image
        WHERE m.album=k AND i.trash_id IS NULL AND i.pending_since IS NULL AND (m.rank-pos)*step>0 ORDER BY m.rank*step LIMIT 1;
       IF FOUND THEN UPDATE album_members SET rank=CASE WHEN image=ids[1] THEN (SELECT rank FROM album_members WHERE album=k AND image=other) ELSE pos END
         WHERE album=k AND image IN (ids[1],other); END IF;
     END IF;
   ELSE RAISE EXCEPTION 'gallery_changed'; END IF;
   UPDATE gallery_albums SET version=version+1,updated_at=now() WHERE id=k;
 ELSE
   SELECT jsonb_agg(to_jsonb(d) ORDER BY d.rank) INTO rows_json FROM (
     SELECT a1.id,a1.name,a1.description,a1.updated_at,a1.version,a1.rank,c.total,c.first_image AS cover,
       EXISTS(SELECT FROM gallery_shares s WHERE s.owner=uid AND s.target=a1.id AND s.kind='album' AND s.phase='active' AND (s.expires IS NULL OR s.expires>now())) AS shared
     FROM gallery_albums a1 CROSS JOIN LATERAL (
       SELECT count(*) AS total,(array_agg(m.image ORDER BY (m.image IS NOT DISTINCT FROM a1.cover) DESC,m.rank))[1] AS first_image
       FROM album_members m JOIN gallery_images i ON i.id=m.image WHERE m.album=a1.id AND i.trash_id IS NULL AND i.pending_since IS NULL
     ) c WHERE a1.owner=uid ORDER BY a1.rank LIMIT 500
   ) d;
   RETURN jsonb_build_object('albums',coalesce(rows_json,'[]'),'limit',cap);
 END IF;
 RETURN jsonb_build_object('id',k);
END $$;
-- +goose StatementEnd

-- Root-relative paths only. Preserve existing members first when a dynamic source grows past the cap.
-- +goose StatementBegin
CREATE FUNCTION share_scope(s gallery_shares) RETURNS TABLE(pic uuid,pos bigint,dirs text[]) LANGUAGE sql STABLE AS $$
 WITH RECURSIVE tree(id,parts) AS (
 SELECT f.id,ARRAY[]::text[] FROM gallery_folders f WHERE s.kind='folder' AND f.id=s.target AND f.user_id=s.owner AND f.trash_id IS NULL
 UNION ALL SELECT f.id,t.parts||f.name FROM gallery_folders f JOIN tree t ON f.parent_id=t.id WHERE f.user_id=s.owner AND f.trash_id IS NULL)
 SELECT i.id,row_number() OVER (ORDER BY t.parts,i.created_at,i.id),t.parts FROM tree t JOIN gallery_images i
 ON i.user_id=s.owner AND i.folder_id=t.id WHERE i.trash_id IS NULL AND i.pending_since IS NULL
 UNION ALL SELECT i.id,m.rank,ARRAY[]::text[] FROM album_members m JOIN gallery_images i ON m.image=i.id
 WHERE s.kind='album' AND m.album=s.target AND m.owner=s.owner AND i.trash_id IS NULL AND i.pending_since IS NULL
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION share_sync(s gallery_shares,cap int,initial boolean) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE occupied int; n int;
BEGIN
 IF NOT initial AND NOT s.sync THEN RETURN false; END IF;
 IF NOT initial THEN
   WITH wanted AS MATERIALIZED (SELECT * FROM share_scope(s)),
   delta AS (SELECT a.image,w.pos,w.dirs FROM share_items a LEFT JOIN wanted w ON w.pic=a.image WHERE a.link=s.id AND a.present)
   UPDATE share_items x SET present=d.pos IS NOT NULL,rank=coalesce(d.pos,x.rank),path=coalesce(d.dirs,x.path)
     FROM delta d WHERE x.link=s.id AND x.image=d.image AND (d.pos IS NULL OR x.rank<>d.pos OR x.path<>d.dirs);
 END IF;
 SELECT count(*) INTO occupied FROM share_items WHERE link=s.id AND present;
 WITH fresh AS MATERIALIZED (
 SELECT w.pic,w.pos,w.dirs,i.content_id,r.nsfw FROM share_scope(s) w JOIN gallery_images i ON i.id=w.pic
 LEFT JOIN gallery_ratings r ON r.content=i.content_id
 WHERE NOT EXISTS(SELECT FROM share_items m WHERE m.link=s.id AND m.image=w.pic AND m.present)
 ORDER BY w.pos,w.pic LIMIT greatest(0,cap-occupied)+1),
 added AS (
 INSERT INTO share_items(owner,link,image,pinned,rank,path,blocked)
 SELECT s.owner,s.id,pic,content_id,pos,dirs,NOT initial AND nsfw IS NULL FROM fresh ORDER BY pos,pic LIMIT greatest(0,cap-occupied)
 ON CONFLICT(link,image) DO UPDATE SET present=true,rank=excluded.rank,path=excluded.path)
 SELECT count(*) INTO n FROM fresh;
 RETURN n>greatest(0,cap-occupied);
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION share_command(uid uuid,r jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE op text:=r->>'action'; s gallery_shares; cap storage_policy; used int; overflow boolean:=false; initial boolean:=op='create';
 opts jsonb:=r->'options'; stamp timestamptz:=clock_timestamp(); cnt int; target_id uuid:=(r->>'target')::uuid; result jsonb;
BEGIN
 SELECT p.* INTO STRICT cap FROM users u JOIN storage_policy p ON p.tier=u.membership_tier WHERE u.id=share_command.uid;
 SELECT count(*) INTO used FROM gallery_shares WHERE owner=uid AND phase IN ('active','paused') AND (expires IS NULL OR expires>stamp);
 IF op='list' THEN
   WITH page AS (
    SELECT a.*,(CASE WHEN a.phase IN ('active','paused') AND a.expires<=stamp THEN 'expired' ELSE a.phase END) AS status
    FROM gallery_shares a WHERE a.owner=uid AND position(lower(coalesce(r->>'q','')) in lower(a.title))>0
     AND (target_id IS NULL OR a.target=target_id OR EXISTS(SELECT FROM share_items m WHERE m.link=a.id AND m.image=target_id AND m.present))
     AND (coalesce(r->>'filter','')='' OR r->>'filter'=CASE WHEN a.phase IN ('active','paused') AND a.expires<=stamp THEN 'expired' ELSE a.phase END)
    ORDER BY a.created_at DESC,a.id LIMIT 31 OFFSET coalesce((r->>'page')::int,0)*30)
   SELECT jsonb_agg((to_jsonb(d)-'password_hash'-'owner')||jsonb_build_object('locked',d.password_hash IS NOT NULL,'total',c.total,'blocked',c.blocked,'cover',c.cover) ORDER BY d.created_at DESC,d.id)
   INTO result FROM page d CROSS JOIN LATERAL (
     SELECT count(*) AS total,count(*) FILTER(WHERE m.blocked) AS blocked,(array_agg(m.image ORDER BY m.rank) FILTER(WHERE NOT m.blocked))[1] AS cover
     FROM share_items m WHERE m.link=d.id AND m.present) c;
   RETURN jsonb_build_object('links',coalesce(result,'[]'),'used',used,'limit',cap.links,'max',cap.items);
 END IF;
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
 IF initial AND cnt=0 THEN RAISE EXCEPTION 'share_empty'; END IF;
 IF op IN ('resume','confirm','rotate','edit','create') THEN
    IF cnt>cap.items THEN RAISE EXCEPTION 'item_limit'; END IF;
    IF NOT initial AND used+(CASE WHEN s.expires<=stamp THEN 1 ELSE 0 END)>cap.links THEN RAISE EXCEPTION 'link_limit'; END IF;
 END IF;
 IF op IN ('edit','create') THEN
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
   s.nsfw:=s.nsfw OR (r->>'adult')::boolean;
 ELSE RAISE EXCEPTION 'gallery_changed'; END IF;
 IF op IN ('create','edit','confirm') THEN
   IF s.download='original' AND s.strip AND EXISTS(SELECT FROM share_items m JOIN gallery_images i ON i.id=m.image
     WHERE m.link=s.id AND m.present AND NOT m.blocked AND (i.original_bytes>16777216 OR i.resources->'original'->>'mime' NOT IN ('image/jpeg','image/png','image/webp','image/gif')))
     THEN RAISE EXCEPTION 'privacy_unsupported'; END IF;
   INSERT INTO gallery_ratings(content,nsfw) SELECT pinned,s.nsfw FROM share_items WHERE link=s.id AND present AND NOT blocked
    AND (op<>'confirm' OR pinned=(r->>'content')::uuid)
   ON CONFLICT(content) DO UPDATE SET nsfw=true WHERE excluded.nsfw AND NOT gallery_ratings.nsfw;
 END IF;
 UPDATE gallery_shares SET title=s.title,description=s.description,phase=s.phase,slug=s.slug,version=s.version+1,updated_at=stamp,
   nsfw=s.nsfw,expires=s.expires,download=s.download,strip=s.strip,allow_save=s.allow_save,bulk=s.bulk,identity_visible=s.identity_visible,
   names=s.names,credits=s.credits,paths=s.paths,password_hash=s.password_hash WHERE id=s.id RETURNING * INTO s;
 RETURN jsonb_build_object('id',s.id,'slug',s.slug,'version',s.version,'expires',s.expires);
END $$;
-- +goose StatementEnd

-- Caller validates a password proof bound to this revision and the trusted Web confirmation.
-- +goose StatementBegin
CREATE FUNCTION share_visit(code text,expected bigint,adult boolean,op text,idx int,asset uuid,env text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE s gallery_shares; cap storage_policy; overflow boolean; rows_json jsonb; total int; label text; hero uuid;
BEGIN
 SELECT * INTO s FROM gallery_shares WHERE slug=code AND version=expected FOR UPDATE;
 IF NOT FOUND OR s.phase<>'active' OR s.expires<=clock_timestamp() OR NOT EXISTS(
    SELECT FROM account_lifecycle WHERE id=s.owner AND state='active' AND close_at IS NULL) THEN RETURN NULL; END IF;
 IF s.sync THEN
   SELECT p.* INTO cap FROM users u JOIN storage_policy p ON p.tier=u.membership_tier WHERE u.id=s.owner;
   overflow:=share_sync(s,CASE WHEN (SELECT count(*) FROM gallery_shares WHERE owner=s.owner AND phase IN ('active','paused')
    AND (expires IS NULL OR expires>now()))>cap.links THEN 0 ELSE cap.items END,false);
 END IF;
 IF s.nsfw OR EXISTS(SELECT FROM share_items m JOIN gallery_ratings g ON m.pinned=g.content WHERE m.link=s.id AND m.present AND g.nsfw) THEN
   IF NOT s.nsfw THEN UPDATE gallery_shares SET nsfw=true WHERE id=s.id; END IF;
   IF NOT adult THEN RETURN '{"gate":"adult"}'; END IF;
 END IF;
 IF op='save' AND NOT s.allow_save OR op IN ('save','download') AND s.download='view' THEN RETURN NULL; END IF;
 IF s.identity_visible THEN SELECT display_name INTO label FROM users WHERE id=s.owner; END IF;
 IF s.kind='album' THEN SELECT cover INTO hero FROM gallery_albums WHERE id=s.target AND owner=s.owner; END IF;
 WITH visible AS NOT MATERIALIZED (
 SELECT m.alias,m.path,m.rank,i.id,i.content_id,i.resources,i.original_filename,i.author_name,i.source_url
 FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.user_id=s.owner AND i.content_id=m.pinned
 JOIN gallery_uploads u ON u.content_id=i.content_id AND u.environment=env AND u.state='confirmed'
 JOIN gallery_ratings g ON g.content=m.pinned
 WHERE m.link=s.id AND m.present AND NOT m.blocked AND i.trash_id IS NULL AND i.pending_since IS NULL),
 page AS (SELECT * FROM visible WHERE asset IS NULL OR alias=asset
 ORDER BY (id IS NOT DISTINCT FROM hero) DESC,rank,id LIMIT 36 OFFSET idx*36)
 SELECT (SELECT count(*) FROM visible),jsonb_agg(jsonb_build_object(
 'id',alias,'path',CASE WHEN s.paths THEN path END,'name',CASE WHEN s.names THEN original_filename END,
 'author',CASE WHEN s.credits THEN author_name END,'source',CASE WHEN s.credits THEN source_url END,
 'pinned',content_id,'resources',resources) ORDER BY (id IS NOT DISTINCT FROM hero) DESC,rank,id)
 INTO total,rows_json FROM page;
 IF op='visit' THEN UPDATE gallery_shares SET visits=visits+1,last_visit=now() WHERE id=s.id;
 ELSIF op='download' AND rows_json IS NOT NULL THEN UPDATE gallery_shares SET downloads=downloads+1 WHERE id=s.id;
 END IF;
 RETURN jsonb_build_object('title',s.title,'description',s.description,'kind',s.kind,'download',s.download,'strip',s.strip,'bulk',s.bulk,
  'save',s.allow_save,'identity',label,'items',coalesce(rows_json,'[]'),'total',total,'expires',s.expires);
END $$;
-- +goose StatementEnd

-- Lock the current policy through commit. Never accept a replacement under a stale alias.
-- +goose StatementBegin
CREATE FUNCTION share_import_valid(k uuid,v bigint,a uuid,p uuid) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE s gallery_shares;
BEGIN
 SELECT * INTO s FROM gallery_shares WHERE id=k AND version=v AND phase='active' AND allow_save FOR UPDATE;
 IF NOT FOUND OR s.expires<=clock_timestamp() OR NOT EXISTS(SELECT FROM account_lifecycle WHERE id=s.owner AND state='active' AND close_at IS NULL) THEN RETURN false; END IF;
 RETURN EXISTS(SELECT FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.content_id=p
   WHERE m.link=k AND m.alias=a AND m.pinned=p AND NOT m.blocked AND m.present AND i.trash_id IS NULL AND i.pending_since IS NULL
     AND (NOT s.sync OR EXISTS(SELECT FROM share_scope(s) WHERE pic=i.id))
   FOR SHARE OF i,m);
END $$;
-- +goose StatementEnd
