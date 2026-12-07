-- name: SiteWebV2Addresses :many
SELECT a.id,a.site_id,a.url,p.kind,p.effective_from AS created_at
FROM site_addresses a JOIN site_collection_members s ON s.id=a.site_id
JOIN LATERAL (
 SELECT p.kind,p.effective_from FROM site_address_periods p WHERE p.address_id=a.id
 AND ((p.effective_from<=sqlc.arg(observed_at)::timestamptz
    AND (p.effective_until IS NULL OR sqlc.arg(observed_at)::timestamptz<p.effective_until))
   OR (a.active AND p.effective_until IS NULL))
 ORDER BY (p.effective_from<=sqlc.arg(observed_at)::timestamptz) DESC,p.effective_from DESC LIMIT 1
) p ON true
WHERE (s.collection_resumed_at IS NULL OR sqlc.arg(observed_at)::timestamptz>=s.collection_resumed_at)
 AND ((substring(a.url from '^[^:]+://([^/?#]+)') = sqlc.arg(authority)::text
      OR (sqlc.arg(is_domain)::boolean AND split_part(substring(a.url from '^[^:]+://([^/?#]+)'),':',1) = sqlc.arg(authority)::text)))
ORDER BY a.id FOR SHARE OF s;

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
(site_id,address_id,source_key,capability,scope_key,month,day_mask,first_confirmed_at,last_confirmed_at,last_result)
VALUES ($1,$2,$3,$4,$5,date_trunc('month',sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::date,
 1::bigint<<(extract(day FROM sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::integer-1),
 sqlc.arg(observed_at),sqlc.arg(observed_at),sqlc.arg(last_result)::jsonb)
ON CONFLICT (site_id,address_id,source_key,capability,scope_key,month) DO UPDATE SET
 day_mask=site_web_v2_coverage.day_mask|excluded.day_mask,
 first_confirmed_at=least(site_web_v2_coverage.first_confirmed_at,excluded.first_confirmed_at),
 last_confirmed_at=greatest(site_web_v2_coverage.last_confirmed_at,excluded.last_confirmed_at),
 last_result=CASE WHEN excluded.last_result IS NOT NULL AND (site_web_v2_coverage.last_result IS NULL OR
  ((site_web_v2_coverage.last_result->>'observed_at')::timestamptz,(site_web_v2_coverage.last_result->>'position')::bigint)
  < (excluded.last_confirmed_at,(excluded.last_result->>'position')::bigint))
  THEN excluded.last_result ELSE site_web_v2_coverage.last_result END;

-- name: AddSiteWebV2Change :exec
INSERT INTO site_web_v2_changes
(id,site_id,address_id,address_from,purpose,source_key,capability,scope_key,scope,fact_key,event_kind,
 prior_value,value,ruleset,prior_ruleset,observation_id,position,content_hash,observed_at,received_at)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
ON CONFLICT (address_id,source_key,capability,scope_key,fact_key,position) DO NOTHING;
