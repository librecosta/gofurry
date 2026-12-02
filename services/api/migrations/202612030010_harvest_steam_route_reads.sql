-- +goose Up
ALTER TABLE game_steam_events ADD COLUMN actual_egress_region text;


-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_quotes(country text, currency text, egress text)
RETURNS TABLE (game_id uuid, game_source_id uuid, locale text, confirmed_at timestamptz, price jsonb)
LANGUAGE sql STABLE AS $$
 WITH current_quotes AS MATERIALIZED (
  SELECT DISTINCT ON (s.id,r.locale) s.game_id,s.id AS game_source_id,r.locale,r.observed_at AS confirmed_at,
    jsonb_build_object('platform','steam','app_id',s.external_key,'locale',r.locale,'store_country',country,
    'egress_region',r.egress_region,'state',r.data->>'state','amounts',r.data->'amounts','confirmed_at',r.observed_at,
    'observed_at',r.observed_at,'observation_id',r.id) AS price
  FROM harvest_v2_steam_prices r JOIN game_sources s ON s.external_key=r.source_key AND s.platform_code='steam' AND s.active
  WHERE r.store_country=country AND r.locale IN ('en','zh-cn')
   AND r.observed_at BETWEEN statement_timestamp()-interval '48 hours' AND statement_timestamp()
   AND (r.data->>'state'='free' OR r.data#>>'{amounts,currency}'=currency)
  ORDER BY s.id,r.locale,r.observed_at DESC,r.id
 )
 SELECT c.* FROM current_quotes c
 UNION ALL
 SELECT l.* FROM game_channel_legacy_quotes(country,currency,egress) l
 WHERE NOT EXISTS (SELECT 1 FROM current_quotes c WHERE (c.game_source_id,c.locale)=(l.game_source_id,l.locale))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_facts(work uuid, preferred uuid, language text, country text, egress text)
RETURNS TABLE (genres text[], systems text[], developers text[], release_state text, release_day date,
 release jsonb) LANGUAGE sql STABLE AS $$
 SELECT coalesce(d.genres,'{}'),coalesce(d.systems,'{}'),coalesce(d.developers,'{}'),
  CASE d.coming_soon WHEN true THEN 'upcoming' WHEN false THEN 'released' ELSE 'unknown' END,
  d.release_day,
  CASE WHEN d.game_source_id IS NOT NULL THEN jsonb_build_object(
   'platform','steam','app_id',d.external_key,'text',d.release_text,'precision',d.precision,'day',d.release_day,
   'store_country',d.store_country,'locale',d.locale,'egress_region',d.egress_region,'observed_at',d.observed_at,'observation_id',d.observation_id) END
 FROM (VALUES (1)) seed(x)
 LEFT JOIN LATERAL (
  SELECT m.*,s.external_key FROM game_channel_steam m JOIN game_sources s ON s.id=m.game_source_id AND s.game_id=work
  WHERE m.game_id=work AND m.section='details'
  ORDER BY (m.game_source_id=preferred) DESC NULLS LAST,s.active DESC,
   (m.store_country=country) DESC,(m.locale=language) DESC,
   EXISTS (SELECT 1 FROM game_source_metadata native WHERE native.game_source_id=m.game_source_id
    AND (native.locale,native.store_country,native.egress_region,native.section)=(m.locale,m.store_country,m.egress_region,m.section)
    AND native.epoch IS NULL) DESC,(m.egress_region=egress) DESC,m.observed_at DESC,m.game_source_id,m.locale,m.store_country,m.egress_region LIMIT 1
 ) d ON true
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION is_harvest_v2_steam_binding(binding text) RETURNS boolean
LANGUAGE sql STABLE AS $$
 SELECT EXISTS (
  SELECT 1 FROM collection_bindings b JOIN collection_sources s ON s.id=b.source_id
  WHERE b.id=CASE WHEN binding ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN binding::uuid END
    AND s.namespace='harvest-v2' AND s.provider='steam'
 )
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_player_sample_points(points jsonb) RETURNS TABLE(slot integer, sample jsonb)
LANGUAGE sql IMMUTABLE AS $$
 SELECT point.key::integer,point.value FROM jsonb_each(points) point
$$;
-- +goose StatementEnd

-- +goose Down
ALTER TABLE game_steam_events DROP COLUMN actual_egress_region;


-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_quotes(country text, currency text, egress text)
RETURNS TABLE (game_id uuid, game_source_id uuid, locale text, confirmed_at timestamptz, price jsonb)
LANGUAGE sql STABLE AS $$
 WITH current_quotes AS MATERIALIZED (
  SELECT DISTINCT ON (s.id,r.locale) s.game_id,s.id AS game_source_id,r.locale,r.observed_at AS confirmed_at,
    jsonb_build_object('platform','steam','app_id',s.external_key,'locale',r.locale,'store_country',country,
    'egress_region',egress,'state',r.data->>'state','amounts',r.data->'amounts','confirmed_at',r.observed_at,
    'observed_at',r.observed_at,'observation_id',r.id) AS price
  FROM harvest_v2_steam_prices r JOIN game_sources s ON s.external_key=r.source_key AND s.platform_code='steam' AND s.active
  WHERE r.store_country=country AND r.egress_region=egress AND r.locale IN ('en','zh-cn')
   AND r.observed_at BETWEEN statement_timestamp()-interval '48 hours' AND statement_timestamp()
   AND (r.data->>'state'='free' OR r.data#>>'{amounts,currency}'=currency)
  ORDER BY s.id,r.locale,r.observed_at DESC,r.id
 )
 SELECT c.* FROM current_quotes c
 UNION ALL
 SELECT l.* FROM game_channel_legacy_quotes(country,currency,egress) l
 WHERE NOT EXISTS (SELECT 1 FROM current_quotes c WHERE (c.game_source_id,c.locale)=(l.game_source_id,l.locale))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_facts(work uuid, preferred uuid, language text, country text, egress text)
RETURNS TABLE (genres text[], systems text[], developers text[], release_state text, release_day date,
 release jsonb) LANGUAGE sql STABLE AS $$
 SELECT coalesce(d.genres,'{}'),coalesce(d.systems,'{}'),coalesce(d.developers,'{}'),
  CASE d.coming_soon WHEN true THEN 'upcoming' WHEN false THEN 'released' ELSE 'unknown' END,
  d.release_day,
  CASE WHEN d.game_source_id IS NOT NULL THEN jsonb_build_object(
   'platform','steam','app_id',d.external_key,'text',d.release_text,'precision',d.precision,'day',d.release_day,
   'store_country',d.store_country,'locale',d.locale,'observed_at',d.observed_at,'observation_id',d.observation_id) END
 FROM (VALUES (1)) seed(x)
 LEFT JOIN LATERAL (
  SELECT m.*,s.external_key FROM game_channel_steam m JOIN game_sources s ON s.id=m.game_source_id AND s.game_id=work
  WHERE m.game_id=work AND m.section='details'
  ORDER BY (m.game_source_id=preferred) DESC NULLS LAST,s.active DESC,
   (m.egress_region=egress AND m.store_country=country) DESC,(m.locale=language) DESC,m.observed_at DESC,m.game_source_id,m.locale,m.store_country,m.egress_region LIMIT 1
 ) d ON true
$$;
-- +goose StatementEnd

DROP FUNCTION is_harvest_v2_steam_binding(text);
DROP FUNCTION game_player_sample_points(jsonb);
