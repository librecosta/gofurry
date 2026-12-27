-- name: ListGalleryFolders :many
SELECT id, parent_id, name FROM gallery_folders WHERE user_id = $1 ORDER BY parent_id NULLS FIRST, sort_order, id;

-- name: GallerySiblingOrder :many
SELECT id, sort_order FROM gallery_folders
WHERE user_id = $1 AND parent_id IS NOT DISTINCT FROM sqlc.narg(parent_id)::uuid
ORDER BY sort_order, id;

-- name: SpaceGallerySiblings :exec
WITH ranked AS (
    SELECT s.id, row_number() OVER (ORDER BY s.sort_order, s.id) * 1024 AS position
    FROM gallery_folders s
    WHERE s.user_id = sqlc.arg(owner) AND s.parent_id IS NOT DISTINCT FROM sqlc.narg(parent_id)::uuid
      AND s.id <> sqlc.arg(moving)
)
UPDATE gallery_folders AS f SET sort_order = ranked.position FROM ranked
WHERE f.id = ranked.id AND f.sort_order <> ranked.position;

-- name: CreateGalleryFolder :one
INSERT INTO gallery_folders (user_id, parent_id, name, sort_order) VALUES ($1, $2, $3, $4)
RETURNING id, parent_id, name;

-- name: UpdateGalleryFolder :one
UPDATE gallery_folders SET parent_id = $3, name = $4, sort_order = COALESCE(sqlc.narg(placement)::bigint, sort_order), updated_at = clock_timestamp()
WHERE user_id = $1 AND id = $2
RETURNING id, parent_id, name;

-- name: DeleteGalleryFolder :execrows
DELETE FROM gallery_folders WHERE user_id = $1 AND id = $2;
