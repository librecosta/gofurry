-- name: HarvestSteamInventory :many
SELECT s.external_key
FROM game_sources s JOIN games g ON g.id=s.game_id
WHERE s.platform_code='steam' AND s.active AND g.status IN ('draft','published')
UNION
SELECT i.external_key
FROM game_intake_candidates i
WHERE i.platform_code='steam' AND i.discovered_via='discovery' AND i.state IN ('discovered','resolving','deferred')
  AND NOT EXISTS (SELECT 1 FROM game_sources s WHERE s.platform_code='steam' AND s.external_key=i.external_key)
ORDER BY external_key;

-- name: HarvestWebInventory :many
SELECT DISTINCT a.url
FROM site_addresses a JOIN sites s ON s.id=a.site_id
WHERE a.active AND s.status IN ('draft','published')
ORDER BY a.url;

-- name: HarvestSourceStatus :many
SELECT r.source_key, r.section, max(r.observed_at)::timestamptz AS observed_at
FROM harvest_v2_result_current r
WHERE r.provider=sqlc.arg(provider) AND r.source_key=ANY(sqlc.arg(source_keys)::text[])
GROUP BY r.source_key,r.section ORDER BY r.section;
