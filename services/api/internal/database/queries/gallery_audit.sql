-- Keyset scans only. The CLI never holds an account lock over object storage calls.
-- name: AuditOwners :many
SELECT id FROM users WHERE id>sqlc.arg(marker)::uuid ORDER BY id LIMIT sqlc.arg(amount)::int;

-- name: AuditBalance :one
SELECT a.state, (a.close_at IS NOT NULL)::boolean AS closing, a.revision, u.membership_tier,
    coalesce(s.used_bytes,0)::bigint AS used, coalesce(s.reserved_bytes,0)::bigint AS reserved,
    coalesce(s.gallery_version,0)::bigint AS generation, coalesce(s.xmin::text,'')::text AS stamp,
    date_trunc('week',statement_timestamp(),'UTC')::timestamptz AS week_start,
    CASE WHEN s.upload_week=date_trunc('week',statement_timestamp(),'UTC') THEN s.uploaded_bytes ELSE 0 END::bigint AS uploaded,
    CASE WHEN s.upload_week=date_trunc('week',statement_timestamp(),'UTC') THEN s.uploaded_files ELSE 0 END::bigint AS files,
    p.limit_bytes, EXISTS(SELECT FROM storage_overages o WHERE o.user_id=u.id AND ended_at IS NULL) AS episode
FROM users u JOIN account_lifecycle a ON u.id=a.id JOIN storage_policy p ON p.tier=u.membership_tier
LEFT JOIN user_storage s ON s.user_id=u.id WHERE u.id=$1;

-- name: AuditImages :many
SELECT i.id,i.content_id,i.original_bytes,i.protected,(i.trash_id IS NOT NULL)::boolean AS trash,
    (i.pending_since IS NOT NULL)::boolean AS recovering,
    coalesce(g.state='confirmed' AND gallery_proven(g.resources,i.resources),false)::boolean AS proven
FROM gallery_images i LEFT JOIN gallery_uploads g ON g.user_id=i.user_id AND g.image_id=i.id AND g.content_id=i.content_id
WHERE i.user_id=sqlc.arg(owner)::uuid AND i.id>sqlc.arg(marker)::uuid ORDER BY i.id LIMIT 500;

-- name: AuditUploads :many
SELECT g.image_id,g.content_id,g.original_bytes,g.previous_bytes,g.state,g.reserved_week,
    (g.confirm_before<=statement_timestamp())::boolean AS overdue,
    (g.replaces IS NULL OR g.state='confirmed' OR EXISTS(
        SELECT FROM gallery_images i WHERE i.user_id=g.user_id AND i.id=g.image_id
        AND i.content_id=g.replaces AND i.original_bytes=g.previous_bytes))::boolean AS proven
FROM gallery_uploads g WHERE g.user_id=sqlc.arg(owner)::uuid AND g.state IN ('confirmed','pending')
AND (g.image_id,g.content_id)>(sqlc.arg(image)::uuid,sqlc.arg(content)::uuid)
ORDER BY g.image_id,g.content_id LIMIT 500;

-- name: FixBalance :exec
WITH saved AS (
    INSERT INTO storage_repairs(owner,previous_used,previous_reserved,actual_used,actual_reserved)
    VALUES(sqlc.arg(owner),sqlc.arg(previous_used),sqlc.arg(previous_reserved),sqlc.arg(actual_used),sqlc.arg(actual_reserved))
    RETURNING owner,actual_used,actual_reserved
)
INSERT INTO user_storage(user_id,used_bytes,reserved_bytes)
SELECT owner,actual_used,actual_reserved FROM saved
ON CONFLICT(user_id) DO UPDATE SET used_bytes=excluded.used_bytes, reserved_bytes=excluded.reserved_bytes, updated_at=clock_timestamp();

-- name: AuditObjects :many
SELECT i.id,i.content_id,i.resources,g.environment,i.xmin::text AS stamp,
    (g.state='confirmed' AND gallery_proven(g.resources,i.resources))::boolean AS proven
FROM gallery_images i JOIN gallery_uploads g ON g.user_id=i.user_id AND g.image_id=i.id AND g.content_id=i.content_id
WHERE i.user_id=sqlc.arg(owner)::uuid AND i.id>sqlc.arg(marker)::uuid
  AND (sqlc.narg(image)::uuid IS NULL OR i.id=sqlc.narg(image))
  AND (sqlc.narg(content)::uuid IS NULL OR i.content_id=sqlc.narg(content))
ORDER BY i.id LIMIT sqlc.arg(amount)::int;

-- name: AuditReferences :many
WITH targets AS (SELECT unnest(sqlc.arg(contents)::uuid[]) AS cid)
SELECT t.cid::uuid AS content, (CASE
    WHEN (u.user_id IS NOT NULL AND (u.user_id<>sqlc.arg(owner) OR u.environment<>sqlc.arg(env)))
      OR (c.user_id IS NOT NULL AND (c.user_id<>sqlc.arg(owner) OR c.environment<>sqlc.arg(env))) THEN 'foreign'
    WHEN c.content_id IS NOT NULL THEN 'cleanup'
    WHEN i.content_id IS NOT NULL AND u.state='confirmed' THEN 'confirmed'
    WHEN u.state='pending' OR u.expires_at+interval '2 minutes'>now() THEN 'reserved'
    WHEN i.content_id IS NOT NULL OR u.content_id IS NOT NULL THEN 'review'
    ELSE 'unreferenced' END)::text AS status,
    coalesce(i.resources,u.resources,'{}'::jsonb)::jsonb AS resources
FROM targets t LEFT JOIN gallery_uploads u ON u.content_id=t.cid
LEFT JOIN gallery_images i ON i.content_id=t.cid LEFT JOIN gallery_cleanup c ON c.content_id=t.cid;
