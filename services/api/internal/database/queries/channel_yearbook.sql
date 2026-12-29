-- name: GamesChannelYearbook :one
WITH clock AS (
 SELECT transaction_timestamp() AS now, (transaction_timestamp() AT TIME ZONE 'UTC')::date AS today
), bounds AS (
 SELECT *, extract(year FROM today)::int AS current_year,
  make_date(sqlc.arg(report_year)::int,1,1) AS first_day,
  make_date(sqlc.arg(report_year)::int+1,1,1) AS next_year FROM clock
), visible AS MATERIALIZED (
 SELECT id,first_published_at FROM game_channel_public
), v2_bindings AS MATERIALIZED (
 SELECT b.id,b.id::text AS key FROM collection_bindings b JOIN visible v ON v.id=b.game_id
 JOIN collection_sources s ON s.id=b.source_id WHERE s.namespace='harvest-v2' AND s.provider='steam'
), releases AS MATERIALIZED (
 SELECT day_start,day_end,date_precision AS precision FROM game_yearbook_releases(sqlc.arg(egress)::text) r(game_id,day_start,day_end,date_precision)
), additions AS MATERIALIZED (
 SELECT (v.first_published_at AT TIME ZONE 'UTC')::date AS day
 FROM visible v CROSS JOIN bounds b WHERE v.first_published_at<=b.now
), annual_changes AS MATERIALIZED (
 SELECT c.game_id AS id,c.code FROM bounds b
 CROSS JOIN LATERAL game_yearbook_changes(sqlc.arg(egress)::text,b.first_day,b.next_year)
  c(game_id,id,day,code,market,currency,observed_at,previous_observed_at,before_value,after_value)
), official AS MATERIALIZED (
 SELECT min(published_at AT TIME ZONE 'UTC')::date AS day
 FROM game_yearbook_announcements(sqlc.arg(egress)::text) a(game_id,app_id,gid,article_id,published_at,language,observed_at,title,url) GROUP BY app_id,gid
), player_days AS (
 -- Only coverage is needed here. Each UTC slot belongs to its stored day.
 SELECT DISTINCT s.game_id,d.utc_day
 FROM bounds b CROSS JOIN LATERAL game_yearbook_sources(sqlc.arg(egress)::text,b.first_day,b.next_year) s(game_id,source_id,bindings)
 JOIN game_player_daily d ON d.game_source_id=s.source_id
 WHERE d.utc_day>=b.first_day AND d.utc_day<b.next_year AND d.utc_day<=b.today
  AND EXISTS (SELECT FROM jsonb_each(d.samples) p
    WHERE (d.egress_region=sqlc.arg(egress)::text OR p.value->>3=ANY(s.bindings))
     AND (p.value->>1)::timestamptz<=b.now)
), annual_players AS (
 SELECT count(DISTINCT game_id) AS games,count(*) AS game_days FROM player_days
), priced_sources AS MATERIALIZED (
 SELECT v.id,s.id AS source_id FROM visible v JOIN game_sources s ON s.game_id=v.id
 WHERE s.platform_code='steam' AND NOT game_steam_demo(s.id)
), price_evidence AS MATERIALIZED (
 SELECT v.id,p.utc_day AS day
 FROM priced_sources v JOIN game_price_observations p ON p.game_source_id=v.source_id CROSS JOIN bounds b
 WHERE p.observed_at<=b.now AND (p.egress_region=sqlc.arg(egress)::text OR p.binding_id IN (SELECT id FROM v2_bindings))
), annual_prices AS (
 SELECT count(DISTINCT p.id) AS games,count(DISTINCT (p.id,p.day)) AS game_days
 FROM price_evidence p,bounds b WHERE p.day>=b.first_day AND p.day<b.next_year
), player_candidate_years AS (
 SELECT generate_series(extract(year FROM min(utc_day))::int,extract(year FROM max(utc_day))::int) AS year
 FROM game_player_daily WHERE utc_day<=(transaction_timestamp() AT TIME ZONE 'UTC')::date
), change_candidate_years AS (
 SELECT DISTINCT extract(year FROM e.day)::int AS year FROM steam_game_changes e CROSS JOIN bounds b WHERE e.day<=b.today
), ended_event_years AS (
 SELECT y.year
 FROM public_game_events e CROSS JOIN LATERAL generate_series(
  extract(year FROM coalesce(e.start_date,(e.start_at AT TIME ZONE 'UTC')::date))::int,
  extract(year FROM coalesce(e.end_date-1,((e.end_at-interval '1 microsecond') AT TIME ZONE 'UTC')::date))::int
 ) AS y(year)
 WHERE NOT e.cancelled AND coalesce(e.end_at<=transaction_timestamp(),
  e.end_date<=(transaction_timestamp() AT TIME ZONE e.time_zone)::date)
), years AS (
 SELECT current_year AS year FROM bounds
 UNION SELECT extract(year FROM day_start)::int FROM releases
 UNION SELECT extract(year FROM day)::int FROM additions
 UNION SELECT sqlc.arg(report_year)::int WHERE EXISTS (SELECT 1 FROM annual_changes)
 UNION SELECT y.year FROM change_candidate_years y WHERE y.year<>sqlc.arg(report_year)::int AND EXISTS (
  SELECT 1 FROM game_yearbook_change_evidence(sqlc.arg(egress)::text,make_date(y.year,1,1),make_date(y.year+1,1,1)))
 UNION SELECT extract(year FROM day)::int FROM official
 UNION SELECT sqlc.arg(report_year)::int FROM annual_players WHERE games>0
 UNION SELECT y.year FROM player_candidate_years y WHERE y.year<>sqlc.arg(report_year)::int AND EXISTS (
  SELECT 1 FROM game_yearbook_player_evidence(sqlc.arg(egress)::text,make_date(y.year,1,1),make_date(y.year+1,1,1)))
 UNION SELECT extract(year FROM day)::int FROM price_evidence
 UNION SELECT year FROM ended_event_years
 UNION SELECT extract(year FROM i.utc_day)::int FROM game_interaction_days i JOIN visible v ON v.id=i.game_id
 CROSS JOIN bounds b WHERE i.utc_day<=b.today AND (i.detail_views>0 OR i.outbound_clicks>0)
), annual_releases AS (
 SELECT precision,extract(month FROM day_start)::int AS month,extract(quarter FROM day_start)::int AS quarter,count(*) AS n
 FROM releases,bounds WHERE day_start>=first_day AND day_start<next_year GROUP BY 1,2,3
), monthly_additions AS (
 SELECT extract(month FROM day)::int AS month,count(*) AS n
 FROM additions,bounds WHERE day>=first_day AND day<next_year GROUP BY 1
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
  'player_games',(SELECT games FROM annual_players),
  'player_game_days',(SELECT game_days FROM annual_players),
  'price_games',(SELECT games FROM annual_prices),
  'price_game_days',(SELECT game_days FROM annual_prices)))::jsonb AS report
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
), annual_coverage AS MATERIALIZED (
 SELECT c.site_id,c.month,bit_or(c.mask) AS mask FROM bounds b
 CROSS JOIN LATERAL site_channel_yearbook_coverage(b.first_day,b.next_year)
  c(site_id,address_id,address_from,source_key,capability,scope_key,month,mask,last_confirmed_at,last_result)
 WHERE c.mask<>0 GROUP BY c.site_id,c.month
), annual_events AS (
 SELECT e.category,count(*) AS n FROM bounds b
 CROSS JOIN LATERAL site_channel_yearbook_events(b.first_day,b.next_year)
  e(site_id,id,event_at,category,kind,before_value,after_value,effective_on,confirmed_at,egress,detail) GROUP BY e.category
), coverage_candidate_years AS (
 SELECT DISTINCT extract(year FROM c.month)::int AS year FROM site_web_v2_coverage c
 JOIN visible v ON v.id=c.site_id CROSS JOIN bounds b WHERE c.month<=b.today AND c.day_mask<>0
), event_candidate_years AS (
 SELECT extract(year FROM coalesce(h.effective_on,(h.confirmed_at AT TIME ZONE 'UTC')::date))::int AS year
 FROM site_operating_history h JOIN visible v ON v.id=h.site_id WHERE h.confirmed_at<=transaction_timestamp()
 UNION SELECT extract(year FROM p.effective_from AT TIME ZONE 'UTC')::int
 FROM site_address_periods p JOIN site_addresses a ON a.id=p.address_id JOIN visible v ON v.id=a.site_id
 WHERE p.kind='primary' AND p.effective_from<=transaction_timestamp()
 UNION SELECT extract(year FROM e.observed_at AT TIME ZONE 'UTC')::int
 FROM site_web_v2_changes e JOIN visible v ON v.id=e.site_id WHERE e.event_kind='change' AND e.observed_at<=transaction_timestamp()
), editions AS MATERIALIZED (
 SELECT year FROM site_channel_yearbook_editions(sqlc.arg(last_year)::integer) e(site_id,year,edition,released_at)
), years AS (
 SELECT current_year AS year FROM bounds
 UNION SELECT extract(year FROM day)::int FROM additions
 UNION SELECT sqlc.arg(report_year)::int WHERE EXISTS (SELECT 1 FROM annual_coverage)
 UNION SELECT y.year FROM coverage_candidate_years y WHERE y.year<>sqlc.arg(report_year)::int AND EXISTS (
  SELECT 1 FROM site_channel_yearbook_coverage(make_date(y.year,1,1),make_date(y.year+1,1,1))
   c(site_id,address_id,address_from,source_key,capability,scope_key,month,mask,last_confirmed_at,last_result) WHERE c.mask<>0)
 UNION SELECT sqlc.arg(report_year)::int WHERE EXISTS (SELECT 1 FROM annual_events)
 UNION SELECT y.year FROM event_candidate_years y WHERE y.year<>sqlc.arg(report_year)::int AND EXISTS (
  SELECT 1 FROM site_channel_yearbook_events(make_date(y.year,1,1),make_date(y.year+1,1,1)))
 UNION SELECT year FROM editions
 UNION SELECT extract(year FROM i.utc_day)::int FROM site_interaction_days i JOIN visible v ON v.id=i.site_id
 CROSS JOIN bounds b WHERE i.utc_day<=b.today
), monthly_additions AS (
 SELECT extract(month FROM day)::int AS month,count(*) AS n
 FROM additions,bounds WHERE day>=first_day AND day<next_year GROUP BY 1
), daily AS (
 SELECT day,coalesce(sum(c.n),0)::bigint AS n
 FROM bounds b CROSS JOIN LATERAL generate_series(0,least(b.today,b.next_year-1)-b.first_day) i
 CROSS JOIN LATERAL (SELECT b.first_day+i AS day) d
 LEFT JOIN (SELECT month,mask,count(*) AS n FROM annual_coverage GROUP BY month,mask) c
  ON c.month=date_trunc('month',d.day)::date AND (c.mask & (1::bigint << (d.day-c.month)))<>0
 GROUP BY day
)
SELECT jsonb_build_object(
 'years',(SELECT jsonb_agg(year ORDER BY year DESC) FROM years WHERE year BETWEEN 1 AND current_year),
 'cutoff',least(now,next_year::timestamp AT TIME ZONE 'UTC'),'current',sqlc.arg(report_year)::int=current_year,
 'months',(SELECT jsonb_agg(jsonb_build_object('month',m,'added',CASE WHEN make_date(sqlc.arg(report_year)::int,m,1)<=today THEN coalesce(a.n,0) END) ORDER BY m)
  FROM generate_series(1,12) m LEFT JOIN monthly_additions a ON a.month=m),
 'metrics',jsonb_build_object('added',coalesce((SELECT sum(n) FROM monthly_additions),0),
  'observed',(SELECT count(DISTINCT site_id) FROM annual_coverage),
  'operating_changes',coalesce((SELECT n FROM annual_events WHERE category='operating'),0),
  'technical_changes',coalesce((SELECT n FROM annual_events WHERE category='technical'),0),
  'address_migrations',coalesce((SELECT n FROM annual_events WHERE category='address'),0),
  'individual_yearbooks',(SELECT count(*) FROM editions WHERE year=sqlc.arg(report_year)::int)),
 'coverage',jsonb_build_object('site_days',coalesce((SELECT sum(n) FROM daily),0),
  'observed_days',(SELECT count(*) FROM daily WHERE n>0),
  'days',coalesce((SELECT jsonb_agg(jsonb_build_object('day',day,'sites',n) ORDER BY day) FROM daily),'[]'::jsonb)))::jsonb AS report
FROM bounds;
