-- name: InitHarvestV2ResultSync :exec
INSERT INTO harvest_v2_result_sync (provider) VALUES ($1) ON CONFLICT DO NOTHING;

-- name: GetHarvestV2ResultSync :one
SELECT * FROM harvest_v2_result_sync WHERE provider=$1;

-- name: LatestHarvestV2ResultGap :one
SELECT reason,previous_position,retained_through,recorded_at FROM harvest_v2_result_gaps
WHERE provider=$1 ORDER BY recorded_at DESC LIMIT 1;

-- name: StageHarvestV2SnapshotPage :exec
UPDATE harvest_v2_result_sync SET snapshot_page=sqlc.arg(next_page), snapshot_cursor=sqlc.arg(base_cursor),
 snapshot_rows=snapshot_rows+sqlc.arg(page_rows)::bigint,
 snapshot_started_at=coalesce(snapshot_started_at,transaction_timestamp()),
 snapshot_position=sqlc.arg(base_position), snapshot_members=sqlc.arg(member_version), updated_at=statement_timestamp()
WHERE provider=sqlc.arg(provider);

-- name: SaveHarvestV2ResultCursor :exec
UPDATE harvest_v2_result_sync SET cursor=$2, position=$3, member_version=$4, updated_at=statement_timestamp(),
 last_success_at=statement_timestamp(),resume_cursor='',history_target=$5,
 snapshot_rows=0,snapshot_started_at=NULL,
 snapshot_page='', snapshot_cursor='', snapshot_position=0, snapshot_members=0
WHERE provider=$1;

-- name: ConfirmHarvestV2Sync :exec
UPDATE harvest_v2_result_sync SET last_success_at=statement_timestamp() WHERE provider=$1;

-- name: RestartHarvestV2Snapshot :exec
UPDATE harvest_v2_result_sync SET cursor='',resume_cursor=sqlc.arg(resume_cursor),
 member_version=CASE WHEN sqlc.arg(resume_cursor)::text='' THEN 0 ELSE member_version END,
 position=sqlc.arg(covered_position),snapshot_page='',snapshot_cursor='',snapshot_position=0,snapshot_members=0,
 last_reset=sqlc.arg(reason),last_reset_at=transaction_timestamp(),snapshot_started_at=NULL,snapshot_rows=0,
 updated_at=statement_timestamp() WHERE provider=sqlc.arg(provider);

-- name: AddHarvestV2ResultGap :exec
INSERT INTO harvest_v2_result_gaps (provider,cursor,previous_position,retained_through,reason)
VALUES ($1,$2,$3,$4,$5)
ON CONFLICT (provider,cursor,reason) DO UPDATE
SET retained_through=excluded.retained_through,recorded_at=statement_timestamp()
WHERE excluded.retained_through>harvest_v2_result_gaps.retained_through;

-- name: ClearHarvestV2StagedResults :exec
DELETE FROM harvest_v2_result_stage WHERE provider=$1;

-- name: StageHarvestV2Result :exec
INSERT INTO harvest_v2_result_stage(id,provider,source_key,section,condition_key,content_hash,position,observed_at,received_at,egress_region,data,partial)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
ON CONFLICT (provider,source_key,section,condition_key) DO UPDATE SET
 content_hash=excluded.content_hash,position=excluded.position,observed_at=excluded.observed_at,
 received_at=excluded.received_at,egress_region=excluded.egress_region,data=excluded.data,partial=excluded.partial
WHERE (NOT excluded.partial OR harvest_v2_result_stage.partial) AND
 (excluded.observed_at,excluded.position)>(harvest_v2_result_stage.observed_at,harvest_v2_result_stage.position);

