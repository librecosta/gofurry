-- name: LockAvatarUser :one
SELECT * FROM users WHERE id = $1 FOR UPDATE;

-- name: InvalidateAvatarUploads :exec
UPDATE avatar_uploads SET pending = false WHERE user_id = $1 AND pending;

-- name: StartAvatarUpload :exec
INSERT INTO avatar_uploads (id, user_id, object_prefix, confirm_before, next_attempt)
VALUES ($1, $2, $3, $4, $4);

-- name: ConsumeAvatarUpload :execrows
DELETE FROM avatar_uploads WHERE id = $1 AND user_id = $2 AND object_prefix = $3 AND pending
AND confirm_before = $4 AND confirm_before > clock_timestamp();

-- name: QueueAvatar :exec
INSERT INTO avatar_uploads (id, user_id, object_prefix, pending, confirm_before, next_attempt)
SELECT split_part(avatar_prefix, '/', 3)::uuid, id, avatar_prefix, false,
    uuid_extract_timestamp(split_part(avatar_prefix, '/', 3)::uuid) + interval '15 minutes',
    greatest(clock_timestamp(), uuid_extract_timestamp(split_part(avatar_prefix, '/', 3)::uuid) + interval '15 minutes')
FROM users u WHERE u.id = $1 AND avatar_prefix IS NOT NULL;

-- name: ConfirmAvatar :one
WITH today AS (SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date AS day)
UPDATE users u SET avatar_prefix = $2, updated_at = clock_timestamp(), avatar_day = today.day,
    avatar_changes = CASE WHEN avatar_day = today.day THEN avatar_changes + 1 ELSE 1 END
FROM today WHERE u.id = $1 AND (avatar_day IS DISTINCT FROM today.day OR avatar_changes < 20)
RETURNING u.*;

-- name: ClearAvatar :exec
UPDATE users SET avatar_prefix = NULL, updated_at = clock_timestamp() WHERE id = $1 AND avatar_prefix IS NOT NULL;

-- name: AvatarWorkExists :one
SELECT EXISTS (SELECT FROM avatar_uploads WHERE user_id = $1);

-- Claim and invalidate together. No network call holds a database lock.
-- next_attempt doubles as a lease and failure backoff, bounded at one hour.
-- name: ClaimAvatars :many
UPDATE avatar_uploads a SET pending = false, attempts = least(10, attempts + 1),
    next_attempt = greatest(confirm_before + interval '5 minutes',
        now() + interval '1 minute' * least(60, 1 << attempts))
WHERE id IN (
    SELECT w.id FROM avatar_uploads w
    WHERE w.next_attempt <= now() AND w.confirm_before <= now()
    AND NOT EXISTS (SELECT FROM users u WHERE u.avatar_prefix = w.object_prefix)
    AND NOT EXISTS (SELECT FROM profile_details p WHERE p.cover_prefix = w.object_prefix)
    ORDER BY w.next_attempt LIMIT 50 FOR UPDATE OF w SKIP LOCKED
) RETURNING a.*;

-- A recent write gets a second sweep before the recovery record disappears.
-- name: FinishAvatar :exec
DELETE FROM avatar_uploads WHERE id = $1 AND next_attempt = $2 AND NOT pending
AND confirm_before + interval '5 minutes' <= now();

-- name: VisibleAvatar :one
SELECT EXISTS (
 SELECT FROM users u JOIN account_lifecycle a ON a.id=u.id
 WHERE u.avatar_prefix=sqlc.arg(prefix)::text AND a.state='active' AND a.close_at IS NULL
 AND NOT field_blocked(u.id,'avatar',u.avatar_prefix)
);
