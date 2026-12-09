-- +goose Up
ALTER TABLE harvest_first_collection DROP COLUMN expires_at, ADD COLUMN failed_reason text;
ALTER TABLE managed_game_images ADD COLUMN deletion_pending boolean NOT NULL DEFAULT false;
ALTER TABLE promotion_images ADD COLUMN deletion_pending boolean NOT NULL DEFAULT false;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_quotes(country text, currency text, egress text)
RETURNS TABLE (game_id uuid, game_source_id uuid, locale text, confirmed_at timestamptz, price jsonb)
LANGUAGE sql STABLE AS $$
 SELECT DISTINCT ON (s.id,r.locale) s.game_id,s.id AS game_source_id,r.locale,r.observed_at AS confirmed_at,
    jsonb_build_object('platform','steam','app_id',s.external_key,'locale',r.locale,'store_country',country,
    'egress_region',r.egress_region,'state',r.data->>'state','amounts',r.data->'amounts','confirmed_at',r.observed_at,
    'observed_at',r.observed_at,'observation_id',r.id) AS price
 FROM harvest_v2_steam_prices r JOIN game_sources s ON s.external_key=r.source_key AND s.platform_code='steam' AND s.active
 WHERE r.store_country=country AND r.locale IN ('en','zh-cn')
   AND r.observed_at BETWEEN statement_timestamp()-interval '48 hours' AND statement_timestamp()
   AND (r.data->>'state'='free' OR r.data#>>'{amounts,currency}'=currency)
 ORDER BY s.id,r.locale,r.observed_at DESC,r.id
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_quotes(country text, currency text, egress text)
RETURNS TABLE (game_id uuid, game_source_id uuid, locale text, confirmed_at timestamptz, price jsonb)
LANGUAGE sql STABLE AS $$
 SELECT DISTINCT ON (s.id,r.locale) s.game_id,s.id AS game_source_id,r.locale,r.observed_at AS confirmed_at,
    jsonb_build_object('platform','steam','app_id',s.external_key,'locale',r.locale,'store_country',country,
    'egress_region',egress,'state',r.data->>'state','amounts',r.data->'amounts','confirmed_at',r.observed_at,
    'observed_at',r.observed_at,'observation_id',r.id) AS price
 FROM harvest_v2_steam_prices r JOIN game_sources s ON s.external_key=r.source_key AND s.platform_code='steam' AND s.active
 WHERE r.store_country=country AND r.locale IN ('en','zh-cn')
   AND r.observed_at BETWEEN statement_timestamp()-interval '48 hours' AND statement_timestamp()
   AND (r.data->>'state'='free' OR r.data#>>'{amounts,currency}'=currency)
 ORDER BY s.id,r.locale,r.observed_at DESC,r.id
$$;
-- +goose StatementEnd

ALTER TABLE managed_game_images DROP COLUMN deletion_pending;
ALTER TABLE promotion_images DROP COLUMN deletion_pending;
ALTER TABLE harvest_first_collection DROP COLUMN failed_reason,
    ADD COLUMN expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '24 hours');
