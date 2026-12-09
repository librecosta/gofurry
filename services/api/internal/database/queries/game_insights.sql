-- name: SaveGamePriceObservations :exec
SELECT save_game_price_observations(sqlc.arg(generation)::uuid,sqlc.narg(source_id)::uuid,sqlc.arg(scope_key)::text);

-- name: GameInsightSources :many
SELECT s.id,s.external_key FROM game_channel_public g JOIN game_sources s ON s.game_id=g.id AND s.platform_code='steam'
WHERE g.public_id=$1 AND s.active AND NOT s.demo
 AND NOT EXISTS (SELECT 1 FROM game_source_metadata m WHERE m.game_source_id=s.id AND m.section='details' AND m.payload->>'type'='demo')
ORDER BY (s.id=g.intake_display_source) DESC NULLS LAST,s.active DESC,s.external_key LIMIT 16;

-- name: GamePlayerDays :many
WITH hourly AS (
 SELECT DISTINCT ON (sample_slot) d.utc_day,
  date_bin(CASE WHEN is_harvest_v2_steam_binding(p.sample->>3) THEN interval '1 hour' ELSE interval '30 minutes' END,
   (p.sample->>1)::timestamptz,'2000-01-01 UTC') AS sample_slot,
  (p.sample->>0)::bigint AS players,(p.sample->>1)::timestamptz AS observed_at
 FROM game_player_daily d CROSS JOIN LATERAL game_player_sample_points(d.samples) p(slot,sample)
 WHERE d.game_source_id=sqlc.arg(source_id)::uuid
  AND (d.egress_region=sqlc.arg(egress)::text OR is_harvest_v2_steam_binding(p.sample->>3))
  AND d.utc_day BETWEEN ((transaction_timestamp() AT TIME ZONE 'UTC')::date+1-sqlc.arg(days)::integer)
   AND (transaction_timestamp() AT TIME ZONE 'UTC')::date AND (p.sample->>1)::timestamptz<=transaction_timestamp()
 ORDER BY sample_slot,observed_at DESC,d.egress_region
)
SELECT utc_day::text AS day,count(*)::integer AS samples,max(players)::bigint AS maximum,
 sum(players)::bigint AS total,round(avg(players),2)::double precision AS average,
 (array_agg(players ORDER BY observed_at DESC,sample_slot DESC))[1]::bigint AS latest,
 max(observed_at)::timestamptz AS observed_at
FROM hourly GROUP BY utc_day ORDER BY utc_day LIMIT 365;

-- name: GamePriceSeries :many
WITH bounds AS (
 SELECT (transaction_timestamp() AT TIME ZONE 'UTC')::date AS last_day,
  (transaction_timestamp() AT TIME ZONE 'UTC')::date+1-sqlc.arg(days)::integer AS first_day
), market AS NOT MATERIALIZED (
 SELECT p.* FROM game_price_observations p
 WHERE p.game_source_id=sqlc.arg(source_id)::uuid AND (p.egress_region=sqlc.arg(egress)::text OR is_harvest_v2_steam_binding(p.binding_id::text)) AND p.store_country=sqlc.arg(country)::text
  AND p.currency=sqlc.arg(currency)::text AND p.observed_at<=transaction_timestamp()
), language AS MATERIALIZED (
 SELECT coalesce(
  (SELECT p.locale FROM market p WHERE p.locale=sqlc.arg(locale)::text LIMIT 1),
  (SELECT p.locale FROM market p LIMIT 1)) AS locale
), scoped AS NOT MATERIALIZED (
 SELECT m.* FROM market m JOIN language l USING(locale)
), eligible AS (
 SELECT p.* FROM scoped p,bounds WHERE p.utc_day BETWEEN first_day AND last_day
 UNION ALL
 (SELECT p.* FROM scoped p,bounds WHERE p.utc_day<first_day ORDER BY p.utc_day DESC,p.observed_at DESC,p.observation_id DESC LIMIT 1)
), points AS (
 SELECT p.*,lag(jsonb_build_object('state',state,'original',original,'final',final,'discount_percent',discount)) OVER (PARTITION BY binding_id ORDER BY observed_at,observation_id) AS previous,
  row_number() OVER (PARTITION BY utc_day ORDER BY observed_at DESC,observation_id DESC) AS last_in_day
 FROM eligible p
), flags AS (
 SELECT p.*,last_in_day=1 AS daily,previous IS NOT NULL AND previous<>jsonb_build_object('state',state,'original',original,'final',final,'discount_percent',discount) AS changed
 FROM points p,bounds WHERE utc_day>=first_day
), capped AS (
 SELECT *,count(*) FILTER (WHERE changed) OVER (ORDER BY observed_at DESC,observation_id DESC) AS change_rank
 FROM flags
)
SELECT utc_day::text AS day,observed_at,observation_id,state,original,final,discount,locale,previous::jsonb AS previous,daily::boolean AS daily,
 (changed AND change_rank<=60)::boolean AS changed
