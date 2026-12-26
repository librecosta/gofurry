-- name: GalleryImages :many
SELECT i.* FROM gallery_images i
JOIN gallery_uploads u ON u.image_id = i.id AND u.user_id = i.user_id AND u.state = 'confirmed'
WHERE i.user_id = sqlc.arg(owner) AND u.environment = sqlc.arg(environment)
    AND (i.created_at, i.id) < (sqlc.arg(before_time)::timestamptz, sqlc.arg(before_id)::uuid)
ORDER BY i.created_at DESC, i.id DESC LIMIT sqlc.arg(page_size);

-- name: GalleryRootImages :many
SELECT i.* FROM gallery_images i
JOIN gallery_uploads u ON u.image_id = i.id AND u.user_id = i.user_id AND u.state = 'confirmed'
WHERE i.user_id = sqlc.arg(owner) AND u.environment = sqlc.arg(environment)
    AND i.folder_id IS NULL
    AND (i.created_at, i.id) < (sqlc.arg(before_time)::timestamptz, sqlc.arg(before_id)::uuid)
ORDER BY i.created_at DESC, i.id DESC LIMIT sqlc.arg(page_size);

-- name: GalleryFolderImages :many
SELECT i.* FROM gallery_images i
JOIN gallery_uploads u ON u.image_id = i.id AND u.user_id = i.user_id AND u.state = 'confirmed'
WHERE i.user_id = sqlc.arg(owner) AND u.environment = sqlc.arg(environment)
    AND i.folder_id = sqlc.arg(folder)::uuid
    AND (i.created_at, i.id) < (sqlc.arg(before_time)::timestamptz, sqlc.arg(before_id)::uuid)
ORDER BY i.created_at DESC, i.id DESC LIMIT sqlc.arg(page_size);

-- name: OwnedGalleryImage :one
SELECT i.* FROM gallery_images i
JOIN gallery_uploads u ON u.image_id = i.id AND u.user_id = i.user_id AND u.state = 'confirmed'
WHERE i.user_id = $1 AND i.id = $2 AND u.environment = $3;

-- name: MoveGalleryImage :execrows
UPDATE gallery_images SET folder_id = $3, updated_at = clock_timestamp()
WHERE user_id = $1 AND id = $2;

-- name: QueueGalleryImage :execrows
INSERT INTO gallery_cleanup (image_id,user_id,environment,original_mime,next_attempt)
SELECT image_id,user_id,environment,resources->'original'->>'mime',expires_at + interval '2 minutes'
FROM gallery_uploads u WHERE u.user_id = $1 AND u.image_id = $2 AND u.state = 'confirmed';

-- name: RemoveGalleryImage :one
DELETE FROM gallery_images WHERE user_id = $1 AND id = $2 RETURNING original_bytes;

-- name: RemoveGalleryProvenance :execrows
DELETE FROM gallery_uploads WHERE user_id = $1 AND image_id = $2 AND state = 'confirmed';

-- name: ReleaseGalleryBytes :execrows
UPDATE user_storage SET used_bytes = used_bytes - sqlc.arg(amount)::bigint, updated_at = clock_timestamp()
WHERE user_id = sqlc.arg(owner) AND used_bytes >= sqlc.arg(amount)::bigint;
