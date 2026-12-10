-- name: GamesChannelYearbook :one
WITH clock AS (
 SELECT transaction_timestamp() AS now, (transaction_timestamp() AT TIME ZONE 'UTC')::date AS today
), bounds AS (
 SELECT *, extract(year FROM today)::int AS current_year,
  make_date(sqlc.arg(report_year)::int,1,1) AS first_day,
  make_date(sqlc.arg(report_year)::int+1,1,1) AS next_year FROM clock
), visible AS MATERIALIZED (
 SELECT id,first_published_at,intake_display_source FROM game_channel_public
), v2_bindings AS MATERIALIZED (
 SELECT b.id,b.id::text AS key FROM collection_bindings b JOIN visible v ON v.id=b.game_id
 JOIN collection_sources s ON s.id=b.source_id WHERE s.namespace='harvest-v2' AND s.provider='steam'
), release_windows AS (
 SELECT coalesce(f.release_day,(f.release->>'window_start')::date) AS day_start,
  coalesce(f.release_day,(f.release->>'window_end')::date) AS day_end,f.release->>'precision' AS precision
 FROM visible g CROSS JOIN bounds b
 CROSS JOIN LATERAL game_channel_facts(g.id,g.intake_display_source,'en','us',sqlc.arg(egress)::text)
  f(genres,systems,developers,release_state,release_day,release)
 WHERE f.release_state='released' AND (f.release->>'early_access') IS DISTINCT FROM 'true'
  AND (f.release->>'observed_at')::timestamptz<=b.now
), releases AS MATERIALIZED (
 SELECT day_start,day_end,precision FROM release_windows,bounds WHERE day_start<=today
  AND day_end>=day_start AND extract(year FROM day_start)=extract(year FROM day_end)
  AND (precision IN ('quarter','year') OR precision IN ('day','month') AND date_trunc('month',day_start)=date_trunc('month',day_end))
), additions AS MATERIALIZED (
 SELECT (v.first_published_at AT TIME ZONE 'UTC')::date AS day
 FROM visible v CROSS JOIN bounds b WHERE v.first_published_at<=b.now
), changes AS MATERIALIZED (
 -- Non-price facts use the canonical Steam scope. Price transitions retain each market and currency.
 SELECT DISTINCT v.id,e.binding_id,e.day,e.code,e.market,e.currency
 FROM steam_game_changes e JOIN collection_bindings s ON s.id=e.binding_id JOIN visible v ON v.id=s.game_id
 CROSS JOIN bounds b WHERE e.observed_at<=b.now
  AND (e.currency<>'' OR (e.market,e.locale)=('us','en'))
  AND (e.egress=sqlc.arg(egress)::text OR s.id IN (SELECT id FROM v2_bindings))
), official AS MATERIALIZED (
 -- All eligible supported translations contribute to a single Steam announcement identity.
 SELECT s.external_key,e.announcement_gid,min(e.published_at AT TIME ZONE 'UTC')::date AS day
 FROM visible v JOIN game_sources s ON s.game_id=v.id AND s.active AND s.platform_code='steam' AND NOT s.demo
 JOIN game_steam_events e ON e.game_source_id=s.id
 JOIN game_steam_event_versions body ON (body.event_id,body.body_hash)=(e.id,e.body_hash)
 CROSS JOIN bounds b WHERE e.eligible AND NOT e.hidden AND e.language IN (0,6)
  AND e.published_at<=b.now AND coalesce(e.metadata->>'url','')<>''
  AND (e.namespace='harvest-v2' OR e.egress_region=sqlc.arg(egress)::text)
 GROUP BY s.external_key,e.announcement_gid
), player_days AS MATERIALIZED (
 SELECT DISTINCT v.id,d.utc_day AS day
 FROM visible v JOIN game_sources s ON s.game_id=v.id AND s.platform_code='steam' AND NOT s.demo
 JOIN game_player_daily d ON d.game_source_id=s.id CROSS JOIN bounds b
 WHERE d.utc_day<=b.today AND EXISTS (
  SELECT 1 FROM game_player_sample_points(d.samples) p
  WHERE (d.egress_region=sqlc.arg(egress)::text OR p.sample->>3 IN (SELECT key FROM v2_bindings))
   AND (d.utc_day<b.today OR (p.sample->>1)::timestamptz<=b.now)
 )
), price_days AS MATERIALIZED (
 SELECT DISTINCT v.id,p.utc_day AS day
 FROM visible v JOIN game_sources s ON s.game_id=v.id AND s.platform_code='steam' AND NOT s.demo
 JOIN game_price_observations p ON p.game_source_id=s.id CROSS JOIN bounds b
 WHERE p.observed_at<=b.now AND (p.egress_region=sqlc.arg(egress)::text OR p.binding_id IN (SELECT id FROM v2_bindings))
), years AS (
 SELECT current_year AS year FROM bounds
 UNION SELECT extract(year FROM day_start)::int FROM releases
 UNION SELECT extract(year FROM day)::int FROM additions
 UNION SELECT extract(year FROM day)::int FROM changes
 UNION SELECT extract(year FROM day)::int FROM official
 UNION SELECT extract(year FROM day)::int FROM player_days
 UNION SELECT extract(year FROM day)::int FROM price_days
), annual_releases AS (
 SELECT precision,extract(month FROM day_start)::int AS month,extract(quarter FROM day_start)::int AS quarter,count(*) AS n
 FROM releases,bounds WHERE day_start>=first_day AND day_start<next_year GROUP BY 1,2,3
), monthly_additions AS (
 SELECT extract(month FROM day)::int AS month,count(*) AS n
 FROM additions,bounds WHERE day>=first_day AND day<next_year GROUP BY 1
), annual_changes AS (
 SELECT id,code FROM changes,bounds WHERE day>=first_day AND day<next_year
)
SELECT jsonb_build_object(
 'years',(SELECT jsonb_agg(year ORDER BY year DESC) FROM years WHERE year BETWEEN 1 AND current_year),
 'cutoff',least(now,next_year::timestamp AT TIME ZONE 'UTC'),'current',sqlc.arg(report_year)::int=current_year,
 'months',(SELECT jsonb_agg(jsonb_build_object('month',m,'added',CASE WHEN make_date(sqlc.arg(report_year)::int,m,1)<=today THEN coalesce(a.n,0) END,
   'released',CASE WHEN make_date(sqlc.arg(report_year)::int,m,1)<=today THEN coalesce(r.n,0) END) ORDER BY m)
  FROM generate_series(1,12) m LEFT JOIN monthly_additions a ON a.month=m
  LEFT JOIN (SELECT month,sum(n) AS n FROM annual_releases WHERE precision IN ('day','month') GROUP BY month) r ON r.month=m),
 'metrics',jsonb_build_object('released',coalesce((SELECT sum(n) FROM annual_releases),0),
  'added',coalesce((SELECT sum(n) FROM monthly_additions),0),
  'changed_games',(SELECT count(DISTINCT id) FROM annual_changes),
  'official_updates',(SELECT count(*) FROM official WHERE day>=first_day AND day<next_year)),
 'release_quarters',coalesce((SELECT jsonb_agg(jsonb_build_object('quarter',quarter,'games',n) ORDER BY quarter)
  FROM (SELECT quarter,sum(n) AS n FROM annual_releases WHERE precision='quarter' GROUP BY quarter) q),'[]'::jsonb),
 'year_precision_releases',coalesce((SELECT sum(n) FROM annual_releases WHERE precision='year'),0),
 'changes',coalesce((SELECT jsonb_object_agg(code,n) FROM (SELECT code,count(*) AS n FROM annual_changes GROUP BY code) c),'{}'::jsonb),
 'coverage',jsonb_build_object(
  'player_games',(SELECT count(DISTINCT id) FROM player_days WHERE day>=first_day AND day<next_year),
  'player_game_days',(SELECT count(*) FROM player_days WHERE day>=first_day AND day<next_year),
  'price_games',(SELECT count(DISTINCT id) FROM price_days WHERE day>=first_day AND day<next_year),
  'price_game_days',(SELECT count(*) FROM price_days WHERE day>=first_day AND day<next_year)))::jsonb AS report
