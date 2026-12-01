-- +goose Up
CREATE OR REPLACE VIEW harvest_v2_steam_prices AS
SELECT r.id,r.source_key,r.condition_key,r.content_hash,r.observed_at,lower(r.egress_region) AS egress_region,
 CASE r.condition_key::jsonb->>'language' WHEN 'english' THEN 'en' WHEN 'schinese' THEN 'zh-cn'
  ELSE r.condition_key::jsonb->>'language' END AS locale,
 lower(r.condition_key::jsonb->>'market') AS store_country,r.data
FROM harvest_v2_result_current r
WHERE r.provider='steam' AND r.section='price'
 AND r.data->>'app_id'=r.source_key AND r.data->>'tier'='observed_storefront'
 AND r.data->>'source_url'='https://store.steampowered.com/api/appdetails'
 AND r.data->>'state' IN ('free','priced','zero_price');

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

-- +goose Down
DO $$ BEGIN RAISE EXCEPTION 'Harvest V2 Steam reads require a forward repair or a verified restore'; END $$;
