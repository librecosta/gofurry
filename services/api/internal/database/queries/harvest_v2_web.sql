-- name: SiteWebV2Addresses :many
SELECT a.id,a.site_id,a.url,a.kind,coalesce(uuid_extract_timestamp(a.id),s.created_at)::timestamptz AS created_at
FROM site_addresses a JOIN sites s ON s.id=a.site_id
WHERE a.active AND s.status IN ('draft','published')
 AND ((split_part(split_part(a.url,'://',2),'/',1) = sqlc.arg(authority)::text
      OR (sqlc.arg(is_domain)::boolean AND split_part(split_part(split_part(a.url,'://',2),'/',1),':',1) = sqlc.arg(authority)::text)))
ORDER BY a.id;

-- name: GetSiteWebV2Current :one
SELECT observed_at,position,ruleset,facts FROM site_web_v2_current
WHERE address_id=$1 AND source_key=$2 AND section=$3 AND condition_key=$4;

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
(site_id,address_id,source_key,capability,scope_key,month,day_mask,first_confirmed_at,last_confirmed_at)
VALUES ($1,$2,$3,$4,$5,date_trunc('month',sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::date,
 1::bigint<<(extract(day FROM sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::integer-1),
 sqlc.arg(observed_at),sqlc.arg(observed_at))
ON CONFLICT (site_id,address_id,source_key,capability,scope_key,month) DO UPDATE SET
 day_mask=site_web_v2_coverage.day_mask|excluded.day_mask,
 first_confirmed_at=least(site_web_v2_coverage.first_confirmed_at,excluded.first_confirmed_at),
 last_confirmed_at=greatest(site_web_v2_coverage.last_confirmed_at,excluded.last_confirmed_at);

-- name: AddSiteWebV2Change :exec
INSERT INTO site_web_v2_changes
(id,site_id,address_id,address_from,purpose,source_key,capability,scope_key,scope,fact_key,event_kind,
 prior_value,value,ruleset,prior_ruleset,observation_id,position,content_hash,observed_at,received_at)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
ON CONFLICT (address_id,source_key,capability,scope_key,fact_key,position) DO NOTHING;

-- name: YearbookNativeCoverage :many
SELECT source_key,capability,scope_key,month,day_mask,first_confirmed_at,last_confirmed_at
FROM site_web_v2_coverage
WHERE site_id=sqlc.arg(site_id) AND month>=sqlc.arg(from_day)::date AND month<sqlc.arg(until_day)::date
ORDER BY month,address_id,capability,scope_key LIMIT 4097;

-- name: YearbookNativeFacts :many
SELECT e.* FROM site_web_v2_changes e
WHERE e.site_id=sqlc.arg(site_id) AND e.observed_at>=sqlc.arg(from_time) AND e.observed_at<sqlc.arg(until_time)
 AND e.received_at<=sqlc.arg(input_as_of)
ORDER BY e.observed_at,e.id LIMIT 4097;

-- name: YearbookNativePriorFacts :many
SELECT DISTINCT ON (e.address_id,e.capability,e.scope_key,e.fact_key,(e.event_kind='baseline')) e.*
FROM site_web_v2_changes e
WHERE e.site_id=sqlc.arg(site_id) AND e.observed_at<sqlc.arg(from_time) AND e.received_at<=sqlc.arg(input_as_of)
ORDER BY e.address_id,e.capability,e.scope_key,e.fact_key,(e.event_kind='baseline'),e.observed_at DESC,e.position DESC,e.id DESC
LIMIT 257;
