-- name: SitesYearbookDirectory :one
WITH bounds AS (
 SELECT make_date(sqlc.arg(report_year)::integer,1,1)::timestamp AT TIME ZONE 'UTC' AS first_at,
  make_date(sqlc.arg(report_year)::integer+1,1,1)::timestamp AT TIME ZONE 'UTC' AS until_at
), entries AS MATERIALIZED (
 SELECT s.id,s.first_published_at AS at,NULL::text AS edition FROM site_public_navigation s,bounds b
 WHERE NOT sqlc.arg(archives)::boolean AND s.first_published_at>=b.first_at
  AND s.first_published_at<b.until_at AND s.first_published_at<=transaction_timestamp()
 UNION ALL
 SELECT e.site_id,e.released_at,e.edition
 FROM site_channel_yearbook_editions(sqlc.arg(last_year)::integer) e(site_id,year,edition,released_at)
 WHERE sqlc.arg(archives)::boolean AND e.year=sqlc.arg(report_year)::integer
), picked AS MATERIALIZED (
 SELECT * FROM entries WHERE (at,id)<(sqlc.arg(after_time)::timestamptz,sqlc.arg(after_id)::uuid)
 ORDER BY at DESC,id DESC LIMIT 13
), page AS MATERIALIZED (
 SELECT * FROM picked ORDER BY at DESC,id DESC LIMIT 12
)
SELECT jsonb_build_object('total',(SELECT count(*) FROM entries),
 'next',CASE WHEN (SELECT count(*) FROM picked)>12 THEN
  (SELECT jsonb_build_object('time',at,'id',id) FROM page ORDER BY at,id LIMIT 1) END,
 'items',coalesce((
 SELECT jsonb_agg(jsonb_build_object('public_id',s.public_id,'slug',s.slug,'name',coalesce(l.name,s.public_id),'locale',coalesce(l.locale,sqlc.arg(locale)::text),
  'logo_asset_key',s.logo_asset_key,'category',s.primary_category,'operating',s.operating_status,
  'at',p.at,'edition',p.edition,'year',sqlc.arg(report_year)::integer) ORDER BY p.at DESC,p.id DESC)
 FROM page p JOIN site_public_navigation s ON s.id=p.id
 LEFT JOIN LATERAL (
  SELECT name,locale FROM site_localizations WHERE site_id=s.id
  ORDER BY (locale=sqlc.arg(locale)::text) DESC,locale LIMIT 1
 ) l ON true
 ),'[]'::jsonb))::jsonb AS report;

-- name: SitesYearbookLandscape :one
WITH bounds AS (
 SELECT make_date(sqlc.arg(report_year)::integer,1,1) AS first_day,make_date(sqlc.arg(report_year)::integer+1,1,1) AS until_day,
  (transaction_timestamp() AT TIME ZONE 'UTC')::date AS today
), annual AS MATERIALIZED (
 SELECT c.site_id FROM bounds b,site_channel_yearbook_coverage(b.first_day,b.until_day)
  c(site_id,address_id,address_from,source_key,capability,scope_key,month,mask,last_confirmed_at,last_result) WHERE c.mask<>0
 UNION
 SELECT s.id FROM site_public_navigation s,bounds b WHERE
  s.first_published_at>=b.first_day::timestamp AT TIME ZONE 'UTC'
  AND s.first_published_at<b.until_day::timestamp AT TIME ZONE 'UTC' AND s.first_published_at<=transaction_timestamp()
), facts AS MATERIALIZED (
 SELECT coalesce(s.primary_category,'') AS category,
  CASE WHEN b.today<b.until_day THEN s.operating_status ELSE coalesce(h.operating_status,'') END AS operating
 FROM annual a JOIN site_public_navigation s ON s.id=a.site_id CROSS JOIN bounds b
 LEFT JOIN LATERAL (
  SELECT h.operating_status FROM site_operating_history h
  WHERE b.today>=b.until_day AND h.site_id=s.id AND h.confirmed_at<b.until_day::timestamp AT TIME ZONE 'UTC'
   AND coalesce(h.effective_on,(h.confirmed_at AT TIME ZONE 'UTC')::date)<b.until_day
  ORDER BY coalesce(h.effective_on,(h.confirmed_at AT TIME ZONE 'UTC')::date) DESC,h.confirmed_at DESC,h.id DESC LIMIT 1
 ) h ON true
)
SELECT jsonb_build_object('sites',(SELECT count(*) FROM facts),
 'categories',coalesce((SELECT jsonb_object_agg(code,n) FROM
  (SELECT category AS code,count(*) AS n FROM facts GROUP BY category) c),'{}'::jsonb),
 'operating',coalesce((SELECT jsonb_object_agg(code,n) FROM
  (SELECT operating AS code,count(*) AS n FROM facts GROUP BY operating) c),'{}'::jsonb))::jsonb AS report;

