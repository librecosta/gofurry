-- name: Albums :one
SELECT album_command(sqlc.arg(owner)::uuid,sqlc.arg(payload)::jsonb)::jsonb AS result;
-- name: Shares :one
SELECT share_command(sqlc.arg(owner)::uuid,sqlc.arg(payload)::jsonb)::jsonb AS result;
-- name: ShareGate :one
-- A public-to-the-link, already synchronized page can be authorized and
-- projected in one snapshot. Passwords and dirty sources take the second
-- step only after the Go gate succeeds.
SELECT id,owner,version,coalesce(password_hash,'')::text AS secret,
 CASE WHEN service_status(owner,'workspace')<>'active' OR share_locked(owner,id,false) OR NOT EXISTS(
   SELECT FROM account_lifecycle WHERE id=s.owner AND state='active' AND close_at IS NULL)
   THEN 'restricted' ELSE phase END::text AS phase,expires,
 CASE WHEN password_hash IS NULL AND (NOT s.sync OR share_synced(s))
   THEN coalesce(share_projection(s,sqlc.arg(adult)::boolean,sqlc.arg(operation)::text,
     sqlc.arg(idx)::integer,sqlc.narg(asset)::uuid,sqlc.arg(env)::text),'null'::jsonb)
 END::jsonb AS projection
FROM gallery_shares s WHERE slug=sqlc.arg(slug)::text;
-- name: ShareVisit :one
SELECT share_visit(sqlc.arg(slug)::text,sqlc.arg(revision)::bigint,sqlc.arg(adult)::boolean,sqlc.arg(operation)::text,
 sqlc.arg(idx)::integer,sqlc.narg(asset)::uuid,sqlc.arg(env)::text)::jsonb AS result;
-- name: AttachImport :execrows
INSERT INTO share_imports(intent,link,version,item,pinned,adult)
 SELECT sqlc.arg(intent)::uuid,sqlc.arg(link)::uuid,sqlc.arg(revision)::bigint,sqlc.arg(item)::uuid,sqlc.arg(pinned)::uuid,sqlc.arg(adult)::boolean
 WHERE share_import_valid(sqlc.arg(link),sqlc.arg(revision),sqlc.arg(item),sqlc.arg(pinned),sqlc.arg(adult));
-- name: ImportValid :one
SELECT NOT EXISTS(SELECT FROM share_imports WHERE intent=$1 AND NOT share_import_valid(link,version,item,pinned,adult)) AS valid;
-- name: AlbumMembership :many
SELECT image FROM album_members WHERE owner=$1 AND album=$2 AND image=ANY(sqlc.arg(images)::uuid[]);
-- name: RestrictLink :execrows
-- A downgrade never prevents withdrawing grants.
UPDATE gallery_shares SET download='view',allow_save=false,strip=true,bulk=false,
 identity_visible=false,names=false,credits=false,paths=false,version=version+1,updated_at=now()
 WHERE id=$1 AND owner=$2 AND version=$3 AND phase IN ('active','paused') AND removed_at IS NULL AND compacted_at IS NULL AND (expires IS NULL OR expires>now());

-- name: DiscardImport :exec
DELETE FROM share_imports WHERE intent=$1;

-- name: ShareGrantCurrent :one
-- Revalidate at delivery, after signing or loading any local media. Alias
-- rotation on confirmation prevents a replacement inheriting an older grant.
SELECT EXISTS (
 SELECT FROM gallery_shares s WHERE s.id=sqlc.arg(link)::uuid AND s.version=sqlc.arg(revision)::bigint
 AND share_available(s) AND (NOT s.sync OR share_synced(s))
 AND (sqlc.arg(consent)::boolean OR NOT (s.nsfw OR EXISTS(
   SELECT FROM share_members(s.id) WHERE adult AND NOT hidden)))
 AND cardinality(sqlc.arg(aliases)::uuid[]) = (
   SELECT count(*) FROM share_items m JOIN gallery_images i ON i.id=m.image AND i.content_id=m.pinned
   WHERE m.link=s.id AND m.alias=ANY(sqlc.arg(aliases)::uuid[]) AND m.present AND NOT m.blocked
   AND i.trash_id IS NULL AND i.pending_since IS NULL AND NOT EXISTS(
     SELECT FROM share_current d WHERE d.owner=s.owner AND d.scope='content' AND d.digest=i.original_sha256))
) AS valid;