-- name: PublishHarvestV2Snapshot :exec
INSERT INTO harvest_v2_result_current(id,provider,source_key,section,condition_key,content_hash,position,observed_at,received_at,egress_region,data,partial)
SELECT s.id,s.provider,s.source_key,s.section,s.condition_key,s.content_hash,s.position,s.observed_at,s.received_at,s.egress_region,s.data,s.partial
FROM harvest_v2_result_stage s WHERE s.provider=sqlc.arg(provider)
ON CONFLICT (provider,source_key,section,condition_key) DO UPDATE SET
 id=excluded.id,content_hash=excluded.content_hash,position=excluded.position,observed_at=excluded.observed_at,
 received_at=excluded.received_at,egress_region=excluded.egress_region,data=excluded.data,partial=excluded.partial
WHERE (NOT excluded.partial OR harvest_v2_result_current.partial) AND
 (excluded.provider='web' AND NOT excluded.partial AND harvest_v2_result_current.partial OR
  (excluded.observed_at,excluded.received_at,excluded.position)>
  (harvest_v2_result_current.observed_at,harvest_v2_result_current.received_at,harvest_v2_result_current.position));

-- name: RemoveHarvestV2UnlistedResults :exec
DELETE FROM harvest_v2_result_current c WHERE c.provider=$1 AND NOT EXISTS (
 SELECT 1 FROM harvest_v2_result_stage s WHERE (s.provider,s.source_key,s.section,s.condition_key)=(c.provider,c.source_key,c.section,c.condition_key));

-- name: PageHarvestV2StagedResults :many
SELECT c.*, (c.id=s.id) AS changed FROM harvest_v2_result_current c JOIN harvest_v2_result_stage s USING (provider,source_key,section,condition_key)
WHERE c.provider=$1 AND (c.source_key,c.section,c.condition_key)>(sqlc.arg(after_source),sqlc.arg(after_section),sqlc.arg(after_condition))
-- Bound both sides. A merge join otherwise walks the staged prefix again on every page.
 AND (s.source_key,s.section,s.condition_key)>(sqlc.arg(after_source),sqlc.arg(after_section),sqlc.arg(after_condition))
ORDER BY c.source_key,c.section,c.condition_key LIMIT 32;

-- name: GetCurrentHarvestV2Result :one
SELECT * FROM harvest_v2_result_current WHERE provider=$1 AND source_key=$2 AND section=$3 AND condition_key=$4;

-- name: PutHarvestV2Current :execrows
INSERT INTO harvest_v2_result_current(id,provider,source_key,section,condition_key,content_hash,position,observed_at,received_at,egress_region,data,partial)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
ON CONFLICT (provider,source_key,section,condition_key) DO UPDATE SET
 id=excluded.id,content_hash=excluded.content_hash,position=excluded.position,observed_at=excluded.observed_at,
 received_at=excluded.received_at,egress_region=excluded.egress_region,data=excluded.data,partial=excluded.partial
WHERE (NOT excluded.partial OR harvest_v2_result_current.partial) AND
 (excluded.provider='web' AND NOT excluded.partial AND harvest_v2_result_current.partial OR
  (excluded.observed_at,excluded.received_at,excluded.position)>
  (harvest_v2_result_current.observed_at,harvest_v2_result_current.received_at,harvest_v2_result_current.position));

-- name: GetHarvestV2ResultBody :one
SELECT data FROM harvest_v2_result_current
WHERE provider=$1 AND source_key=$2 AND section=$3 AND condition_key=$4 AND content_hash=$5 AND NOT partial;

-- name: AddHarvestV2ResultHistory :execrows
INSERT INTO harvest_v2_result_history(id,provider,position,source_key,section,condition_key,content_hash,operation,observed_at,received_at,egress_region,data)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING;

-- name: PruneHarvestV2WebHistory :execrows
DELETE FROM harvest_v2_result_history WHERE id IN (
 SELECT id FROM harvest_v2_result_history WHERE provider='web' AND received_at<sqlc.arg(cutoff)::timestamptz
 ORDER BY received_at,id LIMIT 2000 FOR UPDATE SKIP LOCKED
);
