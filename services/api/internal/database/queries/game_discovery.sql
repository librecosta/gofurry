-- name: GameInteractionChannelAllowed :one
SELECT EXISTS (
 SELECT 1 FROM game_channel_public g JOIN game_sources s ON s.game_id=g.id
 WHERE g.public_id=sqlc.arg(public_id) AND s.id=sqlc.arg(channel_id)::uuid
  AND s.active AND NOT s.delisted AND s.source_url<>''
)::boolean;

-- name: CountGameInteraction :execrows
WITH visible AS (
 SELECT g.id FROM game_channel_public g
 WHERE g.public_id=sqlc.arg(public_id) AND (sqlc.arg(outbound)::integer=0 OR EXISTS (
  SELECT 1 FROM game_sources s WHERE s.id=sqlc.narg(channel_id)::uuid AND s.game_id=g.id
   AND s.active AND NOT s.delisted AND s.source_url<>''
 )) FOR SHARE OF g
)
INSERT INTO game_interaction_days (game_id,utc_day,detail_views,outbound_clicks)
SELECT id,sqlc.arg(utc_day)::date,sqlc.arg(detail)::integer,sqlc.arg(outbound)::integer FROM visible
ON CONFLICT (game_id,utc_day) DO UPDATE SET detail_views=game_interaction_days.detail_views+excluded.detail_views,
 outbound_clicks=game_interaction_days.outbound_clicks+excluded.outbound_clicks
WHERE game_interaction_days.detail_views<1000000000 AND game_interaction_days.outbound_clicks<1000000000;

-- name: RandomPublicGame :one
WITH candidate AS MATERIALIZED (
 SELECT g.* FROM game_channel_public g
 ORDER BY (g.public_id=sqlc.arg(exclude_id)::text),random() LIMIT 1
)
SELECT (game_channel_card(g.id,g.public_id,g.slug,g.first_published_at,sqlc.arg(locale)::text,
 f.genres,f.systems,f.release_state,f.release,NULL) || jsonb_build_object('free_distribution',game_free_distribution(g.id)))::jsonb AS card
FROM candidate g CROSS JOIN LATERAL game_channel_facts(g.id,g.intake_display_source,
 sqlc.arg(language)::text,sqlc.arg(country)::text,sqlc.arg(egress)::text)
 f(genres,systems,developers,release_state,release_day,release);

-- name: GamePlayerRankings :many
WITH settings AS (
 SELECT sqlc.arg(as_of)::timestamptz AS at,sqlc.arg(rank_by)::text AS mode,
  (sqlc.arg(as_of)::timestamptz AT TIME ZONE 'UTC')::date AS today
), sources AS MATERIALIZED (
 SELECT g.id AS work,g.public_id,g.intake_display_source,s.id,s.external_key
 FROM game_channel_public g JOIN game_sources s ON s.game_id=g.id AND s.platform_code='steam' AND s.active
 WHERE NOT game_steam_demo(s.id)
   AND g.first_published_at<=sqlc.arg(as_of)
), v2_bindings AS MATERIALIZED (
 SELECT b.id::text AS id FROM collection_bindings b JOIN collection_sources s ON s.id=b.source_id
 WHERE s.namespace='harvest-v2' AND s.provider='steam'
), hourly AS (
 SELECT DISTINCT ON (d.game_source_id,sample_slot) d.game_source_id,d.utc_day,
  date_bin(CASE WHEN v2.id IS NOT NULL THEN interval '1 hour' ELSE interval '30 minutes' END,
   (p.sample->>1)::timestamptz,'2000-01-01 UTC') AS sample_slot,
  (p.sample->>0)::bigint AS players,(p.sample->>1)::timestamptz AS observed_at
 FROM sources s JOIN game_player_daily d ON d.game_source_id=s.id
 CROSS JOIN settings f CROSS JOIN LATERAL game_player_sample_points(d.samples) p(slot,sample)
 LEFT JOIN v2_bindings v2 ON v2.id=p.sample->>3
 WHERE d.utc_day BETWEEN f.today-29 AND f.today AND (p.sample->>1)::timestamptz<=f.at
  AND (d.egress_region=sqlc.arg(egress)::text OR v2.id IS NOT NULL)
 ORDER BY d.game_source_id,sample_slot,observed_at DESC,d.egress_region
), samples AS (
 SELECT game_source_id,count(*)::integer AS sample_count,max(players)::bigint AS peak,
  coalesce(max(players) FILTER (WHERE observed_at>sqlc.arg(as_of)::timestamptz-interval '24 hours'),-1)::bigint AS peak_day,
  round(avg(players)*100)::bigint AS average_cents
 FROM hourly GROUP BY game_source_id
), latest AS (
 SELECT DISTINCT ON (game_source_id) game_source_id,players,observed_at
 FROM hourly ORDER BY game_source_id,observed_at DESC,utc_day DESC,sample_slot DESC
), ranked_source AS (
 SELECT DISTINCT ON (s.work) s.work,s.public_id,s.external_key,a.sample_count,a.peak,a.peak_day,a.average_cents,
  l.players,l.observed_at
 FROM sources s JOIN samples a ON a.game_source_id=s.id JOIN latest l ON l.game_source_id=s.id
 CROSS JOIN settings f
 WHERE (f.mode<>'latest' OR l.observed_at>=f.at-interval '48 hours') AND (f.mode<>'peak_24h' OR a.peak_day>=0)
 ORDER BY s.work,(s.id=s.intake_display_source) DESC NULLS LAST,s.external_key
), ranked AS (
 SELECT r.*,-(CASE f.mode WHEN 'latest' THEN r.players WHEN 'peak_24h' THEN r.peak_day WHEN 'peak_30d' THEN r.peak ELSE r.average_cents END)::bigint AS ordering
 FROM ranked_source r CROSS JOIN settings f
), picked AS MATERIALIZED (
 SELECT * FROM ranked WHERE sqlc.arg(after_id)::text='' OR (ordering,public_id)>(sqlc.arg(after_ordering)::bigint,sqlc.arg(after_id)::text)
 ORDER BY ordering,public_id LIMIT sqlc.arg(take_rows)::integer
)
SELECT g.public_id,g.slug,p.ordering::bigint AS ordering,game_published_text(g.id)::jsonb AS localizations,
 game_public_cover(g.id,sqlc.arg(locale)::text)::jsonb AS cover,
 p.external_key,p.sample_count,p.peak,p.peak_day,p.average_cents,p.players,p.observed_at
