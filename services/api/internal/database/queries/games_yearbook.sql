-- name: GamesYearbookWorks :one
WITH bounds AS (
 SELECT make_date(sqlc.arg(report_year)::integer,1,1)::timestamp AT TIME ZONE 'UTC' AS first_at,
  make_date(sqlc.arg(report_year)::integer+1,1,1)::timestamp AT TIME ZONE 'UTC' AS until_at
), works AS MATERIALIZED (
 SELECT r.game_id,r.day_start::timestamp AT TIME ZONE 'UTC' AS at,r.day_start,r.day_end,r.date_precision
 FROM bounds b,game_yearbook_releases(sqlc.arg(egress)::text) r(game_id,day_start,day_end,date_precision)
 WHERE sqlc.arg(releases)::boolean AND r.day_start>= (b.first_at AT TIME ZONE 'UTC')::date
  AND r.day_start<(b.until_at AT TIME ZONE 'UTC')::date
 UNION ALL
 SELECT g.id,g.first_published_at,NULL,NULL,NULL
 FROM game_channel_public g,bounds b
 WHERE NOT sqlc.arg(releases)::boolean AND g.first_published_at>=b.first_at
  AND g.first_published_at<b.until_at AND g.first_published_at<=transaction_timestamp()
), picked AS MATERIALIZED (
 SELECT * FROM works WHERE (at,game_id)<(sqlc.arg(after_time)::timestamptz,sqlc.arg(after_id)::uuid)
 ORDER BY at DESC,game_id DESC LIMIT 13
), page AS MATERIALIZED (
 SELECT * FROM picked ORDER BY at DESC,game_id DESC LIMIT 12
)
SELECT jsonb_build_object('total',(SELECT count(*) FROM works),'next',CASE WHEN (SELECT count(*) FROM picked)>12
 THEN (SELECT jsonb_build_object('time',at,'id',game_id) FROM page ORDER BY at,game_id LIMIT 1) END,'items',coalesce((
 SELECT jsonb_agg(jsonb_build_object('public_id',g.public_id,'slug',g.slug,
  'localizations',game_published_text(g.id),'cover',game_public_cover(g.id,sqlc.arg(locale)::text),
  'genres',game_taxonomy_genres(g.published_information),'editorial_tags',game_taxonomy_labels(g.published_information,sqlc.arg(locale)::text),
  'first_published_at',g.first_published_at,'release_window',CASE WHEN p.date_precision IS NOT NULL
   THEN jsonb_build_object('window_start',p.day_start,'window_end',p.day_end,'precision',p.date_precision) END)
  ORDER BY p.at DESC,p.game_id DESC)
 FROM page p JOIN game_channel_public g ON g.id=p.game_id
),'[]'::jsonb))::jsonb AS report;

-- name: GamesYearbookLandscape :one
WITH released AS MATERIALIZED (
 SELECT g.id,g.published_information
 FROM game_yearbook_releases(sqlc.arg(egress)::text) r(game_id,day_start,day_end,date_precision) JOIN game_channel_public g ON g.id=r.game_id
 WHERE r.day_start>=make_date(sqlc.arg(report_year)::integer,1,1)
  AND r.day_start<make_date(sqlc.arg(report_year)::integer+1,1,1)
), memberships AS (
 SELECT r.id,'genres' AS dimension,t.code,CASE sqlc.arg(locale)::text WHEN 'zh' THEN t.zh ELSE t.en END AS name
 FROM released r CROSS JOIN LATERAL unnest(game_taxonomy_genres(r.published_information)) c(code)
 JOIN game_taxonomy_terms t ON t.code=c.code
 UNION ALL
 SELECT r.id,'platforms',p.code,NULL
 FROM released r CROSS JOIN LATERAL jsonb_array_elements_text(r.published_information->'runtime_platforms') p(code)
 UNION ALL
 SELECT r.id,'channels',s.platform_code,NULL
 FROM released r JOIN game_sources s ON s.game_id=r.id AND s.active AND NOT s.demo AND NOT s.delisted
), groups AS (
 SELECT dimension,code,name,count(DISTINCT id) AS games FROM memberships GROUP BY dimension,code,name
), covered AS (
 SELECT dimension,count(DISTINCT id) AS games FROM memberships GROUP BY dimension
), dimension_names AS (
 SELECT 'genres'::text AS name UNION ALL SELECT 'platforms' UNION ALL SELECT 'channels'
), dimensions AS (
 SELECT d.name,coalesce(c.games,0) AS known,
  coalesce((SELECT jsonb_agg(jsonb_build_object('code',g.code,'name',g.name,'games',g.games)
    ORDER BY g.games DESC,g.code) FROM groups g WHERE g.dimension=d.name),'[]'::jsonb) AS items
 FROM dimension_names d LEFT JOIN covered c ON c.dimension=d.name
)
SELECT jsonb_build_object('games',(SELECT count(*) FROM released),'dimensions',
 (SELECT jsonb_object_agg(name,jsonb_build_object('known',known,'items',items)) FROM dimensions))::jsonb AS report;

