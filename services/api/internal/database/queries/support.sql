-- name: SupportView :one
WITH details AS MATERIALIZED (
 SELECT support_view(sqlc.narg(owner)::uuid,sqlc.narg(guest)::text,sqlc.arg(staff)::boolean,sqlc.arg(payload)::jsonb) AS item
)
SELECT (item || CASE WHEN sqlc.arg(staff)::boolean AND item->>'kind'='submission' THEN jsonb_build_object('can_reopen',
  EXISTS(SELECT FROM support_tickets t JOIN submissions s ON s.ticket=t.id
    WHERE t.id=item->>'id' AND t.owner IS NOT NULL AND t.status IN ('resolved','closed','cancelled') AND s.outcome<>'accepted'
    AND (SELECT count(*) FROM support_tickets a WHERE a.owner=t.owner AND a.kind='submission'
      AND a.status IN ('open','in_progress','waiting'))<5
    AND NOT EXISTS(SELECT FROM submissions b JOIN support_tickets o ON o.id=b.ticket
      WHERE o.owner=t.owner AND b.kind=s.kind AND b.outcome='pending' AND b.identifier=s.identifier)))
 ELSE '{}'::jsonb END)::jsonb AS result FROM details;
-- name: SupportSubmit :one
SELECT support_submit(sqlc.narg(owner)::uuid,sqlc.narg(guest)::text,sqlc.arg(person)::text,sqlc.arg(network)::text,sqlc.arg(entry)::text,sqlc.arg(payload)::jsonb)::jsonb AS result;
-- name: SupportOperate :one
SELECT support_operate(sqlc.arg(entry)::text,sqlc.arg(actor)::uuid,sqlc.arg(actor_name)::text,sqlc.arg(command)::text,sqlc.arg(payload)::jsonb)::bigint AS revision;
-- name: SupportStage :exec
SELECT support_stage(sqlc.arg(person)::text,sqlc.arg(network)::text,sqlc.narg(owner)::uuid,sqlc.arg(principal)::text,sqlc.arg(asset)::uuid,sqlc.arg(mime)::text,sqlc.arg(bytes)::int);
-- name: SupportReady :execrows
UPDATE support_files SET ready=true WHERE id=$1 AND NOT removing AND expires_at>now();
-- name: SupportAccess :one
SELECT f.mime FROM support_files f JOIN support_history h ON h.id=f.message JOIN support_tickets t ON t.id=h.ticket
 WHERE NOT f.removing AND NOT (t.status IN ('closed','cancelled') AND t.closed_at<=now()-interval '720 hours'
    AND coalesce(f.retry_at,now())<=now()) AND f.id=sqlc.arg(asset) AND t.id=sqlc.arg(entry) AND (sqlc.arg(staff)::boolean OR
 (NOT h.internal AND (t.owner=sqlc.narg(owner)::uuid OR t.guest=sqlc.narg(guest)::text)));
-- name: SupportSweep :exec
SELECT support_sweep(),share_publish_notices();
-- name: SupportRetireFiles :exec
SELECT support_retire_files();
-- name: SupportExpired :many
UPDATE support_files SET removing=true,retry_at=now()+interval '10 minutes'
WHERE id IN (SELECT id FROM support_files WHERE NOT removed AND
 ((NOT removing AND message IS NULL AND expires_at<=now()) OR (removing AND coalesce(retry_at,expires_at)<=now()))
 ORDER BY coalesce(retry_at,expires_at) LIMIT 16 FOR UPDATE SKIP LOCKED)
RETURNING id,retry_at;
-- name: SupportRemoved :execrows
UPDATE support_files SET removed=true WHERE id=$1 AND removing AND NOT removed AND retry_at=$2 AND retry_at>now();
-- name: SupportAlertConfig :one
SELECT (to_jsonb(c)-'singleton'-'next_send')::jsonb AS result FROM support_alert_config c;
-- name: SupportAlertCommand :one
SELECT support_alert_command(sqlc.arg(command)::text,sqlc.arg(revision)::bigint)::bigint AS revision;
-- name: SupportClaimAlert :one
SELECT support_claim_alert()::jsonb AS result;
-- name: SupportFinishAlert :exec
SELECT support_finish_alert(sqlc.arg(lease)::uuid,sqlc.arg(failure)::text);

-- name: ReportPreview :one
WITH allowed AS (
 SELECT t.id,i.content_id AS content,r.owner FROM support_tickets t JOIN share_reports r ON r.ticket=CASE
  WHEN t.kind='appeal' THEN (SELECT d.report FROM share_decisions d WHERE d.id=t.object_id::uuid) ELSE t.id END
 JOIN support_tickets src ON src.id=r.ticket
 JOIN gallery_shares s ON s.id=r.link AND s.owner=r.owner
 JOIN gallery_images i ON i.user_id=r.owner AND i.content_id=coalesce(sqlc.narg(content)::uuid,r.content)
 JOIN share_members(r.link) m ON m.pic=i.id
 WHERE t.id=sqlc.arg(entry) AND t.status IN ('open','waiting','in_progress')
  AND src.category NOT IN ('child_safety','intimate','danger')
  AND NOT EXISTS(SELECT FROM share_reports other JOIN support_tickets risk ON risk.id=other.ticket
   WHERE other.owner=r.owner AND (other.link=r.link OR other.digest=i.original_sha256 OR i.content_id=ANY(other.versions))
   AND risk.category IN ('child_safety','intimate','danger')
   AND risk.status IN ('open','waiting','in_progress'))
  AND (r.content=i.content_id OR i.content_id=ANY(r.versions))
  AND (NOT s.sync OR EXISTS(SELECT FROM share_scope(s) WHERE pic=i.id))
  AND report_context(t)->>'state'='active'
), audited AS (
 INSERT INTO report_access(ticket,actor,content) SELECT id,sqlc.arg(actor),content FROM allowed RETURNING content
)
SELECT ('gallery/'||a.owner::text||'/'||a.content::text||'/thumbnail.webp')::text AS object_key
 FROM allowed a JOIN audited b ON a.content=b.content;
