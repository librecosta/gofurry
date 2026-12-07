-- name: SetSiteDescription :execrows
UPDATE site_localizations SET body=$3 WHERE site_id=$1 AND locale=$2;

-- name: SiteTechnology :many
SELECT r.source_key AS external_key,r.ruleset,r.observed_at,r.observed_at AS last_observed_at,
  (sqlc.arg(closed)::boolean OR r.observed_at<statement_timestamp()-interval '30 days')::boolean AS historical,
  f.fact_key::text AS fact_key,(r.facts->f.fact_key)::jsonb AS value,history.first_observed_at
 FROM site_addresses address
 JOIN site_web_v2_current r ON r.address_id=address.id AND r.site_id=address.site_id
 JOIN site_address_periods p ON p.address_id=address.id AND p.kind='primary'
  AND r.observed_at>=p.effective_from
  AND (p.effective_until IS NULL OR sqlc.arg(closed)::boolean AND r.observed_at<p.effective_until)
 CROSS JOIN LATERAL unnest(sqlc.arg(fact_keys)::text[]) AS f(fact_key)
 LEFT JOIN LATERAL (
  SELECT h.observed_at AS first_observed_at FROM site_web_v2_changes h
  WHERE h.address_id=r.address_id AND h.source_key=r.source_key AND h.fact_key=f.fact_key
   AND h.address_from=p.effective_from
   AND h.scope->'dimensions'=r.condition_key::jsonb||jsonb_build_object('section',r.section)
   AND (h.observed_at,h.position)<=(r.observed_at,r.position)
   AND h.value=r.facts->f.fact_key
  ORDER BY h.observed_at DESC,h.position DESC LIMIT 1
 ) history ON true
 WHERE address.site_id=sqlc.arg(site_id)::uuid AND address.active AND address.kind='primary'
 AND r.facts ? f.fact_key AND (
   (r.section='http' AND f.fact_key='http.response') OR (r.section='tls' AND f.fact_key='tls.certificate')
   OR (r.section IN ('http','html') AND f.fact_key LIKE 'tech.detected.%'))
ORDER BY last_observed_at DESC,historical,external_key,fact_key;
