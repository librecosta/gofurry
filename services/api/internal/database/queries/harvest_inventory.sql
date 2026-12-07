-- name: HarvestSteamInventory :many
SELECT DISTINCT s.external_key
FROM game_sources s JOIN games g ON g.id=s.game_id
WHERE s.platform_code='steam' AND s.active AND g.status IN ('draft','published')
ORDER BY s.external_key;

-- name: HarvestWebInventory :many
SELECT DISTINCT a.url
FROM site_addresses a JOIN site_collection_members s ON s.id=a.site_id
JOIN site_address_periods p ON p.address_id=a.id AND p.effective_until IS NULL
WHERE a.active
ORDER BY a.url;

-- name: SiteCollectible :one
SELECT EXISTS(SELECT 1 FROM site_collection_members s JOIN site_addresses a ON a.site_id=s.id AND a.active
 JOIN site_address_periods p ON p.address_id=a.id AND p.effective_until IS NULL WHERE s.public_id=$1)::boolean;

-- name: HarvestSourceStatus :many
SELECT r.source_key, r.section, max(r.observed_at)::timestamptz AS observed_at
FROM harvest_v2_result_current r
WHERE r.provider=sqlc.arg(provider) AND r.source_key=ANY(sqlc.arg(source_keys)::text[])
GROUP BY r.source_key,r.section ORDER BY r.section;
