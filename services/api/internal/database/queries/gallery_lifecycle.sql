-- name: GalleryChange :one
SELECT gallery_change(sqlc.arg(owner)::uuid,sqlc.arg(environment)::text,sqlc.arg(payload)::jsonb)::jsonb AS result;

-- name: GalleryManifest :one
SELECT gallery_manifest(sqlc.arg(owner)::uuid,sqlc.arg(environment)::text,sqlc.arg(payload)::jsonb)::jsonb AS result;

-- name: ReviewRetention :exec
SELECT gallery_review(sqlc.arg(owner)::uuid,sqlc.arg(force_review)::boolean);

-- name: RetentionOwners :many
SELECT work.owner::uuid AS owner FROM (
    SELECT user_id AS owner,review_at AS due FROM storage_overages WHERE ended_at IS NULL AND review_at<=now()
    UNION ALL SELECT user_id,deleted_at+interval '720 hours' FROM gallery_images WHERE deleted_at<=now()-interval '720 hours'
    UNION ALL SELECT user_id,deleted_at+interval '720 hours' FROM gallery_folders WHERE deleted_at<=now()-interval '720 hours'
) work JOIN account_lifecycle a ON a.id=work.owner WHERE a.state='active' AND a.close_at IS NULL
GROUP BY work.owner ORDER BY min(work.due) LIMIT 50;

-- name: RetentionSummary :one
SELECT ((SELECT count(*) FROM gallery_images t WHERE t.user_id=$1 AND t.trash_id IS NOT NULL)
        +(SELECT count(*) FROM gallery_folders f WHERE f.user_id=$1 AND f.trash_id IS NOT NULL))::bigint AS trash_count,
    (SELECT coalesce(sum(t.original_bytes),0)::bigint FROM gallery_images t WHERE t.user_id=$1 AND t.trash_id IS NOT NULL) AS trash_bytes,
    EXISTS(SELECT FROM storage_overages e WHERE e.user_id=$1 AND e.ended_at IS NULL AND e.started_at<=statement_timestamp()-interval '4320 hours') AS pending_phase,
    count(*)::bigint AS plan_count,coalesce(sum(plan.bytes),0)::bigint AS plan_bytes,
    min(greatest(o.started_at+interval '5040 hours',i.pending_since+interval '720 hours'))::timestamptz AS earliest_review,
    (SELECT coalesce(max(r.day_number),-1)::int FROM storage_reminders r JOIN storage_overages active ON active.id=r.episode_id
      WHERE active.user_id=$1 AND active.ended_at IS NULL AND r.visible_at IS NOT NULL AND r.cancelled_at IS NULL) AS notice_day
FROM gallery_plan($1::uuid) plan JOIN gallery_images i ON i.id=plan.image
JOIN storage_overages o ON o.user_id=i.user_id AND o.ended_at IS NULL;

-- name: RetainedGalleryImage :one
SELECT i.* FROM gallery_images i JOIN gallery_uploads u ON u.content_id=i.content_id AND u.user_id=i.user_id
WHERE i.user_id=$1 AND i.id=$2 AND u.environment=$3 AND u.state='confirmed'
    AND ((sqlc.arg(scope)::text='trash' AND i.trash_id IS NOT NULL)
      OR (sqlc.arg(scope)::text='pending' AND i.pending_since IS NOT NULL));

-- name: GalleryManifestThumbnails :many
-- Only receive immutable IDs projected by the manifest under the same lock.
SELECT i.* FROM gallery_images i
WHERE i.user_id=sqlc.arg(owner) AND i.content_id=ANY(sqlc.arg(contents)::uuid[])
  AND (i.trash_id IS NOT NULL)=sqlc.arg(trash)::boolean
  AND EXISTS (SELECT FROM gallery_uploads u WHERE u.user_id=i.user_id AND u.image_id=i.id
    AND u.content_id=i.content_id AND u.environment=sqlc.arg(environment) AND u.state='confirmed');

-- name: GalleryChanged :exec
SELECT gallery_changed($1::uuid);

-- name: ExpireTrash :one
WITH change AS MATERIALIZED (
    SELECT gallery_change(sqlc.arg(owner)::uuid, sqlc.arg(environment)::text, '{"action":"expire"}'::jsonb) AS result
)
SELECT (coalesce((result->>'image_count')::int,0)>0 OR coalesce((result->>'folders')::int,0)>0)::boolean AS changed FROM change;