-- name: SitesYearbookObservation :one
WITH coverage AS MATERIALIZED (
 SELECT site_id,month,capability,bit_or(mask) AS mask
 FROM site_channel_yearbook_coverage(make_date(sqlc.arg(report_year)::integer,1,1),make_date(sqlc.arg(report_year)::integer+1,1,1))
  c(site_id,address_id,address_from,source_key,capability,scope_key,month,mask,last_confirmed_at,last_result)
 WHERE mask<>0 AND capability IN ('web.http','web.dns','web.tls','web.rdap') GROUP BY site_id,month,capability
)
SELECT coalesce(jsonb_object_agg(capability,jsonb_build_object('sites',sites,'site_days',site_days,
 'from',first_day,'through',last_day)),'{}'::jsonb)::jsonb AS report
FROM (
 SELECT capability,count(DISTINCT site_id) AS sites,sum(bit_count(mask::bit(64))) AS site_days,
  min(month+32-length(trim(leading '0' FROM reverse(mask::bit(32)::text)))) AS first_day,
  max(month+length(trim(leading '0' FROM mask::bit(32)::text))-1) AS last_day
 FROM coverage GROUP BY capability
) c;

-- name: SitesYearbookChanges :one
WITH events AS MATERIALIZED (
 SELECT e.site_id,e.id,e.event_at,e.category,e.kind,e.before_value,e.after_value,e.effective_on,e.confirmed_at,e.egress,e.detail
 FROM site_channel_yearbook_events(make_date(sqlc.arg(report_year)::integer,1,1),make_date(sqlc.arg(report_year)::integer+1,1,1))
  e(site_id,id,event_at,category,kind,before_value,after_value,effective_on,confirmed_at,egress,detail)
 WHERE CASE sqlc.arg(category)::text WHEN '' THEN e.category IN ('operating','address') ELSE e.category=sqlc.arg(category)::text END
), picked AS MATERIALIZED (
 SELECT * FROM events WHERE (event_at,id)<(sqlc.arg(after_time)::timestamptz,sqlc.arg(after_id)::uuid)
 ORDER BY event_at DESC,id DESC LIMIT 13
), page AS MATERIALIZED (
 SELECT * FROM picked ORDER BY event_at DESC,id DESC LIMIT 12
)
SELECT jsonb_build_object('total',(SELECT count(*) FROM events),'sites',(SELECT count(DISTINCT site_id) FROM events),
 'next',CASE WHEN (SELECT count(*) FROM picked)>12 THEN
  (SELECT jsonb_build_object('time',event_at,'id',id) FROM page ORDER BY event_at,id LIMIT 1) END,
 'items',coalesce((
 SELECT jsonb_agg(jsonb_build_object('public_id',s.public_id,'slug',s.slug,'name',coalesce(l.name,s.public_id),'locale',coalesce(l.locale,sqlc.arg(locale)::text),
  'id',p.id,'at',p.event_at,'category',p.category,'kind',p.kind,'effective_on',p.effective_on,
  'confirmed_at',p.confirmed_at,'egress',p.egress,'record_type',p.detail,
  'before',CASE WHEN p.category<>'technical' THEN p.before_value
   WHEN p.kind='http.response' THEN p.before_value->'status'
   WHEN p.kind='dns.rrset' THEN p.before_value->'record_count'
   WHEN p.kind='tls.certificate' THEN jsonb_build_object('version',p.before_value->>'connection_tls_version','expires',p.before_value->>'not_after')
   WHEN p.kind='rdap.registration' THEN p.before_value#>'{registrar,name}'
   WHEN p.kind LIKE 'tech.detected.%' THEN p.before_value->'confidence' END,
  'after',CASE WHEN p.category<>'technical' THEN p.after_value
   WHEN p.kind='http.response' THEN p.after_value->'status'
   WHEN p.kind='dns.rrset' THEN p.after_value->'record_count'
   WHEN p.kind='tls.certificate' THEN jsonb_build_object('version',p.after_value->>'connection_tls_version','expires',p.after_value->>'not_after')
   WHEN p.kind='rdap.registration' THEN p.after_value#>'{registrar,name}'
   WHEN p.kind LIKE 'tech.detected.%' THEN p.after_value->'confidence' END)
   ORDER BY p.event_at DESC,p.id DESC)
 FROM page p JOIN site_public_navigation s ON s.id=p.site_id
 LEFT JOIN LATERAL (
  SELECT name,locale FROM site_localizations WHERE site_id=s.id
  ORDER BY (locale=sqlc.arg(locale)::text) DESC,locale LIMIT 1
 ) l ON true
 ),'[]'::jsonb))::jsonb AS report;

