-- name: GameChart :many
-- Resolve public visibility before selecting a source, scoring or numbering.
WITH settings AS (
 SELECT sqlc.arg(chart)::text AS kind,sqlc.arg(as_of)::timestamptz AS at,
  (sqlc.arg(as_of)::timestamptz AT TIME ZONE 'UTC')::date AS today
), eligible AS MATERIALIZED (
 SELECT g.id,g.public_id,g.slug,g.intake_display_source FROM game_channel_public g
 WHERE g.first_published_at<=sqlc.arg(as_of)
), sources AS MATERIALIZED (
 SELECT g.id AS work,s.id AS source_id,s.external_key,s.id=g.intake_display_source AS preferred
 FROM eligible g JOIN game_sources s ON s.game_id=g.id AND s.active AND s.platform_code='steam'
 WHERE sqlc.arg(chart)::text IN ('players','rising') AND NOT game_steam_demo(s.id)
), v2 AS MATERIALIZED (
 SELECT b.id::text AS binding FROM collection_bindings b JOIN collection_sources c ON c.id=b.source_id
 WHERE c.namespace='harvest-v2' AND c.provider='steam'
), points AS (
 -- Preserve the historical half-hour slots for the existing 30-day observation average.
 -- For growth each UTC hour carries at most one vote, regardless of route or cadence.
 SELECT DISTINCT ON (d.game_source_id,slot_at) d.game_source_id AS source_id,d.utc_day,
  date_bin(CASE WHEN f.kind='rising' OR v.binding IS NOT NULL THEN interval '1 hour' ELSE interval '30 minutes' END,
   (p.sample->>1)::timestamptz,'2000-01-01 UTC') AS slot_at,
  (p.sample->>0)::bigint AS players,(p.sample->>1)::timestamptz AS observed_at
 FROM sources s JOIN game_player_daily d ON d.game_source_id=s.source_id CROSS JOIN settings f
 CROSS JOIN LATERAL game_player_sample_points(d.samples) p(slot,sample)
 LEFT JOIN v2 v ON v.binding=p.sample->>3
 WHERE d.utc_day BETWEEN f.today-CASE f.kind WHEN 'rising' THEN 14 ELSE 29 END AND f.today
  AND (f.kind<>'rising' OR d.utc_day<f.today)
  AND ((p.sample->>1)::timestamptz AT TIME ZONE 'UTC')::date=d.utc_day
  AND (p.sample->>1)::timestamptz<=f.at AND (d.egress_region=sqlc.arg(egress)::text OR v.binding IS NOT NULL)
 ORDER BY d.game_source_id,slot_at,observed_at DESC,d.egress_region,p.slot DESC
), peaks AS (
 SELECT source_id,max(players) FILTER (WHERE observed_at>sqlc.arg(as_of)::timestamptz-interval '24 hours') AS peak,
  round(avg(players),2) AS mean FROM points WHERE sqlc.arg(chart)::text='players' GROUP BY source_id
), daily AS (
 SELECT source_id,utc_day,avg(players) AS mean FROM points WHERE sqlc.arg(chart)::text='rising'
 GROUP BY source_id,utc_day
 HAVING count(*)>=12 AND count(DISTINCT (extract(hour FROM slot_at AT TIME ZONE 'UTC')::int/6))=4
), paired AS (
 -- In a 14-day window each weekday occurs exactly twice. Only the later day can have a prior.
 SELECT source_id,mean,lag(mean) OVER (PARTITION BY source_id,extract(isodow FROM utc_day) ORDER BY utc_day) AS prior
 FROM daily
), pairs AS (
 SELECT source_id,avg(mean) AS recent,avg(prior) AS previous
 FROM paired WHERE prior IS NOT NULL GROUP BY source_id HAVING count(*)>=5
), growth AS MATERIALIZED (
 SELECT p.source_id,p.recent,p.previous,(p.recent-p.previous)/p.previous AS rate
 FROM pairs p WHERE p.previous>=5 AND p.recent>=10 AND p.recent-p.previous>=5
), measured AS (
 SELECT DISTINCT ON (s.work) s.work AS id,coalesce(g.rate,h.peak) AS score,g.recent-g.previous AS gain,
  CASE WHEN h.peak IS NOT NULL THEN jsonb_build_object('peak',h.peak,'average',h.mean)
   ELSE jsonb_build_object('previous',g.previous,'recent',g.recent,'growth',g.rate*100) END AS metrics,
  g.source_id AS trend_source
 FROM sources s LEFT JOIN peaks h ON h.source_id=s.source_id LEFT JOIN growth g ON g.source_id=s.source_id
 WHERE h.peak IS NOT NULL OR g.source_id IS NOT NULL
 ORDER BY s.work,s.preferred DESC NULLS LAST,s.external_key,s.source_id
), quotes AS MATERIALIZED (
 SELECT q.game_id,q.game_source_id,q.price,q.discount,q.confirmed_at FROM settings f
 CROSS JOIN LATERAL game_market_quotes(sqlc.arg(store)::text,sqlc.arg(currency)::text,sqlc.arg(egress)::text,
   sqlc.arg(language)::text,f.at) q(game_id,game_source_id,confirmed_at,price,final,discount)
 JOIN eligible e ON e.id=q.game_id WHERE sqlc.arg(chart)::text='discount'
), deals AS (
 SELECT DISTINCT ON (q.game_id) q.game_id,q.discount,q.price FROM quotes q
 WHERE game_quote_discounted(q.price) AND NOT game_free_distribution(q.game_id)
  AND NOT EXISTS (SELECT 1 FROM quotes x WHERE x.game_id=q.game_id AND x.price->>'state'='free')
  AND (q.discount=100)=(q.price->>'state'='zero_price')
 ORDER BY q.game_id,q.discount DESC,q.confirmed_at DESC,q.game_source_id
), releases AS (
 SELECT g.id,r.release_day FROM eligible g CROSS JOIN settings f
 CROSS JOIN LATERAL game_channel_facts(g.id,g.intake_display_source,sqlc.arg(language)::text,
  sqlc.arg(country)::text,sqlc.arg(egress)::text) r(genres,systems,developers,release_state,release_day,release)
 WHERE sqlc.arg(chart)::text='released' AND r.release_state='released' AND r.release->>'precision'='day' AND r.release_day<=f.today
), scores AS MATERIALIZED (
 SELECT * FROM measured
 UNION ALL SELECT game_id,discount,NULL,jsonb_build_object('quote',price),NULL FROM deals
 UNION ALL SELECT id,release_day-date '1970-01-01',NULL,
  jsonb_build_object('released',release_day,'free',game_free_distribution(id)),NULL FROM releases
), numbered AS (
 SELECT e.*,s.metrics,s.trend_source,row_number() OVER (ORDER BY s.score DESC,s.gain DESC,e.public_id) AS position
 FROM scores s JOIN eligible e ON e.id=s.id
), matches AS MATERIALIZED (
 SELECT n.* FROM numbered n WHERE sqlc.arg(keyword)::text='' OR EXISTS (
  SELECT 1 FROM game_channel_locales t WHERE t.game_id=n.id AND strpos(normalize(lower(t.name),NFKC),sqlc.arg(keyword))>0)
), page_rows AS (
 SELECT * FROM matches ORDER BY position LIMIT sqlc.arg(page_size)::integer OFFSET sqlc.arg(skip_rows)::integer
)
SELECT totals.total::bigint AS total,coalesce(r.position,0)::bigint AS position,
 coalesce(r.public_id,'')::text AS public_id,coalesce(r.slug,'')::text AS slug,
 CASE WHEN r.id IS NOT NULL THEN game_published_text(r.id) END::jsonb AS localizations,
 CASE WHEN r.id IS NOT NULL THEN game_public_cover(r.id,sqlc.arg(locale)::text) END::jsonb AS cover,
 (r.metrics || CASE WHEN r.trend_source IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('trend',(
  SELECT jsonb_agg(d.mean ORDER BY i.n) FROM generate_series(1,7) i(n)
  LEFT JOIN daily d ON d.source_id=r.trend_source AND d.utc_day=f.today-8+i.n
 )) END)::jsonb AS metrics
FROM (SELECT count(*) AS total FROM matches) totals CROSS JOIN settings f LEFT JOIN page_rows r ON true
ORDER BY r.position;
