-- name: GalleryStorage :one
-- Match gallery_pending_owner for per-account reads. The expiry sweep
-- uses gallery_pending_expiry and replacement uses gallery_upload_target.
SELECT p.limit_bytes, p.weekly_bytes, p.weekly_files, coalesce(s.used_bytes, 0)::bigint AS used_bytes,
    coalesce(s.reserved_bytes, 0)::bigint AS reserved_bytes,
    date_trunc('week',statement_timestamp(),'UTC')::timestamptz AS week_start,
    CASE WHEN s.upload_week=date_trunc('week',statement_timestamp(),'UTC') THEN s.uploaded_bytes ELSE 0 END::bigint AS uploaded_bytes,
    CASE WHEN s.upload_week=date_trunc('week',statement_timestamp(),'UTC') THEN s.uploaded_files ELSE 0 END::bigint AS uploaded_files,
    w.pending_bytes, w.pending_files,
    (SELECT o.started_at FROM storage_overages o WHERE o.user_id=u.id AND o.ended_at IS NULL) AS over_since
FROM users u JOIN storage_policy p ON p.tier=u.membership_tier
LEFT JOIN user_storage s ON s.user_id=u.id
CROSS JOIN LATERAL (
    SELECT coalesce(sum(g.original_bytes),0)::bigint AS pending_bytes,count(*) AS pending_files
    FROM gallery_uploads g WHERE g.user_id=u.id AND g.state IS NOT DISTINCT FROM 'pending'
      AND g.reserved_week=date_trunc('week',statement_timestamp(),'UTC')
) w
WHERE u.id=$1;

-- name: LockStorageTier :one
SELECT id FROM users WHERE id=$1 FOR SHARE;

-- name: GalleryExpiryDue :one
SELECT EXISTS (SELECT FROM gallery_uploads WHERE user_id=$1 AND state IS NOT DISTINCT FROM 'pending'
    AND confirm_before<=statement_timestamp());

-- name: StorageDrift :many
SELECT s.user_id FROM user_storage s JOIN users u ON u.id=s.user_id
JOIN storage_policy p ON p.tier=u.membership_tier
LEFT JOIN storage_overages o ON o.user_id=u.id AND o.ended_at IS NULL
WHERE (s.used_bytes>p.limit_bytes) <> (o.id IS NOT NULL) LIMIT 50;

-- name: ReconcileStorage :exec
SELECT reconcile_storage($1::uuid);

-- name: ProtectedUsage :one
SELECT coalesce(sum(original_bytes),0)::bigint AS protected_bytes, count(*) AS protected_files
FROM gallery_images WHERE user_id=$1 AND protected;

-- name: ChangeProtection :one
WITH RECURSIVE roots AS (
    SELECT r.id FROM gallery_folders r WHERE r.trash_id IS NULL AND r.user_id=sqlc.arg(owner) AND r.id=ANY(sqlc.arg(folders)::uuid[])
), branch AS (
    SELECT id FROM roots
    UNION
    SELECT f.id FROM gallery_folders f JOIN branch b ON f.parent_id=b.id WHERE f.trash_id IS NULL AND f.user_id=sqlc.arg(owner)
), targets AS (
    SELECT i.id, i.protected, i.original_bytes FROM gallery_images i
    JOIN LATERAL (
        SELECT 1 FROM gallery_uploads g
        WHERE g.user_id=i.user_id AND g.image_id=i.id AND g.content_id=i.content_id
            AND g.state='confirmed' AND g.environment=sqlc.arg(environment)::text LIMIT 1
    ) published ON true
    WHERE i.trash_id IS NULL AND i.user_id=sqlc.arg(owner)
      AND (i.id=ANY(sqlc.arg(images)::uuid[]) OR (i.pending_since IS NULL AND i.folder_id IN (SELECT id FROM branch)))
), request AS (
    SELECT count(*) FILTER (WHERE t.id=ANY(sqlc.arg(images)::uuid[])) AS direct_count,
        coalesce(sum(t.original_bytes) FILTER (WHERE NOT t.protected),0)::bigint AS growth
    FROM targets t
), valid AS (
    SELECT direct_count=cardinality(sqlc.arg(images)::uuid[])
        AND (SELECT count(*) FROM roots)=cardinality(sqlc.arg(folders)::uuid[]) AS found,
        NOT sqlc.arg(enable)::boolean OR growth<=sqlc.arg(remaining)::bigint AS fits, growth FROM request
), changed AS (
    UPDATE gallery_images i SET protected=sqlc.arg(enable), updated_at=statement_timestamp()
    FROM valid v WHERE v.found AND v.fits AND i.user_id=sqlc.arg(owner)
    AND i.protected<>sqlc.arg(enable) AND i.id IN (SELECT id FROM targets)
    RETURNING i.id
)
SELECT v.found::boolean AS found, v.fits::boolean AS fits, v.growth, (SELECT count(*) FROM changed)::bigint AS changed,
  statement_timestamp()::timestamptz AS stamp FROM valid v;

-- name: GalleryFolderExists :one
SELECT EXISTS (SELECT FROM gallery_folders WHERE trash_id IS NULL AND user_id = $1 AND id = $2);

-- name: GalleryImageByHash :one
SELECT id, folder_id,CASE WHEN trash_id IS NOT NULL THEN 'trash' WHEN pending_since IS NOT NULL THEN 'pending' ELSE 'gallery' END::text AS location FROM gallery_images WHERE user_id = $1 AND original_sha256 = $2;

