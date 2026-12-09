-- +goose Up
DROP VIEW legacy_editorial_mappings;
DROP TABLE legacy_import_receipts, legacy_import_batches, legacy_site_ids, legacy_game_ids, legacy_editorial_ids;
DROP TABLE legacy_game_collection_tag_rules, legacy_game_tag_members;
DROP TABLE legacy_game_tags;
DROP TABLE legacy_game_tag_categories;
DROP TABLE steam_discovery_state, game_source_text_history;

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

DROP FUNCTION IF EXISTS game_channel_legacy_quotes(text,text,text);
DROP FUNCTION save_game_price_observations(uuid,uuid,text);

-- Retain observation provenance in the verified pre-migration archive.
-- Semantically attributable V1 observations were already projected by 202612070002.
DROP TABLE site_evidence_changes, site_monthly_coverage;

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN
 RAISE EXCEPTION 'Legacy retirement requires a verified database restore';
END $$;
-- +goose StatementEnd
