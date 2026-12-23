-- name: GalleryStorage :one
SELECT u.membership_tier, coalesce(s.used_bytes, 0)::bigint AS used_bytes,
    coalesce(s.reserved_bytes, 0)::bigint AS reserved_bytes
FROM users u LEFT JOIN user_storage s ON s.user_id = u.id WHERE u.id = $1;

-- name: GalleryFolderExists :one
SELECT EXISTS (SELECT FROM gallery_folders WHERE user_id = $1 AND id = $2);

-- name: GalleryImageByHash :one
SELECT id, folder_id FROM gallery_images WHERE user_id = $1 AND original_sha256 = $2;

-- name: GalleryUploadPending :one
SELECT EXISTS (SELECT FROM gallery_uploads WHERE user_id = $1 AND original_sha256 = $2 AND state = 'pending');

-- name: StartGalleryUpload :exec
INSERT INTO gallery_uploads (id, image_id, user_id, folder_id, original_filename, source_url,
    resources, environment, issued_at, expires_at, confirm_before)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11);

-- name: GetGalleryUpload :one
SELECT id, image_id, folder_id, state, original_filename, source_url, resources,
    environment, issued_at, expires_at, confirm_before
FROM gallery_uploads WHERE user_id = $1 AND id = $2;

-- name: CancelGalleryUpload :exec
UPDATE gallery_uploads SET state = 'cancelled', updated_at = clock_timestamp()
WHERE user_id = $1 AND id = $2 AND state = 'pending';

-- name: ExpireGalleryUploads :exec
UPDATE gallery_uploads SET state = 'expired', updated_at = clock_timestamp()
WHERE user_id = $1 AND state = 'pending' AND confirm_before <= statement_timestamp();

-- name: GalleryExpiryOwners :many
SELECT user_id FROM gallery_uploads WHERE state = 'pending' AND confirm_before <= now()
GROUP BY user_id ORDER BY min(confirm_before) LIMIT 50;

-- name: CancelGallerySubtree :exec
WITH RECURSIVE branch AS (
    SELECT g.id FROM gallery_folders g WHERE g.user_id = $1 AND g.id = $2
    UNION ALL
    SELECT f.id FROM gallery_folders f JOIN branch b ON f.parent_id = b.id WHERE f.user_id = $1
)
UPDATE gallery_uploads SET updated_at = clock_timestamp(),
    state = CASE WHEN confirm_before <= statement_timestamp() THEN 'expired' ELSE 'cancelled' END
WHERE gallery_uploads.user_id = $1 AND state = 'pending' AND pending_folder_id IN (SELECT id FROM branch);

-- name: RemoveGalleryUploads :exec
DELETE FROM gallery_uploads WHERE user_id = $1;

-- name: RemoveGalleryImages :exec
DELETE FROM gallery_images WHERE user_id = $1;

-- name: GalleryActivity :one
SELECT (SELECT count(*) FROM gallery_uploads g WHERE g.user_id = $1 AND state = 'pending') AS active,
    (SELECT count(*) FROM gallery_uploads g WHERE g.user_id = $1 AND issued_at >= now() - interval '63 seconds') AS recent;

-- name: PublishGalleryImage :execrows
INSERT INTO gallery_images(id,user_id,folder_id,original_filename,source_url,resources)
SELECT image_id,user_id,folder_id,original_filename,source_url,resources FROM gallery_uploads u
WHERE u.user_id = $1 AND u.id = $2 AND state = 'pending' AND confirm_before > clock_timestamp()
AND (folder_id IS NULL OR EXISTS (SELECT FROM gallery_folders f WHERE f.user_id = u.user_id AND f.id = u.folder_id));

-- name: ConfirmGalleryUpload :execrows
UPDATE gallery_uploads SET state = 'confirmed', updated_at = clock_timestamp()
WHERE user_id = $1 AND id = $2 AND state = 'pending' AND confirm_before > clock_timestamp();