-- name: GalleryUploadPending :one
SELECT EXISTS (SELECT FROM gallery_uploads WHERE user_id = $1 AND original_sha256 = $2 AND state IS NOT DISTINCT FROM 'pending');

-- name: StartGalleryUpload :exec
INSERT INTO gallery_uploads (id, image_id, user_id, folder_id, original_filename, source_url,
    resources, environment, issued_at, expires_at, confirm_before, content_id, replaces, previous_bytes, taken_at, camera_local)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16);

-- name: GetGalleryUpload :one
SELECT id, image_id, content_id, replaces, previous_bytes, reserved_week, original_bytes, folder_id, state, original_filename, source_url,
    CASE WHEN state='confirmed' THEN (SELECT i.resources FROM gallery_images i
        WHERE i.user_id=u.user_id AND i.id=u.image_id AND i.content_id=u.content_id)
        ELSE u.resources END::jsonb AS resources, environment, issued_at, expires_at, confirm_before
FROM gallery_uploads u WHERE u.user_id = $1 AND u.id = $2;

-- name: CancelGalleryUpload :exec
UPDATE gallery_uploads SET state = 'cancelled', updated_at = clock_timestamp()
WHERE user_id = $1 AND id = $2 AND state = 'pending';

-- name: ExpireGalleryUploads :exec
UPDATE gallery_uploads SET state = 'expired', updated_at = clock_timestamp()
WHERE user_id = $1 AND state IS NOT DISTINCT FROM 'pending' AND confirm_before <= statement_timestamp();

-- name: GalleryExpiryOwners :many
-- Bound the due prefix before grouping. One owner can have several uploads.
SELECT user_id FROM (
    SELECT user_id,confirm_before FROM gallery_uploads
    WHERE (state='pending') IS TRUE AND confirm_before<=now()
    ORDER BY confirm_before,user_id LIMIT 500
) due GROUP BY user_id ORDER BY min(confirm_before),user_id LIMIT 50;

-- name: GalleryActivity :one
SELECT (SELECT count(*) FROM gallery_uploads g WHERE g.user_id = $1 AND state IS NOT DISTINCT FROM 'pending') AS active,
    (SELECT count(*) FROM gallery_uploads g WHERE g.user_id = $1 AND issued_at >= now() - interval '63 seconds') AS recent;

-- name: ConfirmGalleryUpload :execrows
-- Use one statement timestamp for the eligibility check, publication and settlement.
WITH published AS (
    INSERT INTO gallery_images(id,content_id,user_id,folder_id,original_filename,source_url,resources,taken_at,camera_local)
    SELECT image_id,content_id,user_id,folder_id,original_filename,source_url,resources,taken_at,camera_local FROM gallery_uploads u
    WHERE u.user_id = sqlc.arg(owner) AND u.id = sqlc.arg(intent) AND state = 'pending'
      AND confirm_before > statement_timestamp()
      AND date_trunc('week',statement_timestamp(),'UTC')=sqlc.arg(approved_week)::timestamptz
      AND replaces IS NULL AND (folder_id IS NULL OR EXISTS (SELECT FROM gallery_folders f WHERE f.trash_id IS NULL AND f.user_id = u.user_id AND f.id = u.folder_id))
    RETURNING content_id
)
UPDATE gallery_uploads u SET state = 'confirmed', updated_at = clock_timestamp()
FROM published p WHERE u.content_id = p.content_id AND u.user_id=sqlc.arg(owner) AND u.id=sqlc.arg(intent);

-- name: PendingReplacement :one
SELECT EXISTS(SELECT FROM gallery_uploads WHERE user_id=$1 AND image_id=$2 AND state='pending');

-- name: ReplaceGalleryImage :execrows
-- The current folder, user edits, protection and tag links stay on the logical row.
WITH published AS (
    UPDATE gallery_images i SET content_id=u.content_id,resources=u.resources,
        original_filename=u.original_filename,taken_at=u.taken_at,camera_local=u.camera_local,updated_at=clock_timestamp()
    FROM gallery_uploads u
    WHERE u.user_id=sqlc.arg(owner) AND u.id=sqlc.arg(intent) AND u.state='pending'
      AND u.confirm_before>statement_timestamp()
      AND date_trunc('week',statement_timestamp(),'UTC')=sqlc.arg(approved_week)::timestamptz
      AND i.trash_id IS NULL AND i.pending_since IS NULL AND i.user_id=u.user_id AND i.id=u.image_id AND i.content_id=u.replaces AND i.original_bytes=u.previous_bytes
    RETURNING i.content_id,u.replaces
), retired AS (
    INSERT INTO gallery_cleanup (content_id,user_id,environment,original_mime,next_attempt)
    SELECT old.content_id,old.user_id,old.environment,old.resources->'original'->>'mime',old.expires_at+interval '2 minutes'
    FROM gallery_uploads old JOIN published p ON p.replaces=old.content_id
    WHERE old.state='confirmed' AND old.user_id=sqlc.arg(owner)
    RETURNING content_id
)
UPDATE gallery_uploads u SET state='confirmed',updated_at=clock_timestamp()
FROM published p JOIN retired r ON r.content_id=p.replaces
WHERE u.content_id=p.content_id AND u.user_id=sqlc.arg(owner) AND u.id=sqlc.arg(intent);
