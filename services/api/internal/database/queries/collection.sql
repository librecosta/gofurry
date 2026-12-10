-- name: CloseRemovedGameBindings :exec
UPDATE collection_bindings b SET effective_until=transaction_timestamp()
WHERE b.game_id=$1 AND b.effective_until IS NULL
AND NOT EXISTS (SELECT 1 FROM game_sources g WHERE g.id=b.game_source_id AND g.game_id=b.game_id AND g.platform_code='steam' AND g.active);

-- name: PutGameEvidenceNews :exec
INSERT INTO game_evidence_news (source_id,scope_key,gid,published_at,observed_at,observation_id,value)
VALUES ($1,$2,$3,$4,$5,$6,$7)
ON CONFLICT (source_id,scope_key,gid) DO UPDATE SET
 published_at=excluded.published_at,observed_at=excluded.observed_at,observation_id=excluded.observation_id,value=excluded.value
WHERE game_evidence_news.observed_at<excluded.observed_at;

-- name: BoundGameEvidenceNews :exec
DELETE FROM game_evidence_news n WHERE n.source_id=$1 AND n.scope_key=$2 AND n.gid IN (
 SELECT older.gid FROM game_evidence_news older WHERE older.source_id=$1 AND older.scope_key=$2
 ORDER BY older.published_at DESC,older.gid DESC OFFSET 200
);

-- name: TryCollectionLock :one
SELECT pg_try_advisory_lock(hashtextextended('gofurry/harvest/'||sqlc.arg(namespace)::text,0));

-- name: ReleaseCollectionLock :one
SELECT pg_advisory_unlock(hashtextextended('gofurry/harvest/'||sqlc.arg(namespace)::text,0));
