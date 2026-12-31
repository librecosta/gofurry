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

-- name: RequestPublication :one
UPDATE profile_image_hashes SET publish_after=clock_timestamp()
 WHERE prefix=CASE WHEN sqlc.arg(avatar)::boolean
   THEN (SELECT avatar_prefix FROM users WHERE id=sqlc.arg(person))
   ELSE (SELECT cover_prefix FROM profile_details WHERE owner=sqlc.arg(person)) END
 RETURNING prefix;

-- name: DuePublication :many
SELECT prefix FROM profile_image_hashes WHERE publish_after<=now() ORDER BY publish_after LIMIT 8;

-- name: ClaimPublication :one
WITH job AS (
 UPDATE profile_image_hashes SET publish_after=clock_timestamp()+interval '1 minute'
 WHERE prefix=$1 AND publish_after<=now() RETURNING prefix,publish_after
)
SELECT j.publish_after,coalesce(u.id IS NOT NULL OR
 (d.owner IS NOT NULL AND coalesce(p.profile,true) AND NOT field_blocked(d.owner,'cover',d.cover_prefix)),false)::boolean AS publish,
 coalesce(d.cover_revision,0)::bigint AS revision,coalesce(d.framing,'{}')::jsonb AS framing,
 coalesce(d.cover_width,0)::int AS width,coalesce(d.cover_height,0)::int AS height
 FROM job j LEFT JOIN users u ON u.avatar_prefix=j.prefix
 LEFT JOIN profile_details d ON d.cover_prefix=j.prefix LEFT JOIN community_preferences p ON p.owner=d.owner;

-- name: FinishPublication :exec
UPDATE profile_image_hashes SET publish_after=NULL WHERE prefix=$1 AND publish_after=$2;
