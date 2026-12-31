-- name: EnsureLifecycle :exec
INSERT INTO account_lifecycle (id) VALUES ($1) ON CONFLICT (id) DO NOTHING;

-- name: LockLifecycle :one
SELECT * FROM account_lifecycle WHERE id = $1 FOR UPDATE;

-- name: ApplyLifecycle :exec
UPDATE account_lifecycle SET state = $2, revision = $3,
    retired_at = CASE WHEN $2 = 'deleted' THEN clock_timestamp() END,
    close_at = CASE WHEN $2 <> 'deleted' THEN close_at END,
    retry_at = CASE WHEN $2 <> 'deleted' THEN retry_at END
WHERE id = $1;

-- name: SetClosure :one
UPDATE account_lifecycle
SET close_at = CASE WHEN sqlc.arg(requested)::boolean THEN clock_timestamp() + interval '720 hours' END
WHERE id = $1 AND state = 'active' AND
    ((close_at IS NULL AND sqlc.arg(requested)::boolean) OR
     (close_at > clock_timestamp() AND NOT sqlc.arg(requested)::boolean))
RETURNING close_at;

-- name: ClosuresDue :many
SELECT id FROM account_lifecycle WHERE close_at <= now() AND (retry_at IS NULL OR retry_at <= now())
ORDER BY retry_at NULLS FIRST, close_at LIMIT 50;

-- name: ClaimClosure :execrows
UPDATE account_lifecycle SET retry_at = clock_timestamp() + interval '1 minute'
WHERE id = $1 AND close_at <= clock_timestamp() AND (retry_at IS NULL OR retry_at <= clock_timestamp());

-- name: ReleaseFences :exec
DELETE FROM account_lifecycle WHERE id IN (
 SELECT id FROM account_lifecycle WHERE retired_at < now() - interval '10 minutes'
 AND NOT EXISTS (SELECT FROM users WHERE id = account_lifecycle.id)
 AND NOT EXISTS (SELECT FROM avatar_uploads WHERE user_id = account_lifecycle.id)
 AND NOT EXISTS (SELECT FROM gallery_cleanup WHERE user_id = account_lifecycle.id)
 ORDER BY retired_at LIMIT 500 FOR UPDATE SKIP LOCKED
);

-- name: ReserveUID :execrows
INSERT INTO allocated_uids (uid) VALUES ($1) ON CONFLICT (uid) DO NOTHING;

-- name: CreateUser :one
INSERT INTO users (id, uid) VALUES ($1,$2) RETURNING *;

-- name: GetUser :one
SELECT * FROM users WHERE id = $1;

-- name: RemoveUser :exec
DELETE FROM users WHERE id = $1;

-- name: RenameUser :one
UPDATE users SET display_name = $2, display_name_changed_at = clock_timestamp(), updated_at = clock_timestamp()
WHERE id = $1 AND (field_blocked(id,'name',display_name) OR display_name_changed_at IS NULL OR display_name_changed_at <= clock_timestamp() - interval '720 hours')
RETURNING *;

-- name: AddSession :exec
INSERT INTO user_sessions (digest,user_id,vault,expires_at) VALUES ($1,$2,$3,$4);

-- name: GetSession :one
SELECT * FROM user_sessions WHERE digest = $1 AND revoke_at IS NULL;

-- name: ReadAccess :one
-- Also used outside the snapshot immediately before releasing a response.
SELECT sqlc.embed(a),
    EXISTS (SELECT FROM user_sessions s WHERE s.digest=sqlc.arg(digest)
        AND s.user_id=a.id AND s.generation=sqlc.arg(generation)
        AND s.revoke_at IS NULL AND s.expires_at>clock_timestamp()) AS valid,
    coalesce((SELECT gallery_version FROM user_storage WHERE user_id=a.id),0)::bigint AS gallery_version,
    EXISTS (SELECT FROM storage_overages o WHERE o.user_id=a.id
        AND o.ended_at IS NULL AND o.review_at<=statement_timestamp()) AS review_due
FROM account_lifecycle a WHERE a.id=sqlc.arg(owner);

-- name: LockSession :one
SELECT user_id FROM user_sessions WHERE digest = $1 AND generation = $2 AND revoke_at IS NULL
AND expires_at > clock_timestamp() FOR UPDATE;

-- name: SaveVault :execrows
UPDATE user_sessions SET vault = $3, generation = generation + 1,
 expires_at = $4, lease_until = $5
WHERE digest = $1 AND generation = $2 AND revoke_at IS NULL
AND (lease_until IS NULL OR lease_until <= clock_timestamp() OR $5::timestamptz IS NULL);

-- name: ReleaseLease :exec
UPDATE user_sessions SET lease_until = NULL WHERE digest = $1 AND generation = $2;

-- name: SuspendSessions :exec
DELETE FROM user_sessions WHERE user_id = $1;

-- name: EndUserSessions :exec
UPDATE user_sessions SET revoke_at = now() WHERE user_id = $1 AND revoke_at IS NULL;

-- name: QueueSessionRevocation :execrows
UPDATE user_sessions SET revoke_at = now()
WHERE digest = $1 AND generation = $2 AND revoke_at IS NULL;

-- name: SignOut :one
UPDATE user_sessions SET revoke_at = clock_timestamp() + interval '60 seconds'
WHERE digest = $1 AND revoke_at IS NULL RETURNING *;

-- name: PendingRevocations :many
UPDATE user_sessions SET revoke_at = clock_timestamp() + interval '60 seconds'
WHERE digest IN (SELECT digest FROM user_sessions WHERE revoke_at <= now()
 ORDER BY revoke_at LIMIT 50 FOR UPDATE SKIP LOCKED) RETURNING *;

-- name: RemoveSession :exec
DELETE FROM user_sessions WHERE digest = $1 AND generation = $2;

-- name: ExpireSessions :exec
DELETE FROM user_sessions WHERE digest IN (
 SELECT digest FROM user_sessions WHERE expires_at <= now() - interval '30 seconds'
 ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
);
