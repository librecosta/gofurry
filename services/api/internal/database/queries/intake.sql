-- name: LockIntakeAdmission :exec
SELECT pg_advisory_xact_lock(7748032881221201::bigint);

-- name: TryIntakeDispatch :one
SELECT pg_try_advisory_xact_lock(7748032881221202::bigint)::boolean;

-- name: IntakeCandidate :one
SELECT * FROM game_intake_candidates WHERE platform_code=$1 AND external_key=$2;

-- name: PromoteIntakeOperator :one
UPDATE game_intake_candidates
SET discovered_via='operator',
 state=CASE WHEN state='resolving' THEN state ELSE 'discovered' END,
 next_at=CASE WHEN state='resolving' THEN next_at ELSE statement_timestamp() END,
 reason='',updated_at=statement_timestamp()
WHERE id=$1 AND discovered_via='discovery' AND state IN ('discovered','deferred','resolving')
RETURNING *;

-- name: InsertIntakeCandidate :one
INSERT INTO game_intake_candidates (id,platform_code,external_key,discovered_via)
SELECT $1,$2,$3,$4 WHERE (
 SELECT count(*) FROM game_intake_candidates WHERE state IN ('discovered','resolving','deferred')
)<10000
RETURNING *;

-- name: LockIntakeCandidate :one
SELECT * FROM game_intake_candidates WHERE platform_code=$1 AND external_key=$2 FOR UPDATE;

-- name: ClaimIntake :one
WITH due AS (
 SELECT i.id FROM game_intake_candidates i
 WHERE i.state IN ('discovered','deferred','resolving') AND i.next_at<=statement_timestamp()
   AND (NOT sqlc.arg(discovery_only)::boolean OR i.discovered_via = 'discovery')
   AND NOT EXISTS (SELECT 1 FROM game_intake_candidates busy WHERE busy.state='resolving' AND busy.lease_until>statement_timestamp())
 ORDER BY i.next_at,i.id LIMIT 1 FOR UPDATE OF i SKIP LOCKED
)
UPDATE game_intake_candidates i SET state='resolving',lease_id=sqlc.arg(lease_id),
 lease_until=statement_timestamp()+interval '45 seconds',next_at=statement_timestamp()+interval '45 seconds',
 updated_at=statement_timestamp()
FROM due WHERE i.id=due.id RETURNING i.*;

-- name: LockIntakeLease :one
SELECT * FROM game_intake_candidates WHERE id=$1 AND lease_id=$2 AND lease_until>statement_timestamp() FOR UPDATE;

-- name: ReleaseIntake :execrows
UPDATE game_intake_candidates SET state=sqlc.arg(state),reason=sqlc.arg(reason),
 lease_id=NULL,lease_until=NULL,
 next_at=CASE WHEN sqlc.arg(delay_seconds)::integer>0 THEN statement_timestamp()+make_interval(secs=>sqlc.arg(delay_seconds)::integer) END,
 failures=sqlc.arg(failures),updated_at=statement_timestamp(),decided_at=statement_timestamp()
WHERE id=sqlc.arg(id) AND lease_id=sqlc.arg(lease_id) AND lease_until>statement_timestamp();

-- name: SaveIntakeDecision :exec
UPDATE game_intake_candidates SET state='accepted',reason=sqlc.arg(reason),
 game_id=sqlc.arg(game_id),game_source_id=sqlc.arg(game_source_id),
 attempt_id=sqlc.arg(attempt_id),observation_id=sqlc.arg(observation_id),observation_hash=sqlc.arg(observation_hash),
 profile_scope_key=sqlc.arg(profile_scope_key),profile=sqlc.arg(profile),
 profile_at=sqlc.arg(profile_at),profile_observation_id=sqlc.arg(observation_id),work_title=sqlc.arg(work_title),
 lease_id=NULL,lease_until=NULL,next_at=NULL,failures=0,decided_at=statement_timestamp(),updated_at=statement_timestamp()
WHERE id=sqlc.arg(id);

-- name: NoteIntakeObservation :exec
UPDATE game_intake_candidates SET attempt_id=$2,observation_id=$3,observation_hash=$4,
 profile_scope_key=$5,profile=$6,profile_at=$7,work_title=$8
WHERE id=$1;

-- name: ExistingIntakeSource :one
SELECT s.* FROM game_sources s WHERE s.platform_code=$1 AND s.external_key=$2;

-- name: ExistingIntakeItchSources :many
SELECT s.* FROM game_sources s WHERE s.platform_code='itch_io' AND lower(btrim(s.external_key))=$1 LIMIT 2;

-- name: InsertIntakeSource :one
INSERT INTO game_sources (id,game_id,platform_code,external_key,source_url) VALUES ($1,$2,$3,$4,$5)
ON CONFLICT (platform_code,external_key) DO NOTHING RETURNING *;

-- name: IntakeTitleConflict :one
SELECT (
 EXISTS (SELECT 1 FROM game_intake_candidates WHERE state='accepted' AND work_title<>'' AND work_title=sqlc.arg(title))
 OR EXISTS (SELECT 1 FROM game_localizations WHERE lower(btrim(name))=sqlc.arg(title))
)::boolean;

-- name: WakeIntake :exec
UPDATE game_intake_candidates SET state='discovered',reason='',next_at=statement_timestamp(),failures=0,updated_at=statement_timestamp()
WHERE id=$1 AND state='deferred' AND next_at IS NULL;

-- name: DismissIntake :execrows
UPDATE game_intake_candidates SET state='rejected',reason='operator_dismissed',
 next_at=NULL,decided_at=statement_timestamp(),updated_at=statement_timestamp()
WHERE id=$1 AND state IN ('discovered','deferred');

-- name: IntakeStatus :many
SELECT i.state,i.reason,coalesce(g.status,'')::text AS game_status,count(*) AS total
FROM game_intake_candidates i LEFT JOIN games g ON g.id=i.game_id
GROUP BY i.state,i.reason,g.status ORDER BY i.state,i.reason,g.status;

-- name: IntakeGameStatus :one
SELECT g.public_id,g.revision,
 g.status::text AS game_status
FROM games g WHERE g.id=$1;

-- name: PruneIntakeAbandoned :execrows
DELETE FROM game_intake_candidates WHERE id IN (
 SELECT id FROM game_intake_candidates
 WHERE state='deferred' AND next_at IS NULL AND job_started_at IS NULL AND target_id IS NULL
   AND relation='{}' AND updated_at<statement_timestamp()-interval '30 days'
 ORDER BY updated_at LIMIT 128 FOR UPDATE SKIP LOCKED
);

-- name: PickIntakeSource :exec
UPDATE games SET intake_display_source=coalesce(intake_display_source,$2) WHERE id=$1;

-- name: HarvestIntakeDetails :one
SELECT id,content_hash,observed_at,condition_key,data
FROM harvest_v2_result_current
WHERE provider='steam' AND section='details' AND source_key=$1
ORDER BY observed_at DESC,position DESC,condition_key
LIMIT 1;
