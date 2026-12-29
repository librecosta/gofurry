-- name: DueStorageMail :many
SELECT o.user_id,r.message_id FROM storage_reminders r
JOIN storage_overages o ON o.id=r.episode_id
WHERE r.visible_at IS NOT NULL AND r.mail_state IN ('pending','retry','submitting','reconciling')
  AND coalesce(r.retry_at,r.due_at)<=statement_timestamp()
ORDER BY coalesce(r.retry_at,r.due_at),r.message_id LIMIT 32;

-- name: InspectStorageMail :one
SELECT r.*,s.used_bytes,p.limit_bytes,
    (o.ended_at IS NULL AND s.used_bytes>p.limit_bytes
      AND r.due_at>statement_timestamp()-interval '24 hours'
      AND NOT EXISTS (SELECT FROM storage_reminders n WHERE n.episode_id=o.id
          AND n.day_number>r.day_number AND n.due_at<=statement_timestamp()))::boolean AS current_notice,
    (CASE WHEN r.day_number<180 THEN o.started_at+interval '4320 hours'
      ELSE (SELECT min(greatest(o.started_at+interval '5040 hours',i.pending_since+interval '720 hours'))
            FROM gallery_images i WHERE i.user_id=o.user_id AND i.pending_since IS NOT NULL)
     END)::timestamptz AS review
FROM storage_reminders r JOIN storage_overages o ON o.id=r.episode_id
JOIN user_storage s ON s.user_id=o.user_id JOIN users u ON u.id=o.user_id
JOIN storage_policy p ON p.tier=u.membership_tier
WHERE o.user_id=$1 AND r.message_id=$2 AND r.visible_at IS NOT NULL
  AND r.mail_state IN ('pending','retry','submitting','reconciling')
  AND coalesce(r.retry_at,r.due_at)<=statement_timestamp() FOR UPDATE OF r;

-- name: ClaimStorageMail :exec
UPDATE storage_reminders SET attempts=attempts+1,mail_state='submitting',
    retry_at=statement_timestamp()+interval '2 minutes',
    mail_used=$2,mail_limit=$3,mail_review_at=$4
WHERE message_id=$1;

-- name: StopStorageMail :exec
UPDATE storage_reminders SET retry_at=NULL,blocked_reason=$2,mail_state=$3 WHERE message_id=$1;

-- name: FinishStorageMail :exec
UPDATE storage_reminders SET
    mail_state=CASE WHEN cancelled_at IS NOT NULL AND sqlc.arg(result)::text IN ('retry','reconciling')
                   THEN CASE WHEN sqlc.arg(result)='retry' THEN 'cancelled' ELSE 'unknown' END
                   ELSE sqlc.arg(result) END,
    email_accepted_at=CASE WHEN sqlc.arg(result)='accepted' THEN statement_timestamp() END,
    blocked_reason=sqlc.narg(reason),
    mail_attempt=sqlc.arg(next_attempt),
    retry_at=CASE WHEN cancelled_at IS NULL AND sqlc.arg(delay_seconds)::int>0
                  THEN statement_timestamp()+sqlc.arg(delay_seconds)*interval '1 second' END
WHERE message_id=sqlc.arg(message_id) AND attempts=sqlc.arg(attempts)
  AND (mail_state='submitting' OR (mail_state='unknown' AND cancelled_at IS NOT NULL));