-- name: SitesYearbookAttention :one
WITH annual AS MATERIALIZED (
 SELECT i.site_id,sum(i.detail_views) AS views,sum(i.outbound_clicks) AS clicks
 FROM site_interaction_days i JOIN site_public_navigation s ON s.id=i.site_id
 WHERE i.utc_day>=make_date(sqlc.arg(report_year)::integer,1,1)
  AND i.utc_day<make_date(sqlc.arg(report_year)::integer+1,1,1)
  AND i.utc_day<=(transaction_timestamp() AT TIME ZONE 'UTC')::date
 GROUP BY i.site_id
), leaders AS MATERIALIZED (
 (SELECT 'views' AS board,site_id,views AS value FROM annual WHERE views>0 ORDER BY views DESC,site_id LIMIT 10)
 UNION ALL
 (SELECT 'clicks',site_id,clicks FROM annual WHERE clicks>0 ORDER BY clicks DESC,site_id LIMIT 10)
), boards AS (
 SELECT l.board,jsonb_agg(jsonb_build_object('public_id',s.public_id,'slug',s.slug,
  'name',coalesce(n.name,s.public_id),'locale',coalesce(n.locale,sqlc.arg(locale)::text),'logo_asset_key',s.logo_asset_key,'value',l.value) ORDER BY l.value DESC,l.site_id) AS items
 FROM leaders l JOIN site_public_navigation s ON s.id=l.site_id
 LEFT JOIN LATERAL (
  SELECT name,locale FROM site_localizations WHERE site_id=s.id
  ORDER BY (locale=sqlc.arg(locale)::text) DESC,locale LIMIT 1
 ) n ON true GROUP BY l.board
)
SELECT jsonb_build_object('views',(SELECT sum(views) FROM annual),'clicks',(SELECT sum(clicks) FROM annual),
 'view_leaders',coalesce((SELECT items FROM boards WHERE board='views'),'[]'::jsonb),
 'click_leaders',coalesce((SELECT items FROM boards WHERE board='clicks'),'[]'::jsonb))::jsonb AS report;

