-- name: PlayerChartProjection :one
-- Position is the 1-based array ordinal. An oversized board uses direct SQL
-- pagination rather than caching a prefix or creating per-search cache keys.
WITH entries AS (
 SELECT * FROM player_chart(sqlc.arg(chart)::text,sqlc.arg(as_of)::timestamptz,sqlc.arg(egress)::text)
  p(public_id,position,metrics) ORDER BY position LIMIT 2049
)
SELECT CASE WHEN count(*)>2048 THEN 'null'::jsonb
 ELSE coalesce(jsonb_agg(jsonb_build_array(e.public_id,e.metrics) ORDER BY e.position),'[]') END::jsonb AS board
FROM entries e;

-- name: GameChart :many
-- Resolve public visibility before selecting a source, scoring or numbering.
WITH settings AS (
 SELECT sqlc.arg(chart)::text AS kind,sqlc.arg(as_of)::timestamptz AS at,
  (sqlc.arg(as_of)::timestamptz AT TIME ZONE 'UTC')::date AS today
), eligible AS MATERIALIZED (
 SELECT g.id,g.public_id,g.slug,g.intake_display_source FROM game_channel_public g
 WHERE g.first_published_at<=sqlc.arg(as_of)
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
), scores AS (
 SELECT game_id AS id,discount AS score,jsonb_build_object('quote',price) AS metrics FROM deals
 UNION ALL SELECT id,release_day-date '1970-01-01',
  jsonb_build_object('released',release_day,'free',game_free_distribution(id)) FROM releases
), players AS (
 SELECT a.value->>0 AS public_id,a.idx AS position,a.value->1 AS metrics
 FROM jsonb_array_elements(sqlc.arg(board)::jsonb) WITH ORDINALITY a(value,idx)
 UNION ALL
 SELECT * FROM player_chart(sqlc.arg(chart)::text,sqlc.arg(as_of)::timestamptz,sqlc.arg(egress)::text)
  p(public_id,position,metrics) WHERE sqlc.arg(direct)::boolean
), numbered AS (
 SELECT e.id,e.public_id,e.slug,s.metrics,row_number() OVER (ORDER BY s.score DESC,e.public_id) AS position
 FROM scores s JOIN eligible e ON e.id=s.id
 UNION ALL
 SELECT e.id,e.public_id,e.slug,p.metrics,p.position FROM players p JOIN eligible e ON e.public_id=p.public_id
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
 r.metrics::jsonb AS metrics
FROM (SELECT count(*) AS total FROM matches) totals LEFT JOIN page_rows r ON true
ORDER BY r.position;