-- name: ApplyShareStats :execrows
-- Reject stale replays even after receipt collection. The immutable payload
-- and the receipt are applied atomically, including after an ambiguous commit.
WITH batch AS (SELECT sqlc.arg(payload)::jsonb AS body),
accepted AS (
 INSERT INTO share_stat_batches(id)
 SELECT (body->>'id')::uuid FROM batch
 WHERE to_timestamp((body->>'at')::bigint) BETWEEN clock_timestamp()-interval '1 hour' AND clock_timestamp()+interval '5 minutes'
 ON CONFLICT DO NOTHING RETURNING id)
UPDATE gallery_shares s SET visits=s.visits+d.visits, downloads=s.downloads+d.downloads,
 last_visit=greatest(s.last_visit,to_timestamp(nullif(d.last_ms,0)/1000.0))
FROM batch b CROSS JOIN LATERAL jsonb_to_recordset(b.body->'rows')
 AS d(link uuid,visits bigint,downloads bigint,last_ms bigint)
WHERE s.id=d.link AND s.removed_at IS NULL AND EXISTS(SELECT FROM accepted);

-- name: PruneShareStats :exec
DELETE FROM share_stat_batches WHERE id IN (
 SELECT id FROM share_stat_batches WHERE received_at<statement_timestamp()-interval '2 hours'
 ORDER BY received_at LIMIT 64
);

-- name: ReorderAlbums :one
-- WithUser serializes collection writes for this owner. Compare the full
-- sequence under that lock, then reuse existing rank slots without touching
-- album content versions, timestamps or dynamic sharing revisions.
WITH slots AS MATERIALIZED (
 SELECT id,rank,row_number() OVER (ORDER BY rank,id) AS pos
 FROM gallery_albums WHERE owner=sqlc.arg(owner)::uuid ORDER BY rank,id LIMIT 501
), accepted AS (
 SELECT array_agg(id ORDER BY pos)=sqlc.arg(previous)::uuid[]
   AND count(*) <= (SELECT p.albums FROM users u JOIN storage_policy p ON p.tier=u.membership_tier
                     WHERE u.id=sqlc.arg(owner)) AS ok FROM slots
), moved AS (
 UPDATE gallery_albums a SET rank=s.rank
 FROM slots s JOIN unnest(sqlc.arg(arrangement)::uuid[]) WITH ORDINALITY AS wanted(id,pos) ON wanted.pos=s.pos
 WHERE (SELECT ok FROM accepted) AND a.owner=sqlc.arg(owner) AND a.id=wanted.id AND a.rank<>s.rank
 RETURNING a.id
)
SELECT coalesce(ok,false)::boolean AS accepted FROM accepted;

-- name: GallerySharedImages :many
-- The caller has already selected a visible page of confirmed images.
-- Check each candidate link once. Never synchronize a dirty scope on browse.
WITH candidates AS MATERIALIZED (
 SELECT m.image,m.link
 FROM unnest(sqlc.arg(images)::uuid[]) AS page(id)
 JOIN share_items m ON m.owner=sqlc.arg(owner)::uuid AND m.image=page.id
 JOIN gallery_images i ON i.id=page.id AND i.user_id=m.owner AND i.content_id=m.pinned
 WHERE m.present AND NOT m.blocked AND i.trash_id IS NULL AND i.pending_since IS NULL
   AND NOT EXISTS (SELECT FROM share_current b WHERE b.owner=m.owner
                   AND b.scope='content' AND b.digest=i.original_sha256)
), available AS MATERIALIZED (
 SELECT s.id FROM (SELECT DISTINCT link FROM candidates) links
 JOIN gallery_shares s ON s.id=links.link AND s.owner=sqlc.arg(owner)
 WHERE share_available(s) AND share_synced(s)
)
SELECT DISTINCT c.image FROM candidates c JOIN available v ON v.id=c.link;