FROM picked p JOIN game_channel_public g ON g.id=p.work ORDER BY p.ordering,g.public_id;

-- name: GameMarketRankings :many
WITH settings AS (
 SELECT sqlc.arg(as_of)::timestamptz AS at,sqlc.arg(rank_by)::text AS mode,sqlc.arg(country)::text AS country,
  sqlc.arg(currency)::text AS currency,sqlc.arg(egress)::text AS egress
), quotes AS MATERIALIZED (
 SELECT q.game_id,q.game_source_id,q.confirmed_at,q.price,q.final,q.discount FROM settings f
 CROSS JOIN LATERAL game_market_quotes(f.country,f.currency,f.egress,sqlc.arg(language)::text,f.at)
 q(game_id,game_source_id,confirmed_at,price,final,discount)
), chosen AS (
 -- Each price has 101 possible discount values. Keep the compound sort
 -- in the existing integer cursor, with public_id as the final tie-breaker.
 SELECT DISTINCT ON (g.id) g.id,g.public_id,q.game_source_id,q.price,q.final,
  (CASE f.mode WHEN 'discount' THEN -q.discount::bigint WHEN 'budget' THEN q.final*101 - CASE WHEN game_quote_discounted(q.price) THEN q.discount ELSE 0 END ELSE -q.final END)::bigint AS ordering
 FROM quotes q JOIN game_channel_public g ON g.id=q.game_id CROSS JOIN settings f
 WHERE g.first_published_at<=f.at AND CASE f.mode
  WHEN 'discount' THEN game_quote_discounted(q.price)
  WHEN 'budget' THEN q.final>0 AND q.final<=sqlc.arg(max_price)::bigint AND NOT game_free_distribution(g.id)
   AND NOT EXISTS (SELECT 1 FROM quotes free WHERE free.game_id=g.id AND free.price->>'state'='free')
  ELSE q.final>0 END
 ORDER BY g.id,ordering,q.confirmed_at DESC,q.game_source_id
), picked AS MATERIALIZED (
 SELECT * FROM chosen
 WHERE (sqlc.arg(rank_by)::text<>'budget' OR final>sqlc.arg(min_price)::bigint)
  AND (sqlc.arg(after_id)::text='' OR (ordering,public_id)>(sqlc.arg(after_ordering)::bigint,sqlc.arg(after_id)::text))
 ORDER BY ordering,public_id LIMIT sqlc.arg(take_rows)::integer
)
SELECT g.public_id,g.slug,p.ordering::bigint AS ordering,game_published_text(g.id)::jsonb AS localizations,
 game_public_cover(g.id,sqlc.arg(locale)::text)::jsonb AS cover,p.price::jsonb AS price,
 coalesce(h.minimum,-1)::bigint AS minimum,coalesce(h.from_day::text,'')::text AS from_day,
 coalesce(h.through_day::text,'')::text AS through_day
FROM picked p JOIN game_channel_public g ON g.id=p.id CROSS JOIN settings f
LEFT JOIN LATERAL (
 SELECT min(o.final) AS minimum,min(o.utc_day) AS from_day,max(o.utc_day) AS through_day
 FROM game_price_observations o
 LEFT JOIN collection_bindings b ON b.id=o.binding_id
 LEFT JOIN collection_sources src ON src.id=b.source_id AND src.namespace='harvest-v2' AND src.provider='steam'
 WHERE o.game_source_id=p.game_source_id AND o.store_country=f.country AND o.currency=f.currency
  AND o.state IN ('priced','zero_price') AND o.observed_at<=f.at
  AND o.utc_day BETWEEN (f.at AT TIME ZONE 'UTC')::date-364 AND (f.at AT TIME ZONE 'UTC')::date
  AND (o.egress_region=f.egress OR src.id IS NOT NULL)
) h ON true
ORDER BY p.ordering,g.public_id;