FROM capped WHERE daily OR (changed AND change_rank<=60)
ORDER BY observed_at DESC,observation_id DESC;

-- name: GameInsightCoverage :one
WITH days AS (
 SELECT d.utc_day FROM game_player_daily d
 WHERE d.game_source_id=sqlc.arg(source_id)::uuid AND (d.egress_region=sqlc.arg(egress)::text OR EXISTS (SELECT 1 FROM jsonb_each(d.samples) p WHERE is_harvest_v2_steam_binding(p.value->>3)))
  AND d.utc_day BETWEEN (transaction_timestamp() AT TIME ZONE 'UTC')::date-364 AND (transaction_timestamp() AT TIME ZONE 'UTC')::date-30
 UNION ALL
 SELECT p.utc_day FROM game_price_observations p
 WHERE p.game_source_id=sqlc.arg(source_id)::uuid AND (p.egress_region=sqlc.arg(egress)::text OR is_harvest_v2_steam_binding(p.binding_id::text))
  AND p.store_country=sqlc.arg(country)::text AND p.currency=sqlc.arg(currency)::text
  AND p.utc_day BETWEEN (transaction_timestamp() AT TIME ZONE 'UTC')::date-364 AND (transaction_timestamp() AT TIME ZONE 'UTC')::date-30
)
SELECT coalesce(bool_or(utc_day>=(transaction_timestamp() AT TIME ZONE 'UTC')::date-89),false)::boolean AS show_ninety,
 coalesce(bool_or(utc_day<(transaction_timestamp() AT TIME ZONE 'UTC')::date-89),false)::boolean AS show_year
FROM days;

-- name: GameProfileNews :many
WITH work AS MATERIALIZED (
 SELECT id FROM game_channel_public WHERE public_id=sqlc.arg(public_id)::text
), sources AS MATERIALIZED (
 SELECT s.id,s.external_key FROM game_sources s JOIN work w ON w.id=s.game_id
 WHERE s.platform_code='steam' AND (sqlc.arg(app_id)::text='' OR s.external_key=sqlc.arg(app_id)::text)
 ORDER BY s.active DESC,s.external_key LIMIT 16
), events AS MATERIALIZED (
 SELECT DISTINCT ON (s.external_key,e.announcement_gid) s.external_key AS app_id,e.announcement_gid AS gid,
  e.published_at,e.headline AS title,e.metadata->>'url' AS url,coalesce(e.metadata->>'cover_url','') AS cover,
  e.id AS article_id,e.language, e.hidden OR NOT e.eligible AS suppressed,v.summary
 FROM sources s JOIN game_steam_events e ON e.game_source_id=s.id
 JOIN game_sources active ON active.id=s.id AND active.active
 JOIN game_steam_event_versions v ON v.event_id=e.id AND v.body_hash=e.body_hash
 WHERE (e.namespace='harvest-v2' OR e.egress_region=sqlc.arg(egress)::text) AND e.language IN (0,6) AND e.published_at<=transaction_timestamp()
 ORDER BY s.external_key,e.announcement_gid,
   (e.language=CASE sqlc.arg(locale)::text WHEN 'zh' THEN 6 ELSE 0 END) DESC,e.observed_at DESC,e.id
)
SELECT app_id,gid,published_at,title::text AS title,url::text AS url,cover::text AS cover,article_id,language::integer,summary::text FROM events
WHERE NOT suppressed AND url<>'' AND
 (published_at,gid,app_id)<(sqlc.arg(after_time)::timestamptz,sqlc.arg(after_gid)::text,sqlc.arg(after_app)::text)
