-- name: OwnedGalleryImage :one
SELECT i.* FROM gallery_images i
JOIN gallery_uploads u ON u.content_id=i.content_id AND u.user_id = i.user_id AND u.state = 'confirmed'
WHERE i.user_id = $1 AND i.id = $2 AND u.environment = $3;

-- name: GalleryTargets :many
SELECT i.id,i.updated_at FROM gallery_images i
JOIN gallery_uploads u ON u.content_id=i.content_id AND u.user_id=i.user_id AND u.state='confirmed'
WHERE i.user_id=$1 AND u.environment=$2 AND i.id=ANY(sqlc.arg(images)::uuid[]);

-- name: UpdateGalleryMetadata :one
UPDATE gallery_images SET author_name=$3,source_url=$4,updated_at=clock_timestamp()
WHERE gallery_images.user_id=$1 AND gallery_images.id=$2
RETURNING gallery_images.id,folder_id,author_name,source_url,source_host,updated_at,
    ARRAY(SELECT t.tag_id FROM gallery_image_tags t WHERE t.user_id=$1 AND t.image_id=$2 ORDER BY t.tag_id)::uuid[] AS tag_ids;

-- name: MoveGalleryImages :execrows
UPDATE gallery_images SET folder_id = $2, updated_at = clock_timestamp()
WHERE user_id = $1 AND id=ANY(sqlc.arg(images)::uuid[]);

-- name: QueueGalleryImages :execrows
INSERT INTO gallery_cleanup (content_id,user_id,environment,original_mime,next_attempt)
SELECT u.content_id,u.user_id,u.environment,u.resources->'original'->>'mime',expires_at + interval '2 minutes'
FROM gallery_uploads u JOIN gallery_images i ON i.content_id=u.content_id AND i.user_id=u.user_id WHERE u.user_id = $1 AND i.id=ANY(sqlc.arg(images)::uuid[]) AND u.state = 'confirmed';

-- name: DeleteGalleryImages :many
DELETE FROM gallery_images WHERE user_id = $1 AND id=ANY(sqlc.arg(images)::uuid[]) RETURNING original_bytes,content_id;

-- name: RemoveGalleryProvenance :execrows
DELETE FROM gallery_uploads WHERE user_id = $1 AND content_id=ANY(sqlc.arg(contents)::uuid[]) AND state = 'confirmed';

-- name: ReleaseGalleryBytes :execrows
UPDATE user_storage SET used_bytes = used_bytes - sqlc.arg(amount)::bigint, updated_at = clock_timestamp()
WHERE user_id = sqlc.arg(owner) AND used_bytes >= sqlc.arg(amount)::bigint;
