-- name: EnqueueHarvestFirstCollection :exec
INSERT INTO harvest_first_collection (provider, public_id) VALUES ($1, $2)
ON CONFLICT (provider,public_id) DO UPDATE SET available_at=excluded.available_at,
 failed_reason=NULL,attempts=0;

-- name: RemoveInactiveHarvestFirstCollections :exec
DELETE FROM harvest_first_collection q WHERE
 (q.provider='steam' AND NOT EXISTS (
   SELECT 1 FROM game_sources s JOIN games g ON g.id=s.game_id
   WHERE g.public_id=q.public_id AND g.status IN ('draft','published') AND s.platform_code='steam' AND s.active))
 OR (q.provider='web' AND NOT EXISTS (
   SELECT 1 FROM site_addresses a JOIN site_collection_members s ON s.id=a.site_id
   JOIN site_address_periods p ON p.address_id=a.id AND p.effective_until IS NULL
   WHERE s.public_id=q.public_id AND a.active));

-- name: ClaimHarvestFirstCollections :many
WITH next AS (
    SELECT provider, public_id FROM harvest_first_collection
    WHERE available_at <= clock_timestamp() AND failed_reason IS NULL
    ORDER BY available_at, provider, public_id LIMIT sqlc.arg(take)::integer FOR UPDATE SKIP LOCKED
)
UPDATE harvest_first_collection q
SET available_at = clock_timestamp() + interval '1 minute', attempts = q.attempts + 1
FROM next
WHERE q.provider = next.provider AND q.public_id = next.public_id
RETURNING q.*;

-- name: CompleteHarvestFirstCollections :exec
DELETE FROM harvest_first_collection q USING (
 SELECT unnest(sqlc.arg(ids)::text[]) AS public_id,unnest(sqlc.arg(fences)::timestamptz[]) AS available_at
) done WHERE q.provider=sqlc.arg(provider) AND q.public_id=done.public_id AND q.available_at=done.available_at;

-- name: DeferHarvestFirstCollection :exec
UPDATE harvest_first_collection
SET available_at = clock_timestamp() + make_interval(secs => sqlc.arg(retry_seconds)::double precision)
WHERE provider = $1 AND public_id = $2 AND available_at = $3;

-- name: FailHarvestFirstCollection :exec
UPDATE harvest_first_collection SET failed_reason=sqlc.arg(reason)
WHERE provider = $1 AND public_id = $2 AND available_at = $3;

-- name: ReadHarvestFirstCollection :one
SELECT failed_reason FROM harvest_first_collection WHERE provider=$1 AND public_id=$2;

-- name: HarvestFirstSteamSources :many
SELECT DISTINCT s.external_key FROM game_sources s JOIN games g ON g.id = s.game_id
WHERE g.public_id = $1 AND g.status IN ('draft','published') AND s.platform_code = 'steam' AND s.active
ORDER BY s.external_key;

-- name: HarvestFirstSources :many
SELECT g.public_id, s.external_key AS key,
 (extract(epoch FROM coalesce(b.effective_from,uuid_extract_timestamp(s.id)))*1000000)::bigint AS version
FROM game_sources s JOIN games g ON g.id=s.game_id
LEFT JOIN collection_sources src ON src.namespace='harvest-v2' AND src.provider='steam'
 AND src.resource_type='app' AND src.external_key=s.external_key
LEFT JOIN collection_bindings b ON b.source_id=src.id AND b.game_source_id=s.id AND b.effective_until IS NULL
WHERE sqlc.arg(provider)::text='steam' AND g.public_id=ANY(sqlc.arg(ids)::text[])
 AND g.status IN ('draft','published') AND s.platform_code='steam' AND s.active
UNION ALL
SELECT s.public_id, a.url, (extract(epoch FROM p.effective_from)*1000000)::bigint
FROM site_addresses a JOIN site_collection_members s ON s.id=a.site_id
JOIN site_address_periods p ON p.address_id=a.id AND p.effective_until IS NULL
WHERE sqlc.arg(provider)::text='web' AND s.public_id=ANY(sqlc.arg(ids)::text[]) AND a.active
ORDER BY 1,2;