-- name: GamesYearbookPlayers :one
WITH bounds AS (
 SELECT make_date(sqlc.arg(report_year)::integer,1,1) AS first_day,
  make_date(sqlc.arg(report_year)::integer+1,1,1) AS until_day,
  (transaction_timestamp() AT TIME ZONE 'UTC')::date AS today
), steam_sources AS MATERIALIZED (
 SELECT g.id AS game_id,g.intake_display_source,s.id AS source_id,s.active,s.external_key
 FROM game_channel_public g JOIN game_sources s ON s.game_id=g.id AND s.platform_code='steam' AND NOT s.demo
 WHERE NOT EXISTS (SELECT 1 FROM game_source_metadata m WHERE m.game_source_id=s.id AND m.section='details' AND m.payload->>'type'='demo')
), v2 AS MATERIALIZED (
 SELECT b.id::text AS key FROM collection_bindings b JOIN collection_sources s ON s.id=b.source_id
 WHERE (s.namespace,s.provider)=('harvest-v2','steam') AND b.game_source_id IN (SELECT source_id FROM steam_sources)
), observations AS MATERIALIZED (
 SELECT s.game_id,s.source_id,s.intake_display_source,s.active,s.external_key,d.utc_day,d.egress_region,
  (p.sample->>0)::bigint AS players,(p.sample->>1)::timestamptz AS observed_at,
  date_bin(CASE WHEN v2.key IS NOT NULL THEN interval '1 hour' ELSE interval '30 minutes' END,
   (p.sample->>1)::timestamptz,'2000-01-01 UTC') AS slot
 FROM steam_sources s JOIN game_player_daily d ON d.game_source_id=s.source_id
 CROSS JOIN bounds b CROSS JOIN LATERAL game_player_sample_points(d.samples) p
 LEFT JOIN v2 ON v2.key=p.sample->>3
 WHERE d.utc_day>=b.first_day AND d.utc_day<b.until_day AND d.utc_day<=b.today
  AND (d.egress_region=sqlc.arg(egress)::text OR v2.key IS NOT NULL)
  AND (p.sample->>1)::timestamptz<=transaction_timestamp()
), source_choice AS (
 SELECT DISTINCT ON (game_id) game_id,source_id FROM observations
 ORDER BY game_id,(source_id=intake_display_source) DESC NULLS LAST,active DESC,external_key,source_id
), samples AS (
 SELECT DISTINCT ON (o.game_id,o.slot) o.game_id,o.utc_day,o.players
 FROM observations o JOIN source_choice c USING(game_id,source_id)
 ORDER BY o.game_id,o.slot,o.observed_at DESC,o.egress_region
), per_game_month AS MATERIALIZED (
 SELECT game_id,extract(month FROM utc_day)::integer AS month,count(*) AS samples,count(DISTINCT utc_day) AS days,
  sum(players) AS players,max(players) AS peak FROM samples GROUP BY 1,2
), annual AS MATERIALIZED (
 SELECT game_id,sum(samples) AS samples,sum(days) AS days,max(peak) AS peak,sum(players)/sum(samples) AS average
 FROM per_game_month GROUP BY game_id
), monthly AS (
 SELECT month,count(*) AS games,sum(samples) AS samples,round(avg(players/samples),2) AS average
 FROM per_game_month GROUP BY month
), leaders AS MATERIALIZED (
 (SELECT 'peak' AS board,game_id,samples,days,peak::numeric AS value FROM annual ORDER BY peak DESC,game_id LIMIT 10)
 UNION ALL
 (SELECT 'average',game_id,samples,days,average FROM annual ORDER BY average DESC,game_id LIMIT 10)
), artwork AS MATERIALIZED (
 SELECT game_id,game_public_cover(game_id,sqlc.arg(locale)::text) AS cover
 FROM (SELECT DISTINCT game_id FROM leaders) ranked
), boards AS (
 SELECT board,jsonb_agg(jsonb_build_object('public_id',g.public_id,'slug',g.slug,'localizations',game_published_text(g.id),'cover',a.cover,
  'samples',l.samples,'days',l.days,'value',round(l.value,2)) ORDER BY l.value DESC,l.game_id) AS items
 FROM leaders l JOIN game_channel_public g ON g.id=l.game_id JOIN artwork a ON a.game_id=l.game_id GROUP BY board
)
SELECT jsonb_build_object('games',(SELECT count(*) FROM annual),
 'samples',coalesce((SELECT sum(samples) FROM annual),0),'days',coalesce((SELECT sum(days) FROM annual),0),
 'months',(SELECT jsonb_agg(jsonb_build_object('month',m,'started',make_date(sqlc.arg(report_year)::integer,m,1)<=b.today,
  'games',a.games,'samples',a.samples,'average',a.average) ORDER BY m)
  FROM generate_series(1,12) m LEFT JOIN monthly a ON a.month=m),
 'peak',coalesce((SELECT items FROM boards WHERE board='peak'),'[]'::jsonb),
 'average',coalesce((SELECT items FROM boards WHERE board='average'),'[]'::jsonb))::jsonb AS report
