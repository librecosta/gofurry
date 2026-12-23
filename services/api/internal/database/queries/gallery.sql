-- name: ListGalleryFolders :many
SELECT id, parent_id, name FROM gallery_folders WHERE user_id = $1 ORDER BY name, id;

-- name: CreateGalleryFolder :one
INSERT INTO gallery_folders (user_id, parent_id, name) VALUES ($1, $2, $3)
RETURNING id, parent_id, name;

-- name: UpdateGalleryFolder :one
UPDATE gallery_folders SET parent_id = $3, name = $4, updated_at = clock_timestamp()
WHERE user_id = $1 AND id = $2
RETURNING id, parent_id, name;

-- name: DeleteGalleryFolder :execrows
DELETE FROM gallery_folders WHERE user_id = $1 AND id = $2;
