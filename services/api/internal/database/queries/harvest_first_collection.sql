-- name: EnqueueHarvestFirstCollection :exec
INSERT INTO harvest_first_collection (provider, public_id) VALUES ($1, $2)
ON CONFLICT DO NOTHING;

-- name: CancelSiteFirstCollection :exec
DELETE FROM harvest_first_collection WHERE provider='web' AND public_id=$1;

-- name: PruneHarvestFirstCollections :exec
DELETE FROM harvest_first_collection WHERE expires_at <= clock_timestamp();

-- name: ClaimHarvestFirstCollection :one
WITH next AS (
    SELECT provider, public_id FROM harvest_first_collection
    WHERE available_at <= clock_timestamp() AND expires_at > clock_timestamp()
    ORDER BY available_at, provider, public_id LIMIT 1 FOR UPDATE SKIP LOCKED
)
UPDATE harvest_first_collection q
SET available_at = clock_timestamp() + interval '1 minute', attempts = q.attempts + 1
FROM next
WHERE q.provider = next.provider AND q.public_id = next.public_id
RETURNING q.*;

-- name: CompleteHarvestFirstCollection :exec
DELETE FROM harvest_first_collection WHERE provider = $1 AND public_id = $2 AND attempts = $3;

-- name: DeferHarvestFirstCollection :exec
UPDATE harvest_first_collection
SET available_at = clock_timestamp() + make_interval(secs => sqlc.arg(retry_seconds)::double precision)
WHERE provider = $1 AND public_id = $2 AND attempts = $3;

-- name: HarvestFirstSteamSources :many
SELECT DISTINCT s.external_key FROM game_sources s JOIN games g ON g.id = s.game_id
WHERE g.public_id = $1 AND g.status IN ('draft','published') AND s.platform_code = 'steam' AND s.active
ORDER BY s.external_key;

-- name: HarvestFirstWebSources :many
SELECT DISTINCT a.url FROM site_addresses a JOIN site_collection_members s ON s.id = a.site_id
WHERE s.public_id = $1 AND a.active
ORDER BY a.url;
