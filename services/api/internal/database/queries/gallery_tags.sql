-- name: ListGalleryTags :many
SELECT id,name,created_at,updated_at FROM gallery_tags WHERE user_id=$1 ORDER BY gallery_fold(name),id LIMIT 1000;

-- name: CountGalleryTags :one
SELECT count(*) FROM gallery_tags WHERE user_id=$1;

-- name: OwnedGalleryTags :one
SELECT count(*) FROM gallery_tags WHERE user_id=$1 AND id=ANY(sqlc.arg(tags)::uuid[]);

-- name: CreateGalleryTag :one
INSERT INTO gallery_tags(user_id,name) VALUES ($1,$2) RETURNING id,name,created_at,updated_at;

-- name: RenameGalleryTag :one
UPDATE gallery_tags SET name=$3,updated_at=clock_timestamp() WHERE user_id=$1 AND id=$2
RETURNING id,name,created_at,updated_at;

-- name: DeleteGalleryTag :execrows
DELETE FROM gallery_tags WHERE user_id=$1 AND id=$2;

-- name: GalleryImageTags :many
SELECT image_id,tag_id FROM gallery_image_tags
WHERE user_id=$1 AND image_id=ANY(sqlc.arg(images)::uuid[]) ORDER BY image_id,tag_id;

-- name: AddGalleryTags :exec
INSERT INTO gallery_image_tags(user_id,image_id,tag_id)
SELECT sqlc.arg(owner)::uuid,i.id,t.id FROM unnest(sqlc.arg(images)::uuid[]) AS i(id)
CROSS JOIN unnest(sqlc.arg(tags)::uuid[]) AS t(id)
ON CONFLICT DO NOTHING;

-- name: RemoveGalleryTags :exec
DELETE FROM gallery_image_tags WHERE user_id=$1 AND image_id=ANY(sqlc.arg(images)::uuid[])
AND (sqlc.arg(clear_all)::boolean OR tag_id=ANY(sqlc.arg(tags)::uuid[]));

-- name: TouchTaggedImages :exec
UPDATE gallery_images SET updated_at=clock_timestamp() WHERE user_id=$1 AND id=ANY(sqlc.arg(images)::uuid[]);

-- name: TouchGalleryTagMembers :exec
UPDATE gallery_images i SET updated_at=clock_timestamp() FROM gallery_image_tags t
WHERE i.user_id=$1 AND t.user_id=i.user_id AND t.image_id=i.id AND t.tag_id=$2;