-- name: SitesYearbookInfrastructure :many
WITH bounds AS (
 SELECT make_date(sqlc.arg(report_year)::integer,1,1)::timestamp AT TIME ZONE 'UTC' AS first_at,
  make_date(sqlc.arg(report_year)::integer+1,1,1)::timestamp AT TIME ZONE 'UTC' AS until_at
), annual_changes AS (
 SELECT e.site_id,e.address_id,e.address_from,e.source_key,e.capability,e.scope_key,e.observed_at AS at,
  e.scope#>>'{dimensions,section}' AS section,NULL::jsonb AS snapshot,false AS confirmed
 FROM site_web_v2_changes e JOIN site_public_navigation s ON s.id=e.site_id
 JOIN site_addresses a ON (a.id,a.site_id)=(e.address_id,e.site_id)
 JOIN site_address_periods p ON (p.address_id,p.effective_from)=(e.address_id,e.address_from) AND p.kind='primary'
 CROSS JOIN bounds b
 WHERE e.observed_at>=b.first_at AND e.observed_at<b.until_at AND e.observed_at<=transaction_timestamp()
  AND e.observed_at>=p.effective_from AND (p.effective_until IS NULL OR e.observed_at<p.effective_until)
), confirmed AS (
 SELECT c.site_id,c.address_id,c.address_from,c.source_key,c.capability,c.scope_key,c.last_confirmed_at AS at,
  coalesce(c.last_result#>>'{scope,dimensions,section}',(
   SELECT e.scope#>>'{dimensions,section}' FROM site_web_v2_changes e
   WHERE (e.address_id,e.source_key,e.capability,e.scope_key)=(c.address_id,c.source_key,c.capability,c.scope_key)
    AND (e.site_id,e.address_from)=(c.site_id,c.address_from)
    AND e.observed_at>=c.address_from AND e.observed_at<=c.last_confirmed_at AND e.scope#>'{dimensions,section}' IS NOT NULL
   ORDER BY e.observed_at DESC,e.position DESC,e.id DESC LIMIT 1
  )) AS section,
  CASE WHEN (c.last_result->>'observed_at')::timestamptz=c.last_confirmed_at THEN c.last_result->'facts' END AS snapshot,
  true AS confirmed
 FROM bounds b,site_channel_yearbook_coverage(make_date(sqlc.arg(report_year)::integer,1,1),make_date(sqlc.arg(report_year)::integer+1,1,1))
  c(site_id,address_id,address_from,source_key,capability,scope_key,month,mask,last_confirmed_at,last_result)
 JOIN site_address_periods p ON (p.address_id,p.effective_from)=(c.address_id,c.address_from) AND p.kind='primary'
 WHERE c.mask<>0 AND c.last_confirmed_at>=b.first_at AND c.last_confirmed_at<b.until_at
  AND c.last_confirmed_at<=transaction_timestamp()
  AND c.last_confirmed_at>=p.effective_from AND (p.effective_until IS NULL OR c.last_confirmed_at<p.effective_until)
), anchors AS MATERIALIZED (
 SELECT * FROM confirmed
 UNION ALL
 SELECT * FROM annual_changes
), applicable AS MATERIALIZED (
 SELECT * FROM anchors WHERE (capability,section) IN (
  ('web.http','http'),('web.http','html'),('web.tls','tls'),('web.http','tls'),('web.dns','dns'),('web.rdap','rdap'))
), latest_period AS (
 SELECT DISTINCT ON (site_id) site_id,address_id,address_from FROM applicable ORDER BY site_id,address_from DESC,address_id
), picked AS (
 SELECT DISTINCT ON (a.site_id,a.section) a.*
 FROM applicable a JOIN latest_period p USING(site_id,address_id,address_from)
 ORDER BY a.site_id,a.section,a.at DESC,(a.snapshot IS NOT NULL) DESC,a.confirmed DESC,a.source_key,a.scope_key
)
SELECT p.site_id::uuid AS site_id,a.url,p.source_key::text AS source_key,p.at::timestamptz AS observed_at,
 p.section::text AS section,
 coalesce(p.snapshot,(
  SELECT jsonb_object_agg(fact_key,value) FILTER (WHERE value<>'null'::jsonb)
  FROM (
   SELECT DISTINCT ON (e.fact_key) e.fact_key,e.value FROM site_web_v2_changes e
   WHERE (e.address_id,e.source_key,e.capability,e.scope_key)=(p.address_id,p.source_key,p.capability,p.scope_key)
    AND (e.site_id,e.address_from)=(p.site_id,p.address_from) AND e.scope#>>'{dimensions,section}'=p.section
    AND e.observed_at>=p.address_from AND (p.confirmed OR e.observed_at>=b.first_at) AND e.observed_at<=p.at
   ORDER BY e.fact_key,e.observed_at DESC,e.position DESC,e.id DESC
  ) prior
 ),'{}'::jsonb)::jsonb AS facts
FROM picked p JOIN site_addresses a ON a.id=p.address_id
CROSS JOIN bounds b
ORDER BY p.site_id,p.section;
