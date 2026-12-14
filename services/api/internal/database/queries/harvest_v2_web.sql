-- name: SiteWebV2Addresses :many
SELECT a.id FROM sites s JOIN site_addresses a ON a.site_id=s.id
WHERE substring(a.url from '^https?://[^/?#]+') = ANY(sqlc.arg(origins)::text[])
 AND EXISTS (SELECT 1 FROM site_address_periods p WHERE p.address_id=a.id
 AND p.effective_from<=sqlc.arg(observed_at)::timestamptz
 AND (p.effective_until IS NULL OR sqlc.arg(observed_at)::timestamptz<p.effective_until))
ORDER BY s.id,a.id FOR SHARE OF s;

-- name: SiteWebV2DomainAddresses :many
SELECT a.id FROM sites s JOIN site_addresses a ON a.site_id=s.id
WHERE trim(both '[]' from substring(a.url from '^https?://(\[[^]]+\]|[^:/?#]+)')) = sqlc.arg(hostname)::text
 AND EXISTS (SELECT 1 FROM site_address_periods p WHERE p.address_id=a.id
 AND p.effective_from<=sqlc.arg(observed_at)::timestamptz
 AND (p.effective_until IS NULL OR sqlc.arg(observed_at)::timestamptz<p.effective_until))
ORDER BY s.id,a.id FOR SHARE OF s;

-- name: SiteWebV2Periods :many
SELECT a.id,a.site_id,a.url,p.kind,p.effective_from,p.effective_until,(p.effective_until IS NULL)::boolean AS current
FROM site_addresses a JOIN site_address_periods p ON p.address_id=a.id
WHERE a.id=ANY(sqlc.arg(address_ids)::uuid[]) AND p.effective_from<=sqlc.arg(observed_at)::timestamptz
 AND (p.effective_until IS NULL OR sqlc.arg(observed_at)::timestamptz<p.effective_until)
ORDER BY a.id;

-- name: SiteWebV2PreviousFacts :many
SELECT DISTINCT ON (fact_key) fact_key,value,ruleset FROM site_web_v2_changes
WHERE address_id=$1 AND source_key=$2 AND capability=$3 AND scope_key=$4
 AND observed_at>=sqlc.arg(address_from)::timestamptz
 AND (observed_at,position)<(sqlc.arg(observed_at)::timestamptz,sqlc.arg(position)::bigint)
ORDER BY fact_key,observed_at DESC,position DESC;

-- name: SiteWebV2NextFacts :many
SELECT DISTINCT ON (fact_key) id,fact_key,value,ruleset FROM site_web_v2_changes
WHERE address_id=$1 AND source_key=$2 AND capability=$3 AND scope_key=$4
 AND observed_at>=sqlc.arg(address_from)::timestamptz
 AND (sqlc.narg(address_until)::timestamptz IS NULL OR observed_at<sqlc.narg(address_until))
 AND (observed_at,position)>(sqlc.arg(observed_at)::timestamptz,sqlc.arg(position)::bigint)
ORDER BY fact_key,observed_at,position;

-- name: RelateSiteWebV2Change :exec
UPDATE site_web_v2_changes SET prior_value=$2,prior_ruleset=$3,event_kind=$4 WHERE id=$1;

-- name: RemoveRedundantSiteWebV2Change :exec
DELETE FROM site_web_v2_changes WHERE id=$1;

-- name: PutSiteWebV2Current :exec
INSERT INTO site_web_v2_current
(site_id,address_id,source_key,section,condition_key,position,observation_id,observed_at,ruleset,facts)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
ON CONFLICT (address_id,source_key,section,condition_key) DO UPDATE SET
 position=excluded.position,observation_id=excluded.observation_id,observed_at=excluded.observed_at,
 ruleset=excluded.ruleset,facts=excluded.facts
WHERE (site_web_v2_current.observed_at,site_web_v2_current.position)<(excluded.observed_at,excluded.position);

-- name: PutSiteWebV2Coverage :exec
INSERT INTO site_web_v2_coverage
(site_id,address_id,source_key,capability,scope_key,month,day_mask,first_confirmed_at,last_confirmed_at,last_result,address_from)
VALUES ($1,$2,$3,$4,$5,date_trunc('month',sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::date,
 1::bigint<<(extract(day FROM sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::integer-1),
 sqlc.arg(observed_at),sqlc.arg(observed_at),sqlc.arg(last_result)::jsonb,sqlc.arg(address_from))
ON CONFLICT (site_id,address_id,source_key,capability,scope_key,month,address_from) DO UPDATE SET
 day_mask=site_web_v2_coverage.day_mask|excluded.day_mask,
 first_confirmed_at=least(site_web_v2_coverage.first_confirmed_at,excluded.first_confirmed_at),
 last_confirmed_at=greatest(site_web_v2_coverage.last_confirmed_at,excluded.last_confirmed_at),
 last_result=CASE WHEN excluded.last_result IS NOT NULL AND (site_web_v2_coverage.last_result IS NULL OR
  ((site_web_v2_coverage.last_result->>'observed_at')::timestamptz,(site_web_v2_coverage.last_result->>'position')::bigint)
  < (excluded.last_confirmed_at,(excluded.last_result->>'position')::bigint))
  THEN excluded.last_result ELSE site_web_v2_coverage.last_result END;

-- name: AddSiteWebV2Change :execrows
INSERT INTO site_web_v2_changes
(id,site_id,address_id,address_from,purpose,source_key,capability,scope_key,scope,fact_key,event_kind,
 prior_value,value,ruleset,prior_ruleset,observation_id,position,content_hash,observed_at,received_at)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
ON CONFLICT (address_id,source_key,capability,scope_key,fact_key,position) DO NOTHING;

-- name: ManagementSiteHTML :one
SELECT r.source_key,r.data,r.observed_at
FROM sites s
JOIN site_addresses a ON a.site_id=s.id AND a.active AND a.kind='primary'
JOIN site_address_periods p ON p.address_id=a.id AND p.kind='primary' AND p.effective_until IS NULL
JOIN site_web_v2_current w ON w.address_id=a.id AND w.site_id=s.id AND w.section='html'
JOIN harvest_v2_result_current r ON r.id=w.observation_id AND r.provider='web' AND NOT r.partial
WHERE s.public_id=$1 AND w.observed_at>=p.effective_from
ORDER BY w.observed_at DESC,w.position DESC LIMIT 1;
