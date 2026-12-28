-- Cleanup follows the immutable physical prefix, including after profile removal.
-- name: RetireGallery :exec
INSERT INTO gallery_cleanup(content_id,user_id,environment,original_mime,next_attempt)
SELECT content_id,user_id,environment,resources->'original'->>'mime',expires_at + interval '2 minutes'
FROM gallery_uploads g WHERE g.user_id = $1 AND state = 'pending'
UNION ALL
-- Missing provenance must fail the transaction, never lose the image keys.
SELECT i.content_id,i.user_id,u.environment,i.resources->'original'->>'mime',u.expires_at + interval '2 minutes'
FROM gallery_images i LEFT JOIN gallery_uploads u
ON u.content_id = i.content_id AND u.user_id = i.user_id AND u.state = 'confirmed'
WHERE i.user_id = $1;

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
    SELECT FROM avatar_uploads a WHERE a.user_id = $1
    UNION ALL
    SELECT FROM gallery_cleanup g WHERE g.user_id = $1
);
