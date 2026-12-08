-- +goose Up
CREATE TABLE game_interaction_days (
 game_id uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 utc_day date NOT NULL,
 detail_views integer NOT NULL CHECK (detail_views BETWEEN 0 AND 1000000000),
 outbound_clicks integer NOT NULL CHECK (outbound_clicks BETWEEN 0 AND 1000000000),
 PRIMARY KEY (game_id,utc_day)
);
CREATE INDEX game_interaction_days_window ON game_interaction_days (utc_day,game_id);

CREATE TABLE game_navigation_heat (
 game_id uuid PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
 score bigint NOT NULL CHECK (score>0)
);
CREATE INDEX game_navigation_heat_ranking ON game_navigation_heat (score DESC,game_id);

CREATE VIEW game_current_heat AS
SELECT h.* FROM game_navigation_heat h CROSS JOIN site_navigation_heat_state s
WHERE s.singleton AND s.algorithm=1 AND s.window_end=(statement_timestamp() AT TIME ZONE 'UTC')::date
 AND s.computed_at BETWEEN statement_timestamp()-interval '2 hours' AND statement_timestamp();

-- +goose StatementBegin
CREATE FUNCTION game_market_quotes(country text, currency text, egress text, language text, as_of timestamptz)
RETURNS TABLE (game_id uuid, game_source_id uuid, confirmed_at timestamptz, price jsonb, final bigint, discount integer)
LANGUAGE sql STABLE AS $$
 SELECT q.game_id,q.game_source_id,q.confirmed_at,q.price,
  (q.price#>>'{amounts,final}')::bigint,
  (q.price#>>'{amounts,discount_percent}')::integer
 FROM (
  SELECT DISTINCT ON (r.game_source_id) r.*
  FROM game_recommended_quotes(country,currency,egress) r
  WHERE r.confirmed_at BETWEEN as_of-interval '48 hours' AND as_of
  ORDER BY r.game_source_id,r.confirmed_at DESC,(r.locale=language) DESC,r.locale
 ) q
 WHERE q.price->>'state' IN ('priced','zero_price','free') AND (
  q.price->>'state'='free' OR (
   q.price#>>'{amounts,currency}'=currency
   AND (q.price#>>'{amounts,initial}')::bigint >= (q.price#>>'{amounts,final}')::bigint
   AND (q.price#>>'{amounts,discount_percent}')::integer BETWEEN 0 AND 100
   AND CASE q.price->>'state' WHEN 'priced' THEN (q.price#>>'{amounts,final}')::bigint>0
    ELSE (q.price#>>'{amounts,final}')::bigint=0 END
  ))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_quote_discounted(quote jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT coalesce(quote->>'state' IN ('priced','zero_price')
  AND (quote#>>'{amounts,discount_percent}')::integer>0
  AND (quote#>>'{amounts,initial}')::bigint>(quote#>>'{amounts,final}')::bigint,false)
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_taxonomy_weights(info jsonb) RETURNS TABLE (code text,weight integer)
LANGUAGE sql STABLE AS $$
 SELECT t.code,
  CASE t.domain
   WHEN 'genre' THEN CASE WHEN t.code=info#>>'{classification,primary}' THEN 10 ELSE 6 END
   WHEN 'gameplay' THEN 8 WHEN 'species' THEN 8
   WHEN 'character' THEN 4 WHEN 'play-mode' THEN 4 WHEN 'themes' THEN 4
   WHEN 'dimensions' THEN 1 WHEN 'moods' THEN 2 ELSE 3 END
 FROM game_taxonomy_terms t WHERE t.code=ANY(game_taxonomy_codes(info))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_public_image(work uuid, language text, requested_slot text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('position',i.position,'role',a.source_role,'thumbnail_url',thumbnail.location,'full_url',full_image.location)
 FROM game_public_presentation(work,language) p
 JOIN game_asset_presentation_items i ON i.game_id=p.game_id AND i.surface=p.surface AND i.locale IN (p.locale,'und')
 JOIN game_asset_versions v ON v.id=i.version_id JOIN game_assets a ON a.id=v.asset_id
 CROSS JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('full','standard','2x','thumbnail')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['full','standard','2x','thumbnail'],t.variant_key) LIMIT 1
 ) full_image
 LEFT JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('thumbnail','standard','2x','full')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['thumbnail','standard','2x','full'],t.variant_key) LIMIT 1
 ) thumbnail ON true
 WHERE i.slot=requested_slot AND a.kind='image'
 ORDER BY (i.locale=p.locale) DESC LIMIT 1
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_public_cover(work uuid, language text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT game_public_image(work,language,'cover')
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_facts(work uuid, preferred uuid, language text, country text, egress text)
RETURNS TABLE (genres text[], systems text[], developers text[], release_state text, release_day date,
 release jsonb) LANGUAGE sql STABLE AS $$
 SELECT coalesce((SELECT game_taxonomy_genres(published_information) FROM games WHERE id=work),'{}'),game_runtime_platforms(work),coalesce(d.developers,'{}'),
  CASE f.value->>'state' WHEN 'upcoming' THEN 'upcoming' WHEN 'available' THEN 'released' ELSE 'unknown' END,
  (f.value->>'exact_date')::date,
  CASE WHEN f.id IS NOT NULL THEN jsonb_build_object(
   'platform','steam','app_id',f.external_key,'text',f.value->>'raw_text','precision',f.value->>'precision',
   'day',f.value->>'exact_date','window_start',f.value->>'window_start','window_end',f.value->>'window_end',
   'first_observed_available_on',(available.observed_at AT TIME ZONE 'UTC')::date,'locale',f.locale,'store_country',f.market,
   'observed_at',f.observed_at,'observation_id',f.observation_id,'early_access',d.early_access) END
 FROM (VALUES (1)) seed(x)
 LEFT JOIN LATERAL (
  SELECT r.id,r.value,r.locale,r.market,r.observed_at,r.observation_id,s.id AS source_id,s.external_key,b.id AS binding_id
  FROM game_sources s
  JOIN collection_bindings b ON b.game_source_id=s.id AND b.game_id=s.game_id
  JOIN collection_sources src ON src.id=b.source_id AND src.provider='steam' AND src.external_key=s.external_key
  CROSS JOIN LATERAL steam_current_daily_fact(ARRAY(SELECT steam_active_fact_bindings(b.id)),'release') r
  WHERE s.game_id=work AND s.platform_code='steam' AND s.active AND NOT s.demo
   AND b.purpose='steam' AND b.effective_until IS NULL AND b.effective_from<=transaction_timestamp()
   AND NOT EXISTS (SELECT 1 FROM game_source_metadata m WHERE m.game_source_id=s.id AND m.section='details' AND m.payload->>'type'='demo')
  ORDER BY CASE r.value->>'state' WHEN 'available' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END,
   (s.id=preferred) DESC NULLS LAST,r.observed_at DESC,s.external_key,b.id LIMIT 1
 ) f ON true
 LEFT JOIN LATERAL (
  SELECT m.developers,
   CASE WHEN m.game_source_id=f.source_id AND jsonb_typeof(src.payload->'genres')='array' THEN EXISTS (SELECT 1 FROM jsonb_array_elements(src.payload->'genres') genre WHERE genre->>'id'='70') END AS early_access FROM game_channel_steam m
  JOIN game_sources s ON s.id=m.game_source_id AND s.game_id=work
  JOIN game_source_metadata src ON (src.game_source_id,src.locale,src.store_country,src.egress_region,src.section)
   =(m.game_source_id,m.locale,m.store_country,m.egress_region,m.section)
  WHERE m.game_id=work AND m.section='details' AND NOT s.demo AND (src.payload->>'type') IS DISTINCT FROM 'demo'
  ORDER BY (m.game_source_id=coalesce(f.source_id,preferred)) DESC NULLS LAST,s.active DESC,
   (m.store_country=country) DESC,(m.locale=language) DESC,(src.epoch IS NULL) DESC,
   (m.egress_region=egress) DESC,m.observed_at DESC,m.game_source_id,m.locale,m.store_country,m.egress_region LIMIT 1
 ) d ON true
 LEFT JOIN LATERAL (
  SELECT a.observed_at FROM steam_game_availability_evidence a
  WHERE a.binding_id IN (SELECT steam_active_fact_bindings(f.binding_id))
  ORDER BY a.observed_at,a.observation_id LIMIT 1
 ) available ON f.value->>'state'='available'
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_facts(work uuid, preferred uuid, language text, country text, egress text)
RETURNS TABLE (genres text[], systems text[], developers text[], release_state text, release_day date,
 release jsonb) LANGUAGE sql STABLE AS $$
 SELECT coalesce((SELECT game_taxonomy_genres(published_information) FROM games WHERE id=work),'{}'),game_runtime_platforms(work),coalesce(d.developers,'{}'),
  CASE f.value->>'state' WHEN 'upcoming' THEN 'upcoming' WHEN 'available' THEN 'released' ELSE 'unknown' END,
  (f.value->>'exact_date')::date,
  CASE WHEN f.id IS NOT NULL THEN jsonb_build_object(
   'platform','steam','app_id',b.external_key,'text',f.value->>'raw_text','precision',f.value->>'precision',
   'day',f.value->>'exact_date','locale',f.locale,'store_country',f.market,
   'observed_at',f.observed_at,'observation_id',f.observation_id,'early_access',d.early_access) END
 FROM (VALUES (1)) seed(x)
 LEFT JOIN LATERAL (
  SELECT m.developers,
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
CREATE OR REPLACE FUNCTION game_public_cover(work uuid, language text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('position',i.position,'role',a.source_role,'thumbnail_url',thumbnail.location,'full_url',full_image.location)
 FROM game_public_presentation(work,language) p
 JOIN game_asset_presentation_items i ON i.game_id=p.game_id AND i.surface=p.surface AND i.locale IN (p.locale,'und')
 JOIN game_asset_versions v ON v.id=i.version_id JOIN game_assets a ON a.id=v.asset_id
 CROSS JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('full','standard','2x','thumbnail')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['full','standard','2x','thumbnail'],t.variant_key) LIMIT 1
 ) full_image
 LEFT JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('thumbnail','standard','2x','full')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['thumbnail','standard','2x','full'],t.variant_key) LIMIT 1
 ) thumbnail ON true
 WHERE i.slot='cover' AND a.kind='image'
 ORDER BY (i.locale=p.locale) DESC LIMIT 1
$$;
-- +goose StatementEnd
DROP FUNCTION game_public_image(uuid,text,text);
DROP FUNCTION game_taxonomy_weights(jsonb);
DROP FUNCTION game_quote_discounted(jsonb);
DROP FUNCTION game_market_quotes(text,text,text,text,timestamptz);
DROP VIEW game_current_heat;
DROP TABLE game_navigation_heat;
DROP TABLE game_interaction_days;