ORDER BY published_at DESC,gid DESC,app_id DESC LIMIT sqlc.arg(take_rows)::integer;

-- name: RelatedGameProfiles :many
WITH subject AS MATERIALIZED (
 SELECT id,game_taxonomy_codes(published_information) AS codes,published_information
 FROM game_channel_public WHERE public_id=sqlc.arg(public_id)::text
), subject_weights AS MATERIALIZED (
 SELECT w.code,w.weight FROM subject s CROSS JOIN LATERAL game_taxonomy_weights(s.published_information) w(code,weight)
), picked AS MATERIALIZED (
 SELECT g.id,g.public_id,g.slug,g.published_information,similarity.overlap::numeric /
  ((SELECT sum(weight) FROM subject_weights)+similarity.total-similarity.overlap) AS score
 FROM subject s JOIN game_channel_public g ON g.id<>s.id AND game_taxonomy_codes(g.published_information) && s.codes
 CROSS JOIN LATERAL (
  SELECT sum(w.weight) AS total,sum(least(w.weight,sw.weight)) FILTER (WHERE sw.code IS NOT NULL) AS overlap
  FROM game_taxonomy_weights(g.published_information) w LEFT JOIN subject_weights sw USING (code)
 ) similarity
 WHERE similarity.overlap>0
 ORDER BY score DESC,g.public_id LIMIT 6
)
SELECT g.public_id,g.slug,game_published_text(g.id)::jsonb AS localizations,
 game_public_cover(g.id,sqlc.arg(locale)::text)::jsonb AS cover,
 game_taxonomy_labels(g.published_information,sqlc.arg(locale)::text)::jsonb AS taxonomy
FROM picked g ORDER BY g.score DESC,g.public_id;

-- name: ProfilePriceMinimums :many
SELECT o.game_source_id,o.store_country,o.currency,min(o.final)::bigint AS minimum,
 min(o.utc_day)::text AS from_day,max(o.utc_day)::text AS through_day
FROM game_channel_public g JOIN game_sources s ON s.game_id=g.id AND s.active AND NOT s.demo AND NOT s.delisted AND s.platform_code='steam'
JOIN game_price_observations o ON o.game_source_id=s.id
LEFT JOIN collection_bindings b ON b.id=o.binding_id
LEFT JOIN collection_sources src ON src.id=b.source_id AND src.namespace='harvest-v2' AND src.provider='steam'
WHERE g.public_id=sqlc.arg(public_id) AND o.state IN ('priced','zero_price') AND o.final IS NOT NULL
 AND o.observed_at<=transaction_timestamp()
 AND o.utc_day BETWEEN (transaction_timestamp() AT TIME ZONE 'UTC')::date-364 AND (transaction_timestamp() AT TIME ZONE 'UTC')::date
 AND (o.egress_region=sqlc.arg(egress) OR src.id IS NOT NULL)
GROUP BY o.game_source_id,o.store_country,o.currency;

-- name: PublicGameIdentity :one
SELECT ((transaction_timestamp() AT TIME ZONE 'UTC')::date)::text AS today
FROM game_channel_public WHERE public_id=$1;
