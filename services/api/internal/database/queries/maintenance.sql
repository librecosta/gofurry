-- name: GalleryStatus :many
-- Inspect queue data only. The bounded sample always starts at the oldest
-- deadline; pending grants and live versions are never classified as work.
SELECT s.environment, s.catching_up, s.finished_at, s.running_until AS slot_until, s.duration_ms,
       s.claimed,s.first_pass,s.completed,s.failures,
       stats.*
FROM gallery_sweeps s CROSS JOIN LATERAL (
 SELECT count(*) AS total, count(*) FILTER(WHERE due) AS executable,
    count(*) FILTER(WHERE NOT swept) AS first_pending,
    count(*) FILTER(WHERE swept) AS second_pending,
    count(*) FILTER(WHERE NOT leased AND attempts=0 AND next_attempt>now()) AS scheduled,
    count(*) FILTER(WHERE NOT leased AND attempts>0 AND next_attempt>now()) AS backoff,
    count(*) FILTER(WHERE leased AND next_attempt>now()) AS in_flight,
    count(*) FILTER(WHERE leased AND next_attempt<=now()) AS expired_leases,
    count(*) FILTER(WHERE NOT due AND next_attempt<=now()) AS protected,
    count(*) FILTER(WHERE attempts>=7) AS repeated,
    coalesce(max(attempts),0)::integer AS max_attempts,
    coalesce(extract(epoch FROM now()-min(next_attempt) FILTER(WHERE due)),0)::bigint AS oldest_seconds
 FROM (
   SELECT w.swept,w.next_attempt,w.attempts,w.leased,
     w.next_attempt<=now() AND NOT EXISTS(SELECT FROM gallery_images i WHERE i.content_id=w.content_id)
     AND NOT EXISTS(SELECT FROM gallery_uploads u WHERE u.content_id=w.content_id AND u.state IN ('pending','confirmed')) AS due
   FROM gallery_cleanup w WHERE w.environment=s.environment ORDER BY w.next_attempt LIMIT 100001
 ) queue
) stats
WHERE s.environment=sqlc.arg(env)::text OR sqlc.arg(env)=''
ORDER BY s.environment;

-- name: MaintenanceStatus :one
-- 501 denotes at least 501 items. No reads of private bodies or paths.
SELECT converted,anomalies,finished,
 (SELECT count(*) FROM (SELECT 1 FROM gallery_uploads WHERE (state='pending') IS TRUE AND confirm_before<=now() LIMIT 501) u) AS expired_uploads,
 (SELECT count(*) FROM (SELECT 1 FROM gallery_uploads WHERE (state='pending') IS TRUE AND confirm_before<=now()-interval '1 hour' LIMIT 501) u) AS overdue_reservations,
 (SELECT count(*) FROM (SELECT 1 FROM gallery_images WHERE trash_id IS NOT NULL AND deleted_at<=now()-interval '720 hours' LIMIT 501) i) AS trash_due,
 (SELECT count(*) FROM (SELECT 1 FROM account_lifecycle WHERE close_at<=now() LIMIT 501) a) AS closures_due,
 (SELECT count(*) FROM (SELECT 1 FROM account_lifecycle WHERE retired_at IS NOT NULL AND EXISTS(SELECT FROM users WHERE users.id=account_lifecycle.id) LIMIT 501) a) AS retiring_profiles,
 (SELECT count(*) FROM (
    SELECT 1 FROM support_tickets t JOIN support_history h ON h.ticket=t.id JOIN support_files f ON f.message=h.id
    WHERE t.status IN ('closed','cancelled') AND t.closed_at<=now()-interval '720 hours' AND NOT f.removing
    AND coalesce(f.retry_at,now())<=now() LIMIT 501
 ) f) AS terminal_files_due,
 (SELECT count(*) FROM (SELECT 1 FROM support_files WHERE message IS NULL AND NOT removing AND expires_at<=now() LIMIT 501) f) AS abandoned_files,
 (SELECT count(*) FROM (SELECT 1 FROM support_files WHERE removing AND NOT removed AND retry_at<=now() LIMIT 501) f) AS file_retries_due,
 (SELECT count(*) FROM (SELECT 1 FROM support_files WHERE removing AND NOT removed AND retry_at>now() LIMIT 501) f) AS files_leased_or_waiting,
 (SELECT count(*) FROM (SELECT 1 FROM share_decisions WHERE ended_at IS NULL AND expiry_notified_at IS NULL AND until_at<=now() LIMIT 501) d) AS restriction_notices_due,
 (SELECT count(*) FROM (SELECT 1 FROM gallery_shares WHERE history_due<=now() LIMIT 501) s) AS history_due,
 (SELECT count(*) FROM (SELECT 1 FROM share_items WHERE NOT present AND NOT blocked AND (left_at IS NULL OR left_at<=now()-interval '720 hours') LIMIT 501) m) AS departures_due,
 (SELECT count(*) FROM (SELECT 1 FROM support_alerts WHERE completed_at IS NULL AND due_at<=now() LIMIT 501) a) AS alerts_due,
 (SELECT count(*) FROM (SELECT 1 FROM storage_reminders WHERE visible_at IS NOT NULL AND mail_state IN ('pending','retry','submitting','reconciling') AND coalesce(retry_at,due_at)<=now() LIMIT 501) r) AS mail_due
FROM gallery_proof_progress;
