-- +goose Up
ALTER TABLE game_source_metadata ALTER COLUMN epoch DROP NOT NULL;
ALTER TABLE game_source_media ALTER COLUMN target_id DROP NOT NULL,
 ALTER COLUMN epoch DROP NOT NULL,
 DROP CONSTRAINT game_source_media_requested_egress_region_check,
 ADD CONSTRAINT game_source_media_requested_egress_region_check CHECK (
  requested_egress_region ~ '^[a-z0-9][a-z0-9_-]{0,34}$'
  OR (namespace='harvest-v2' AND target_id IS NULL AND requested_egress_region='')
 ),
 DROP CONSTRAINT game_steam_projection_payload,
 ADD CONSTRAINT game_steam_projection_payload CHECK (
  (state='withdrawn' AND payload IS NULL AND observation_id IS NULL AND content_hash IS NULL)
  OR (state<>'withdrawn' AND observation_id IS NOT NULL AND content_hash IS NOT NULL
  AND payload IS NOT NULL AND jsonb_typeof(payload)='object'
  AND octet_length(payload::text)<=CASE WHEN namespace='harvest-v2' OR (ruleset='gofurry-steam-rich-3' AND output_schema=3) THEN 786432 ELSE 40960 END)
 );

CREATE VIEW harvest_v2_steam_prices AS
SELECT r.id,r.source_key,r.condition_key,r.content_hash,r.observed_at,r.egress_region,
 CASE r.condition_key::jsonb->>'language' WHEN 'english' THEN 'en' WHEN 'schinese' THEN 'zh-cn'
  ELSE r.condition_key::jsonb->>'language' END AS locale,
 lower(r.condition_key::jsonb->>'market') AS store_country,r.data
FROM harvest_v2_result_current r
WHERE r.provider='steam' AND r.section='price'
 AND r.data->>'app_id'=r.source_key AND r.data->>'tier'='observed_storefront'
 AND r.data->>'source_url'='https://store.steampowered.com/api/appdetails'
 AND r.data->>'state' IN ('free','priced','zero_price');

ALTER FUNCTION game_channel_quotes(text,text,text) RENAME TO game_channel_legacy_quotes;
-- +goose StatementBegin
CREATE FUNCTION game_channel_quotes(country text, currency text, egress text)
RETURNS TABLE (game_id uuid, game_source_id uuid, locale text, confirmed_at timestamptz, price jsonb)
LANGUAGE sql STABLE AS $$
 SELECT DISTINCT ON (q.game_id,q.game_source_id,q.locale) q.game_id,q.game_source_id,q.locale,q.confirmed_at,q.price
 FROM (
  SELECT s.game_id,s.id AS game_source_id,r.locale,r.observed_at AS confirmed_at,
    jsonb_build_object('platform','steam','app_id',s.external_key,'locale',r.locale,'store_country',country,
    'egress_region',egress,'state',r.data->>'state','amounts',r.data->'amounts','confirmed_at',r.observed_at,
    'observed_at',r.observed_at,'observation_id',r.id) AS price
  FROM harvest_v2_steam_prices r JOIN game_sources s ON s.external_key=r.source_key AND s.platform_code='steam' AND s.active
  WHERE r.store_country=country AND r.egress_region=egress AND r.locale IN ('en','zh-cn')
   AND r.observed_at BETWEEN statement_timestamp()-interval '48 hours' AND statement_timestamp()
   AND (r.data->>'state'='free' OR r.data#>>'{amounts,currency}'=currency)
   AND EXISTS (SELECT 1 FROM collection_bindings b WHERE b.game_source_id=s.id AND b.purpose='steam'
    AND b.effective_until IS NULL AND b.effective_from<=r.observed_at)
  UNION ALL
  SELECT l.* FROM game_channel_legacy_quotes(country,currency,egress) l
  WHERE NOT EXISTS (SELECT 1 FROM harvest_v2_result_sync st WHERE st.provider='steam' AND st.cursor<>'')
 ) q ORDER BY q.game_id,q.game_source_id,q.locale,q.confirmed_at DESC
$$;
-- +goose StatementEnd

-- +goose Down
DO $$ BEGIN RAISE EXCEPTION 'Harvest V2 business projections require a forward repair or a verified restore'; END $$;
