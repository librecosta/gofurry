-- name: Albums :one
SELECT album_command(sqlc.arg(owner)::uuid,sqlc.arg(payload)::jsonb)::jsonb AS result;
-- name: Shares :one
SELECT share_command(sqlc.arg(owner)::uuid,sqlc.arg(payload)::jsonb)::jsonb AS result;
-- name: ShareGate :one
SELECT id,owner,version,coalesce(password_hash,'')::text AS secret,CASE WHEN share_locked(owner,id,false) OR NOT EXISTS(SELECT FROM account_lifecycle WHERE id=gallery_shares.owner AND state='active' AND close_at IS NULL) THEN 'restricted' ELSE phase END::text AS phase,expires FROM gallery_shares WHERE slug=sqlc.arg(slug)::text;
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
