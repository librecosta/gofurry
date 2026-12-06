-- +goose Up

DROP FUNCTION game_channel_day(text);
DROP FUNCTION game_published_cover(uuid,text);
DROP FUNCTION game_channel_card(uuid,text,text,timestamptz,jsonb,text[],text[],text,jsonb,text,jsonb);

DELETE FROM game_channel_steam WHERE section<>'details';
ALTER TABLE game_channel_steam DROP COLUMN coming_soon, DROP COLUMN release_text,
 DROP COLUMN release_day, DROP COLUMN precision, DROP COLUMN cover;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_derive(metadata game_source_metadata)
RETURNS SETOF game_channel_steam LANGUAGE sql STABLE AS $$
 SELECT s.id,m.locale,m.store_country,m.egress_region,m.section,s.game_id,
  ARRAY(SELECT DISTINCT code FROM jsonb_array_elements(coalesce(m.payload->'genres','[]')) item
        CROSS JOIN LATERAL (SELECT CASE item->>'id'
         WHEN '1' THEN 'action' WHEN '2' THEN 'strategy' WHEN '3' THEN 'rpg' WHEN '4' THEN 'casual'
         WHEN '9' THEN 'racing' WHEN '18' THEN 'sports' WHEN '23' THEN 'indie'
         WHEN '25' THEN 'adventure' WHEN '28' THEN 'simulation' WHEN '37' THEN 'free_to_play' END AS code) x
        WHERE code IS NOT NULL ORDER BY code),
  ARRAY(SELECT os FROM unnest(ARRAY['windows','mac','linux']) os WHERE m.payload->'platforms'->os='true'::jsonb),
  ARRAY(SELECT jsonb_array_elements_text(coalesce(m.payload->'developers','[]'))),
  m.observation_id,m.observed_at
 FROM (SELECT (metadata).*) m JOIN game_sources s ON s.id=m.game_source_id AND s.platform_code='steam'
 WHERE m.payload IS NOT NULL AND m.section='details'
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION refresh_game_channel_steam() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.payload IS NULL OR (TG_OP='UPDATE' AND NEW.payload IS NOT DISTINCT FROM OLD.payload) THEN RETURN NEW; END IF;
 INSERT INTO game_channel_steam AS prev SELECT * FROM game_channel_derive(NEW)
 ON CONFLICT (game_source_id,locale,store_country,egress_region,section) DO UPDATE SET
  genres=excluded.genres,systems=excluded.systems,developers=excluded.developers,
  observation_id=excluded.observation_id,observed_at=excluded.observed_at;
 RETURN NEW;
