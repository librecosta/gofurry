-- name: OwnedGalleryImage :one
SELECT i.* FROM gallery_images i
JOIN gallery_uploads u ON u.content_id=i.content_id AND u.user_id = i.user_id AND u.state = 'confirmed'
WHERE i.trash_id IS NULL AND i.pending_since IS NULL AND i.user_id = $1 AND i.id = $2 AND u.environment = $3;

-- name: GalleryCoverImages :many
SELECT i.* FROM gallery_images i
JOIN gallery_uploads u ON u.content_id=i.content_id AND u.image_id=i.id AND u.user_id=i.user_id AND u.state='confirmed'
WHERE i.trash_id IS NULL AND i.pending_since IS NULL AND i.user_id=$1 AND u.environment=$2 AND i.id=ANY(sqlc.arg(images)::uuid[]);

-- name: GalleryTargets :many
SELECT i.id,i.updated_at FROM gallery_images i
JOIN gallery_uploads u ON u.content_id=i.content_id AND u.user_id=i.user_id AND u.state='confirmed'
WHERE i.trash_id IS NULL AND i.pending_since IS NULL AND i.user_id=$1 AND u.environment=$2 AND i.id=ANY(sqlc.arg(images)::uuid[]);

-- name: UpdateGalleryMetadata :one
UPDATE gallery_images SET author_name=$3,source_url=$4,updated_at=clock_timestamp()
WHERE trash_id IS NULL AND pending_since IS NULL AND gallery_images.user_id=$1 AND gallery_images.id=$2
RETURNING gallery_images.id,folder_id,author_name,source_url,source_host,updated_at,
    ARRAY(SELECT t.tag_id FROM gallery_image_tags t WHERE t.user_id=$1 AND t.image_id=$2 ORDER BY t.tag_id)::uuid[] AS tag_ids;

-- name: MoveGalleryImages :execrows
UPDATE gallery_images SET folder_id = $2, updated_at = clock_timestamp()
WHERE trash_id IS NULL AND pending_since IS NULL AND user_id = $1 AND id=ANY(sqlc.arg(images)::uuid[]);

-- name: RemoveGalleryProvenance :execrows
DELETE FROM gallery_uploads WHERE user_id = $1 AND content_id=ANY(sqlc.arg(contents)::uuid[]) AND state = 'confirmed';
