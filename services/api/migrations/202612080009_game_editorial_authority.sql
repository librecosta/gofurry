-- +goose Up
ALTER TABLE games
 ADD COLUMN draft_information jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(draft_information)='object'),
 ADD COLUMN published_information jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(published_information)='object'),
 ADD COLUMN draft_distribution jsonb CHECK (jsonb_typeof(draft_distribution)='array' AND jsonb_array_length(draft_distribution)<=16);

-- +goose StatementBegin
CREATE FUNCTION game_distribution_key(platform text, address text, external text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT CASE
  WHEN platform='steam' OR address='' THEN external
  WHEN platform='google_play' AND address ~ '^https?://play\.google\.com/store/apps/details[?]' AND address ~ '[?&]id=[A-Za-z0-9_.]+(&|$)'
   THEN substring(address FROM '[?&]id=([A-Za-z0-9_.]+)(&|$)')
  WHEN platform='app_store' AND address ~ '^https?://apps\.apple\.com/[^?]+/id[0-9]+/?([?]|$)'
   THEN substring(address FROM '/id([0-9]+)/?([?]|$)')
  WHEN platform='roblox' AND address ~ '^https?://(www\.)?roblox\.com/games/[0-9]+(/|[?]|$)'
   THEN substring(address FROM '/games/([0-9]+)(/|[?]|$)')
  WHEN platform='gog' AND address ~ '^https?://(www\.)?gog\.com/(en/)?game/[A-Za-z0-9_-]+/?([?]|$)'
   THEN substring(address FROM '/game/([A-Za-z0-9_-]+)/?([?]|$)')
  WHEN platform='epic' AND address ~ '^https?://store\.epicgames\.com/([a-z-]+/)?p/[A-Za-z0-9_-]+/?([?]|$)'
   THEN substring(address FROM '/p/([A-Za-z0-9_-]+)/?([?]|$)')
  WHEN platform='itch_io' AND address ~ '^https?://[a-z0-9-]+\.itch\.io/[A-Za-z0-9_-]+/?([?]|$)'
   THEN substring(address FROM '^https?://([a-z0-9-]+\.itch\.io/[A-Za-z0-9_-]+)/?([?]|$)')
  ELSE 'url:'||encode(sha256(convert_to(regexp_replace(regexp_replace(address,'^https?://',''),'^[^/?]+/([?]|$)',substring(address FROM '^https?://([^/?]+)')||'\1'),'UTF8')),'hex')
 END
$$;
-- +goose StatementEnd

ALTER TABLE game_sources
 ADD COLUMN channel_name text NOT NULL DEFAULT '' CHECK (length(channel_name)<=100),
 ADD COLUMN delisted boolean NOT NULL DEFAULT false,
 ADD COLUMN demo boolean NOT NULL DEFAULT false,
 ADD COLUMN free_distribution boolean NOT NULL DEFAULT false CHECK (NOT free_distribution OR NOT demo),
 ADD COLUMN distribution_key text GENERATED ALWAYS AS (game_distribution_key(platform_code,source_url,external_key)) STORED;
CREATE UNIQUE INDEX game_sources_distribution_key ON game_sources(platform_code,distribution_key);

-- Normalized legacy platform identities remain in place, including their source UUIDs.
-- +goose StatementBegin
CREATE FUNCTION game_runtime_platforms(work uuid) RETURNS text[] LANGUAGE sql STABLE AS $$
 SELECT ARRAY(SELECT jsonb_array_elements_text(published_information->'runtime_platforms')) FROM games WHERE id=work
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_channel_sources(work uuid, include_delisted_addresses boolean) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.platform_code,s.external_key),'[]') FROM (
  SELECT platform_code,external_key,CASE WHEN include_delisted_addresses OR NOT delisted THEN nullif(source_url,'') END AS source_url,nullif(channel_name,'') AS channel_name,
   delisted,demo,free_distribution FROM game_sources WHERE game_id=work AND active ORDER BY platform_code,external_key LIMIT 16
 ) s
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_facts(work uuid, preferred uuid, language text, country text, egress text)
RETURNS TABLE (genres text[], systems text[], developers text[], release_state text, release_day date,
 release jsonb) LANGUAGE sql STABLE AS $$
 SELECT coalesce(d.genres,'{}'),game_runtime_platforms(work),coalesce(d.developers,'{}'),
  CASE f.value->>'state' WHEN 'upcoming' THEN 'upcoming' WHEN 'available' THEN 'released' ELSE 'unknown' END,
  (f.value->>'exact_date')::date,
  CASE WHEN f.id IS NOT NULL THEN jsonb_build_object(
   'platform','steam','app_id',b.external_key,'text',f.value->>'raw_text','precision',f.value->>'precision',
   'day',f.value->>'exact_date','locale',f.locale,'store_country',f.market,
   'observed_at',f.observed_at,'observation_id',f.observation_id,'early_access',d.early_access) END
 FROM (VALUES (1)) seed(x)
 LEFT JOIN LATERAL (
  SELECT m.genres,m.developers,
   CASE WHEN jsonb_typeof(src.payload->'genres')='array' THEN EXISTS (SELECT 1 FROM jsonb_array_elements(src.payload->'genres') genre WHERE genre->>'id'='70') END AS early_access FROM game_channel_steam m
  JOIN game_sources s ON s.id=m.game_source_id AND s.game_id=work
  JOIN game_source_metadata src ON (src.game_source_id,src.locale,src.store_country,src.egress_region,src.section)
   =(m.game_source_id,m.locale,m.store_country,m.egress_region,m.section)
  WHERE m.game_id=work AND m.section='details' AND NOT s.demo AND (src.payload->>'type') IS DISTINCT FROM 'demo'
  ORDER BY (m.game_source_id=preferred) DESC NULLS LAST,s.active DESC,
   (m.store_country=country) DESC,(m.locale=language) DESC,(src.epoch IS NULL) DESC,
   (m.egress_region=egress) DESC,m.observed_at DESC,m.game_source_id,m.locale,m.store_country,m.egress_region LIMIT 1
 ) d ON true
 LEFT JOIN LATERAL (
  SELECT b.id,s.external_key FROM game_sources s
  JOIN collection_bindings b ON b.game_source_id=s.id AND b.game_id=s.game_id
  JOIN collection_sources src ON src.id=b.source_id AND src.provider='steam' AND src.external_key=s.external_key
  WHERE s.game_id=work AND s.platform_code='steam' AND s.active AND NOT s.demo
   AND b.purpose='steam' AND b.effective_until IS NULL AND b.effective_from<=transaction_timestamp()
   AND NOT EXISTS (SELECT 1 FROM game_source_metadata m WHERE m.game_source_id=s.id AND m.section='details' AND m.payload->>'type'='demo')
  ORDER BY (s.id=preferred) DESC NULLS LAST,b.effective_from DESC,b.id DESC LIMIT 1
 ) b ON true
 LEFT JOIN LATERAL steam_current_daily_fact(ARRAY(SELECT steam_active_fact_bindings(b.id)),'release') f ON true
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_card(work uuid, pid text, slug text, first_at timestamptz, languages jsonb,
 genres text[], systems text[], phase text, release jsonb, cover jsonb, price jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('public_id',pid,'slug',slug,'first_published_at',first_at,'localizations',languages,'genres',genres,
 'systems',systems,'release_state',phase,'release',release,'cover',cover,'price_summary',price,
 'platforms',game_channel_sources(work,false))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_free_distribution(work uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (
  SELECT 1 FROM game_sources s WHERE s.game_id=work AND s.active AND NOT s.delisted AND NOT s.demo
   AND (s.free_distribution OR (s.platform_code='steam'
    AND NOT EXISTS (SELECT 1 FROM game_source_metadata m WHERE m.game_source_id=s.id AND m.section='details' AND m.payload->>'type'='demo')
    AND EXISTS (
     SELECT 1 FROM collection_bindings b
     CROSS JOIN LATERAL steam_current_daily_fact(ARRAY(SELECT steam_active_fact_bindings(b.id)),'free') fact
     WHERE b.game_source_id=s.id AND b.game_id=work AND b.effective_until IS NULL AND fact.value='true'::jsonb
    )))
 )
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_recommended_quotes(country text, currency text, egress text)
RETURNS TABLE (game_id uuid, game_source_id uuid, locale text, confirmed_at timestamptz, price jsonb)
LANGUAGE sql STABLE AS $$
 SELECT q.* FROM game_channel_quotes(country,currency,egress) q
 JOIN game_sources s ON s.id=q.game_source_id
 WHERE NOT s.delisted AND NOT s.demo AND NOT EXISTS (
  SELECT 1 FROM game_source_metadata m WHERE m.game_source_id=s.id AND m.section='details' AND m.payload->>'type'='demo')
$$;
-- +goose StatementEnd