END
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_steam_fact_binding(work uuid) RETURNS TABLE (id uuid, external_key text)
LANGUAGE sql STABLE AS $$
 SELECT b.id,s.external_key FROM games g
 JOIN game_sources s ON s.game_id=g.id
 JOIN collection_bindings b ON b.game_source_id=s.id AND b.game_id=g.id
 JOIN collection_sources src ON src.id=b.source_id AND src.provider='steam' AND src.external_key=s.external_key
 WHERE g.id=work AND g.status<>'archived' AND s.platform_code='steam' AND s.active
  AND b.purpose='steam' AND b.effective_until IS NULL AND b.effective_from<=transaction_timestamp()
 ORDER BY (s.id=g.intake_display_source) DESC NULLS LAST,b.effective_from DESC,b.id DESC LIMIT 1
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION steam_active_fact_bindings(binding uuid) RETURNS SETOF uuid
LANGUAGE sql STABLE AS $$
 SELECT b.id FROM collection_bindings anchor
 JOIN game_sources s ON s.id=anchor.game_source_id AND s.game_id=anchor.game_id
 JOIN collection_bindings b ON b.game_source_id=s.id AND b.game_id=s.game_id
 JOIN collection_sources src ON src.id=b.source_id AND src.provider='steam' AND src.resource_type='app' AND src.external_key=s.external_key
 WHERE anchor.id=binding AND b.purpose='steam' AND b.effective_until IS NULL
  AND b.effective_from<=transaction_timestamp()
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION steam_current_daily_fact(bindings uuid[], fact_kind text) RETURNS SETOF steam_game_daily_facts
LANGUAGE sql STABLE AS $$
 SELECT d.* FROM steam_game_daily_facts d
 WHERE d.binding_id=ANY(bindings) AND d.market='us' AND d.locale='en' AND d.kind=fact_kind
 ORDER BY d.day DESC,d.observed_at DESC,d.observation_id DESC,d.binding_id DESC LIMIT 1
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_facts(work uuid, preferred uuid, language text, country text, egress text)
RETURNS TABLE (genres text[], systems text[], developers text[], release_state text, release_day date,
 release jsonb) LANGUAGE sql STABLE AS $$
 SELECT coalesce(d.genres,'{}'),coalesce(d.systems,'{}'),coalesce(d.developers,'{}'),
  CASE f.value->>'state' WHEN 'upcoming' THEN 'upcoming' WHEN 'available' THEN 'released' ELSE 'unknown' END,
  (f.value->>'exact_date')::date,
  CASE WHEN f.id IS NOT NULL THEN jsonb_build_object(
   'platform','steam','app_id',b.external_key,'text',f.value->>'raw_text','precision',f.value->>'precision',
   'day',f.value->>'exact_date','locale',f.locale,'store_country',f.market,
   'observed_at',f.observed_at,'observation_id',f.observation_id) END
 FROM (VALUES (1)) seed(x)
 LEFT JOIN LATERAL (
  SELECT m.genres,m.systems,m.developers FROM game_channel_steam m
  JOIN game_sources s ON s.id=m.game_source_id AND s.game_id=work
  JOIN game_source_metadata src ON (src.game_source_id,src.locale,src.store_country,src.egress_region,src.section)
   =(m.game_source_id,m.locale,m.store_country,m.egress_region,m.section)
  WHERE m.game_id=work AND m.section='details'
  ORDER BY (m.game_source_id=preferred) DESC NULLS LAST,s.active DESC,
   (m.store_country=country) DESC,(m.locale=language) DESC,(src.epoch IS NULL) DESC,
   (m.egress_region=egress) DESC,m.observed_at DESC,m.game_source_id,m.locale,m.store_country,m.egress_region LIMIT 1
 ) d ON true
 LEFT JOIN LATERAL game_steam_fact_binding(work) b ON true
 LEFT JOIN LATERAL steam_current_daily_fact(ARRAY(SELECT steam_active_fact_bindings(b.id)),'release') f ON true
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_public_presentation(work uuid, language text) RETURNS SETOF game_asset_presentations
LANGUAGE sql STABLE AS $$
 SELECT p.* FROM game_channel_public g JOIN game_asset_presentations p ON p.game_id=g.id
 JOIN game_published_localizations l ON (l.game_id,l.locale,l.revision)=(p.game_id,p.locale,p.revision)
 WHERE g.id=work AND p.surface='published'
  AND (p.locale=language OR NOT EXISTS (
   SELECT 1 FROM game_published_localizations exact WHERE exact.game_id=g.id AND exact.locale=language))
 ORDER BY (p.locale=language) DESC,p.locale LIMIT 1
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_public_cover(work uuid, language text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('position',i.position,'role',a.source_role,'thumbnail_url',thumbnail.url,'full_url',full_image.url)
 FROM game_public_presentation(work,language) p
 JOIN game_asset_presentation_items i ON (i.game_id,i.locale,i.surface)=(p.game_id,p.locale,p.surface)
 JOIN game_asset_versions v ON v.id=i.version_id JOIN game_assets a ON a.id=v.asset_id
 CROSS JOIN LATERAL (
  SELECT url FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('full','standard','2x','thumbnail')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['full','standard','2x','thumbnail'],t.variant_key) LIMIT 1
 ) full_image
 LEFT JOIN LATERAL (
  SELECT url FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('thumbnail','standard','2x','full')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['thumbnail','standard','2x','full'],t.variant_key) LIMIT 1
 ) thumbnail ON true
 WHERE i.slot='cover' AND a.kind='image'
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_channel_card(work uuid, pid text, slug text, first_at timestamptz, languages jsonb,
 genres text[], systems text[], phase text, release jsonb, cover jsonb, price jsonb) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('public_id',pid,'slug',slug,'first_published_at',first_at,'localizations',languages,'genres',genres,
 'systems',systems,'release_state',phase,'release',release,'cover',cover,'price_summary',price,
 'platforms',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.platform_code,s.external_key) FROM (
  SELECT platform_code,external_key,nullif(source_url,'') AS source_url FROM game_sources
  WHERE game_id=work AND active ORDER BY platform_code,external_key LIMIT 16) s),'[]'))
$$;
-- +goose StatementEnd
