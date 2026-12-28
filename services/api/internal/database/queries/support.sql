-- name: SupportView :one
SELECT support_view(sqlc.narg(owner)::uuid,sqlc.narg(guest)::text,sqlc.arg(staff)::boolean,sqlc.arg(payload)::jsonb)::jsonb AS result;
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
 WHERE NOT f.removing AND f.id=sqlc.arg(asset) AND t.id=sqlc.arg(entry) AND (sqlc.arg(staff)::boolean OR
 (NOT h.internal AND (t.owner=sqlc.narg(owner)::uuid OR t.guest=sqlc.narg(guest)::text)));
-- name: SupportSweep :exec
SELECT support_sweep();
-- name: SupportRetireFiles :exec
SELECT support_retire_files();
-- name: SupportExpired :many
UPDATE support_files SET removing=true,retry_at=now()+interval '10 minutes'
WHERE id IN (SELECT id FROM support_files WHERE NOT removed AND
 ((NOT removing AND message IS NULL AND expires_at<=now()) OR (removing AND coalesce(retry_at,expires_at)<=now()))
 ORDER BY coalesce(retry_at,expires_at) LIMIT 16 FOR UPDATE SKIP LOCKED)
RETURNING id;
-- name: SupportRemoved :exec
UPDATE support_files SET removed=true WHERE id=$1 AND removing;
-- name: SupportAlertConfig :one
SELECT (to_jsonb(c)-'singleton'-'next_send')::jsonb AS result FROM support_alert_config c;
-- name: SupportAlertCommand :one
SELECT support_alert_command(sqlc.arg(command)::text,sqlc.arg(revision)::bigint)::bigint AS revision;
-- name: SupportClaimAlert :one
SELECT support_claim_alert()::jsonb AS result;
-- name: SupportFinishAlert :exec
SELECT support_finish_alert(sqlc.arg(lease)::uuid,sqlc.arg(failure)::text);
