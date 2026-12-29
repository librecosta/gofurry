-- name: RetireGallery :one
SELECT retire_gallery_batch($1::uuid)::boolean AS done;

-- name: ClaimGallery :many
UPDATE gallery_cleanup c SET attempts = least(10, attempts + 1),
    next_attempt = now() + interval '1 minute' * least(60, 1 << attempts)
WHERE content_id IN (
    SELECT w.content_id FROM gallery_cleanup w
    WHERE w.environment = $1 AND w.next_attempt <= now()
    AND NOT EXISTS (SELECT FROM gallery_images i WHERE i.content_id = w.content_id)
    AND NOT EXISTS (SELECT FROM gallery_uploads u WHERE u.content_id = w.content_id AND u.state IN ('pending','confirmed'))
    ORDER BY w.next_attempt LIMIT 50 FOR UPDATE OF w SKIP LOCKED
) RETURNING c.*;

-- name: RecheckGallery :exec
UPDATE gallery_cleanup SET swept = true, attempts = 0, next_attempt = now() + interval '5 minutes'
WHERE content_id = $1 AND next_attempt = $2 AND NOT swept;

-- name: FinishGallery :exec
DELETE FROM gallery_cleanup WHERE content_id = $1 AND next_attempt = $2 AND swept;

-- name: PruneGallery :exec
DELETE FROM gallery_uploads WHERE id IN (
    SELECT u.id FROM gallery_uploads u WHERE state IN ('cancelled','expired')
    AND updated_at < now() - interval '1 day'
    AND NOT EXISTS (SELECT FROM gallery_cleanup c WHERE c.content_id = u.content_id)
    ORDER BY updated_at LIMIT 500 FOR UPDATE SKIP LOCKED
);

-- name: MediaWorkExists :one
SELECT EXISTS (
    SELECT FROM users u WHERE u.id=$1
    UNION ALL
    SELECT FROM avatar_uploads a WHERE a.user_id = $1
    UNION ALL
    SELECT FROM gallery_cleanup g WHERE g.user_id = $1
);