FROM bounds;

-- name: SitesChannelYearbook :one
WITH clock AS (
 SELECT transaction_timestamp() AS now,(transaction_timestamp() AT TIME ZONE 'UTC')::date AS today
), bounds AS (
 SELECT *,extract(year FROM today)::int AS current_year,
  make_date(sqlc.arg(report_year)::int,1,1) AS first_day,
  make_date(sqlc.arg(report_year)::int+1,1,1) AS next_year FROM clock
), visible AS MATERIALIZED (
 SELECT id,first_published_at FROM site_public_navigation
), additions AS MATERIALIZED (
 SELECT (v.first_published_at AT TIME ZONE 'UTC')::date AS day FROM visible v,bounds b WHERE v.first_published_at<=b.now
), coverage AS MATERIALIZED (
 -- Merge each site's valid monthly masks before expanding into calendar days.
 SELECT c.site_id,c.month,bit_or(c.day_mask & ((1::bigint << (d.last_day-c.month+1))-1)
  & ~((1::bigint << (d.first_day-c.month))-1)) AS mask
 FROM site_web_v2_coverage c JOIN visible v ON v.id=c.site_id
 LEFT JOIN site_address_periods p ON (p.address_id,p.effective_from)=(c.address_id,c.address_from)
 CROSS JOIN bounds b
 CROSS JOIN LATERAL (SELECT greatest(c.month,(p.effective_from AT TIME ZONE 'UTC')::date),
  least((c.month+interval '1 month')::date-1,b.today,
   ((p.effective_until-interval '1 microsecond') AT TIME ZONE 'UTC')::date)) d(first_day,last_day)
 WHERE (c.address_from IS NULL OR p.address_id IS NOT NULL) AND c.first_confirmed_at<=b.now
  AND d.first_day<=d.last_day GROUP BY c.site_id,c.month
), operating AS MATERIALIZED (
 SELECT coalesce(h.effective_on,(h.confirmed_at AT TIME ZONE 'UTC')::date) AS day
 FROM site_operating_history h JOIN visible v ON v.id=h.site_id CROSS JOIN bounds b
 WHERE h.confirmed_at<=b.now AND coalesce(h.effective_on,b.today)<=b.today
), technical AS MATERIALIZED (
 SELECT (c.observed_at AT TIME ZONE 'UTC')::date AS day
 FROM site_web_v2_changes c JOIN visible v ON v.id=c.site_id
 JOIN site_address_periods p ON (p.address_id,p.effective_from)=(c.address_id,c.address_from)
 CROSS JOIN bounds b WHERE c.event_kind='change' AND c.prior_value<>c.value AND c.observed_at<=b.now
  AND c.observed_at>=p.effective_from AND (p.effective_until IS NULL OR c.observed_at<p.effective_until)
), address_history AS (
 SELECT p.effective_from,a.url,lag(a.url) OVER(PARTITION BY a.site_id ORDER BY p.effective_from,a.id) AS prior_url
 FROM visible v JOIN site_addresses a ON v.id=a.site_id
 JOIN site_address_periods p ON p.address_id=a.id AND p.kind='primary' CROSS JOIN bounds b
 WHERE p.effective_from<=b.now AND (p.effective_until IS NULL OR p.effective_until>p.effective_from)
), migrations AS MATERIALIZED (
 SELECT (effective_from AT TIME ZONE 'UTC')::date AS day FROM address_history WHERE url<>prior_url
), editions AS MATERIALIZED (
 SELECT e.year FROM site_yearbook_editions e JOIN visible v ON v.id=e.site_id CROSS JOIN bounds b
 WHERE (e.edition='published' AND e.published_at<=b.now) OR (e.edition='current' AND e.updated_at<=b.now)
), years AS (
 SELECT current_year AS year FROM bounds
 UNION SELECT extract(year FROM day)::int FROM additions
 UNION SELECT extract(year FROM month)::int FROM coverage WHERE mask<>0
 UNION SELECT extract(year FROM day)::int FROM operating
 UNION SELECT extract(year FROM day)::int FROM technical
 UNION SELECT extract(year FROM day)::int FROM migrations
 UNION SELECT year FROM editions
), monthly_additions AS (
 SELECT extract(month FROM day)::int AS month,count(*) AS n
 FROM additions,bounds WHERE day>=first_day AND day<next_year GROUP BY 1
), annual_coverage AS MATERIALIZED (
 SELECT site_id,month,mask FROM coverage,bounds WHERE month>=first_day AND month<next_year AND mask<>0
), daily AS (
 SELECT day,count(c.site_id) AS n
 FROM bounds b CROSS JOIN LATERAL generate_series(0,least(b.today,b.next_year-1)-b.first_day) i
 CROSS JOIN LATERAL (SELECT b.first_day+i AS day) d
 LEFT JOIN annual_coverage c ON c.month=date_trunc('month',d.day)::date AND (c.mask & (1::bigint << (d.day-c.month)))<>0
 GROUP BY day
)
SELECT jsonb_build_object(
 'years',(SELECT jsonb_agg(year ORDER BY year DESC) FROM years WHERE year BETWEEN 1 AND current_year),
 'cutoff',least(now,next_year::timestamp AT TIME ZONE 'UTC'),'current',sqlc.arg(report_year)::int=current_year,
 'months',(SELECT jsonb_agg(jsonb_build_object('month',m,'added',CASE WHEN make_date(sqlc.arg(report_year)::int,m,1)<=today THEN coalesce(a.n,0) END) ORDER BY m)
  FROM generate_series(1,12) m LEFT JOIN monthly_additions a ON a.month=m),
 'metrics',jsonb_build_object('added',coalesce((SELECT sum(n) FROM monthly_additions),0),
  'observed',(SELECT count(DISTINCT site_id) FROM annual_coverage),
  'operating_changes',(SELECT count(*) FROM operating WHERE day>=first_day AND day<next_year),
  'technical_changes',(SELECT count(*) FROM technical WHERE day>=first_day AND day<next_year),
  'address_migrations',(SELECT count(*) FROM migrations WHERE day>=first_day AND day<next_year),
  'individual_yearbooks',(SELECT count(*) FROM editions WHERE year=sqlc.arg(report_year)::int)),
 'coverage',jsonb_build_object('site_days',coalesce((SELECT sum(n) FROM daily),0),
  'observed_days',(SELECT count(*) FROM daily WHERE n>0),
  'days',coalesce((SELECT jsonb_agg(jsonb_build_object('day',day,'sites',n) ORDER BY day) FROM daily),'[]'::jsonb)))::jsonb AS report
FROM bounds;