FROM bounds b;

-- name: GamesYearbookChanges :one
WITH events AS MATERIALIZED (
 SELECT e.game_id,e.id,e.code,e.market,e.currency,e.observed_at,e.previous_observed_at,e.before_value,e.after_value,CASE
  WHEN e.currency<>'' THEN 'price'
  WHEN e.code IN ('game_became_free','game_became_paid') THEN 'access'
  WHEN e.code LIKE '%_support_%' THEN 'platform'
  ELSE 'release' END AS category
 FROM game_yearbook_changes(sqlc.arg(egress)::text,make_date(sqlc.arg(report_year)::integer,1,1),
  make_date(sqlc.arg(report_year)::integer+1,1,1)) e(game_id,id,day,code,market,currency,observed_at,previous_observed_at,before_value,after_value)
), matching AS MATERIALIZED (
 SELECT * FROM events WHERE sqlc.arg(category)::text='' OR category=sqlc.arg(category)::text
), picked AS MATERIALIZED (
 SELECT * FROM matching WHERE (observed_at,id)<(sqlc.arg(after_time)::timestamptz,sqlc.arg(after_id)::uuid)
 ORDER BY observed_at DESC,id DESC LIMIT 13
), page AS MATERIALIZED (
 SELECT * FROM picked ORDER BY observed_at DESC,id DESC LIMIT 12
)
SELECT jsonb_build_object('total',(SELECT count(*) FROM matching),
 'games',(SELECT count(DISTINCT game_id) FROM matching),'next',CASE WHEN (SELECT count(*) FROM picked)>12
 THEN (SELECT jsonb_build_object('time',observed_at,'id',id) FROM page ORDER BY observed_at,id LIMIT 1) END,
 'items',coalesce((SELECT jsonb_agg(jsonb_build_object(
  'public_id',g.public_id,'slug',g.slug,'localizations',game_published_text(g.id),'id',e.id,'code',e.code,'category',e.category,
  'market',nullif(e.market,''),'currency',nullif(e.currency,''),'observed_at',e.observed_at,'previous_observed_at',e.previous_observed_at,
  'before',e.before_value,'after',e.after_value) ORDER BY e.observed_at DESC,e.id DESC)
 FROM page e JOIN game_channel_public g ON g.id=e.game_id),'[]'::jsonb))::jsonb AS report;

-- name: GamesYearbookUpdates :many
WITH eligible AS (
 SELECT a.game_id,a.app_id,a.gid,a.article_id,a.published_at,a.language,a.observed_at,a.title,a.url,min(a.published_at) OVER (PARTITION BY a.app_id,a.gid) AS first_at
 FROM game_yearbook_announcements(sqlc.arg(egress)::text) a(game_id,app_id,gid,article_id,published_at,language,observed_at,title,url)

), localized AS (
 SELECT DISTINCT ON (app_id,gid) * FROM eligible
 WHERE first_at>=make_date(sqlc.arg(report_year)::integer,1,1)::timestamp AT TIME ZONE 'UTC'
  AND first_at<make_date(sqlc.arg(report_year)::integer+1,1,1)::timestamp AT TIME ZONE 'UTC'
 ORDER BY app_id,gid,(language=CASE sqlc.arg(locale)::text WHEN 'zh' THEN 6 ELSE 0 END) DESC,observed_at DESC,article_id
), picked AS MATERIALIZED (
 SELECT * FROM localized ORDER BY first_at DESC,gid DESC,app_id DESC LIMIT 12
)
SELECT p.article_id::uuid AS article_id,p.app_id::text AS app_id,p.gid::text AS gid,p.title::text AS title,p.url::text AS url,
 p.language::integer AS language,p.first_at::timestamptz AS published_at,v.summary,
 g.public_id,g.slug,game_published_text(g.id)::jsonb AS localizations
FROM picked p JOIN game_channel_public g ON g.id=p.game_id
JOIN game_steam_events e ON e.id=p.article_id
JOIN game_steam_event_versions v ON (v.event_id,v.body_hash)=(e.id,e.body_hash)
ORDER BY p.first_at DESC,p.gid DESC,p.app_id DESC;

-- name: GamesYearbookAttention :one
WITH annual AS MATERIALIZED (
 SELECT i.game_id,sum(i.detail_views) AS views,sum(i.outbound_clicks) AS clicks
 FROM game_interaction_days i JOIN game_channel_public g ON g.id=i.game_id
 WHERE i.utc_day>=make_date(sqlc.arg(report_year)::integer,1,1)
  AND i.utc_day<make_date(sqlc.arg(report_year)::integer+1,1,1)
  AND i.utc_day<=(transaction_timestamp() AT TIME ZONE 'UTC')::date
 GROUP BY i.game_id
), leaders AS MATERIALIZED (
 (SELECT 'views' AS board,game_id,views AS value FROM annual WHERE views>0 ORDER BY views DESC,game_id LIMIT 10)
 UNION ALL
 (SELECT 'clicks',game_id,clicks FROM annual WHERE clicks>0 ORDER BY clicks DESC,game_id LIMIT 10)
), artwork AS MATERIALIZED (
 SELECT game_id,game_public_cover(game_id,sqlc.arg(locale)::text) AS cover
 FROM (SELECT DISTINCT game_id FROM leaders) ranked
), boards AS (
 SELECT l.board,jsonb_agg(jsonb_build_object('public_id',g.public_id,'slug',g.slug,
  'localizations',game_published_text(g.id),'cover',a.cover,'value',l.value) ORDER BY l.value DESC,l.game_id) AS items
 FROM leaders l JOIN game_channel_public g ON g.id=l.game_id JOIN artwork a ON a.game_id=l.game_id GROUP BY l.board
)
SELECT jsonb_build_object('views',(SELECT sum(views) FROM annual),'clicks',(SELECT sum(clicks) FROM annual),
 'view_leaders',coalesce((SELECT items FROM boards WHERE board='views'),'[]'::jsonb),
 'click_leaders',coalesce((SELECT items FROM boards WHERE board='clicks'),'[]'::jsonb))::jsonb AS report;
