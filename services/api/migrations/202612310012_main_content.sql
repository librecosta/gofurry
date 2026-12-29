-- +goose Up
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
  SELECT r.id,r.value,r.locale,r.market,r.observed_at,r.observation_id,s.id AS source_id,s.external_key,r.binding_id
  FROM game_sources s
  CROSS JOIN LATERAL (
   SELECT d.id,d.value,d.locale,d.market,d.observed_at,d.observation_id,d.binding_id
   FROM collection_bindings b
   JOIN collection_sources src ON src.id=b.source_id AND src.provider='steam' AND src.resource_type='app' AND src.external_key=s.external_key
   CROSS JOIN LATERAL (
    -- Probe the latest daily row before consulting the one-time seed.
    (SELECT v.id,v.value,v.locale,v.market,v.observed_at,v.observation_id,v.binding_id,v.day,0 AS priority
     FROM steam_game_daily_facts v WHERE v.binding_id=b.id AND v.market='us' AND v.locale='en' AND v.kind='release'
     ORDER BY v.day DESC,v.observed_at DESC,v.observation_id DESC LIMIT 1)
    UNION ALL
    SELECT v.id,v.value,v.locale,v.market,v.observed_at,v.observation_id,v.binding_id,v.day,1 AS priority
    FROM steam_initial_facts v WHERE v.binding_id=b.id AND v.market='us' AND v.locale='en' AND v.kind='release'
    ORDER BY priority LIMIT 1
   ) d
   WHERE b.game_source_id=s.id AND b.game_id=s.game_id
    AND b.purpose='steam' AND b.effective_until IS NULL AND b.effective_from<=transaction_timestamp()
   ORDER BY d.day DESC,d.observed_at DESC,d.observation_id DESC,d.binding_id DESC LIMIT 1
  ) r
  WHERE s.game_id=work AND s.platform_code='steam' AND s.active
   AND NOT game_steam_demo(s.id)
  ORDER BY CASE r.value->>'state' WHEN 'available' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END,
   (s.id=preferred) DESC NULLS LAST,r.observed_at DESC,s.external_key,r.binding_id LIMIT 1
 ) f ON true
 LEFT JOIN LATERAL (
  SELECT m.developers,
   CASE WHEN m.game_source_id=f.source_id AND jsonb_typeof(src.payload->'genres')='array' THEN EXISTS (SELECT 1 FROM jsonb_array_elements(src.payload->'genres') genre WHERE genre->>'id'='70') END AS early_access FROM game_channel_steam m
  JOIN game_sources s ON s.id=m.game_source_id AND s.game_id=work
  JOIN game_source_metadata src ON (src.game_source_id,src.locale,src.store_country,src.egress_region,src.section)
   =(m.game_source_id,m.locale,m.store_country,m.egress_region,m.section)
  WHERE m.game_id=work AND m.section='details' AND (src.payload->>'type') IS DISTINCT FROM 'demo'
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

-- Choose the preferred source with actual evidence before expanding its history.
-- +goose StatementBegin
CREATE FUNCTION game_yearbook_sources(exit_region text, from_day date, until_day date)
RETURNS TABLE(game_id uuid,source_id uuid,bindings text[]) LANGUAGE sql STABLE AS $$
 WITH sources AS MATERIALIZED (
  SELECT g.id AS game_id,s.id AS source_id,(s.id=g.intake_display_source) AS preferred,s.active,s.external_key,
   ARRAY(SELECT b.id::text FROM collection_bindings b JOIN collection_sources c ON c.id=b.source_id
    WHERE b.game_source_id=s.id AND c.namespace='harvest-v2' AND c.provider='steam') AS bindings
  FROM game_channel_public g JOIN game_sources s ON s.game_id=g.id AND s.platform_code='steam'
  WHERE NOT game_steam_demo(s.id)
 )
 SELECT DISTINCT ON (s.game_id) s.game_id,s.source_id,s.bindings FROM sources s
 WHERE EXISTS (SELECT FROM game_player_daily d CROSS JOIN LATERAL jsonb_each(d.samples) p
  WHERE d.game_source_id=s.source_id AND d.utc_day>=from_day AND d.utc_day<until_day
   AND d.utc_day<=(transaction_timestamp() AT TIME ZONE 'UTC')::date
   AND (d.egress_region=exit_region OR p.value->>3=ANY(s.bindings))
   AND (p.value->>1)::timestamptz<=transaction_timestamp() OFFSET 0)
 ORDER BY s.game_id,s.preferred DESC NULLS LAST,s.active DESC,s.external_key,s.source_id
$$;
-- +goose StatementEnd


-- The reader uses the same primary as publication. A rollback also rolls
-- back invalidation. Redis contains only expiring, generation-specific values.
CREATE TABLE main_content_versions (
 scope text PRIMARY KEY,
 generation uuid NOT NULL DEFAULT uuidv7(),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO main_content_versions(scope) VALUES ('home'),('sites'),('games'),('sites-yearbook'),('games-yearbook');

-- +goose StatementBegin
CREATE FUNCTION invalidate_main_content(area text) RETURNS void LANGUAGE sql AS $$
 UPDATE main_content_versions SET generation=uuidv7(), changed_at=clock_timestamp()
 WHERE area='all' OR scope=area OR
  (area IN ('sites','games') AND scope IN ('home',area||'-yearbook'))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION main_content_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM invalidate_main_content(TG_ARGV[0]);
 RETURN NULL;
END
$$;
-- +goose StatementEnd
CREATE TRIGGER main_invalidate AFTER INSERT OR DELETE OR UPDATE OF status,slug,content_rating,first_published_at,published_at,intake_display_source,published_information,showcase_eligible ON games
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_sources
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_published_localizations
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_asset_presentations
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_asset_presentation_items
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_channel_features
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_overview_editorial
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_showcase_recommendations
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_collection_members
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_collection_exclusions
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_collection_taxonomy_rules
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_collections
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_taxonomy_terms
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_taxonomy_domains
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON game_events
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON sites
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('sites');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON site_addresses
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('sites');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON site_localizations
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('sites');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON site_navigation_editorial
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('sites');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON site_operating_history
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('sites');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON homepage_editorial
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('home');
CREATE TRIGGER main_invalidate AFTER INSERT OR DELETE OR UPDATE OF live,slug,published_at ON publications
 FOR EACH ROW EXECUTE FUNCTION main_content_changed('home');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON site_yearbook_current
 FOR EACH ROW EXECUTE FUNCTION main_content_changed('sites');
CREATE TRIGGER main_invalidate AFTER INSERT OR UPDATE OR DELETE ON site_yearbooks
 FOR EACH STATEMENT EXECUTE FUNCTION main_content_changed('sites');
-- Routine Steam observations expire by TTL. Suppression and rating changes
-- must fence already-built cards, including the home page and yearbooks.
CREATE TRIGGER main_hide_event AFTER UPDATE OF hidden,eligible ON game_steam_events
 FOR EACH ROW WHEN ((OLD.hidden,OLD.eligible) IS DISTINCT FROM (NEW.hidden,NEW.eligible))
 EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_delete_event AFTER DELETE ON game_steam_events
 FOR EACH ROW EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_demo_changed AFTER UPDATE OF payload ON game_source_metadata
 FOR EACH ROW WHEN (NEW.section='details' AND coalesce(OLD.payload->>'type'='demo',false) <> coalesce(NEW.payload->>'type'='demo',false))
 EXECUTE FUNCTION main_content_changed('games');

CREATE TRIGGER main_demo_added AFTER INSERT ON game_source_metadata
 FOR EACH ROW WHEN (NEW.section='details' AND NEW.payload->>'type'='demo')
 EXECUTE FUNCTION main_content_changed('games');
CREATE TRIGGER main_demo_removed AFTER DELETE ON game_source_metadata
 FOR EACH ROW WHEN (OLD.section='details' AND OLD.payload->>'type'='demo')
 EXECUTE FUNCTION main_content_changed('games');

-- +goose Down
DROP TRIGGER main_demo_added ON game_source_metadata;
DROP TRIGGER main_demo_removed ON game_source_metadata;
DROP FUNCTION game_yearbook_sources(text,date,date);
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
  SELECT r.id,r.value,r.locale,r.market,r.observed_at,r.observation_id,s.id AS source_id,s.external_key,r.binding_id
  FROM game_sources s
  CROSS JOIN LATERAL (
   SELECT d.id,d.value,d.locale,d.market,d.observed_at,d.observation_id,d.binding_id
   FROM collection_bindings b
   JOIN collection_sources src ON src.id=b.source_id AND src.provider='steam' AND src.resource_type='app' AND src.external_key=s.external_key
   JOIN steam_display_facts d ON d.binding_id=b.id AND d.market='us' AND d.locale='en' AND d.kind='release'
   WHERE b.game_source_id=s.id AND b.game_id=s.game_id
    AND b.purpose='steam' AND b.effective_until IS NULL AND b.effective_from<=transaction_timestamp()
   ORDER BY d.day DESC,d.observed_at DESC,d.observation_id DESC,d.binding_id DESC LIMIT 1
  ) r
  WHERE s.game_id=work AND s.platform_code='steam' AND s.active
   AND NOT game_steam_demo(s.id)
  ORDER BY CASE r.value->>'state' WHEN 'available' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END,
   (s.id=preferred) DESC NULLS LAST,r.observed_at DESC,s.external_key,r.binding_id LIMIT 1
 ) f ON true
 LEFT JOIN LATERAL (
  SELECT m.developers,
   CASE WHEN m.game_source_id=f.source_id AND jsonb_typeof(src.payload->'genres')='array' THEN EXISTS (SELECT 1 FROM jsonb_array_elements(src.payload->'genres') genre WHERE genre->>'id'='70') END AS early_access FROM game_channel_steam m
  JOIN game_sources s ON s.id=m.game_source_id AND s.game_id=work
  JOIN game_source_metadata src ON (src.game_source_id,src.locale,src.store_country,src.egress_region,src.section)
   =(m.game_source_id,m.locale,m.store_country,m.egress_region,m.section)
  WHERE m.game_id=work AND m.section='details' AND (src.payload->>'type') IS DISTINCT FROM 'demo'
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
DROP TRIGGER main_invalidate ON games;
DROP TRIGGER main_invalidate ON game_sources;
DROP TRIGGER main_invalidate ON game_published_localizations;
DROP TRIGGER main_invalidate ON game_asset_presentations;
DROP TRIGGER main_invalidate ON game_asset_presentation_items;
DROP TRIGGER main_invalidate ON game_channel_features;
DROP TRIGGER main_invalidate ON game_overview_editorial;
DROP TRIGGER main_invalidate ON game_showcase_recommendations;
DROP TRIGGER main_invalidate ON game_collection_members;
DROP TRIGGER main_invalidate ON game_collection_exclusions;
DROP TRIGGER main_invalidate ON game_collection_taxonomy_rules;
DROP TRIGGER main_invalidate ON game_collections;
DROP TRIGGER main_invalidate ON game_taxonomy_terms;
DROP TRIGGER main_invalidate ON game_taxonomy_domains;
DROP TRIGGER main_invalidate ON game_events;
DROP TRIGGER main_invalidate ON sites;
DROP TRIGGER main_invalidate ON site_addresses;
DROP TRIGGER main_invalidate ON site_localizations;
DROP TRIGGER main_invalidate ON site_navigation_editorial;
DROP TRIGGER main_invalidate ON site_operating_history;
DROP TRIGGER main_invalidate ON homepage_editorial;
DROP TRIGGER main_invalidate ON publications;
DROP TRIGGER main_invalidate ON site_yearbook_current;
DROP TRIGGER main_invalidate ON site_yearbooks;
DROP TRIGGER main_hide_event ON game_steam_events;
DROP TRIGGER main_delete_event ON game_steam_events;
DROP TRIGGER main_demo_changed ON game_source_metadata;
DROP FUNCTION main_content_changed();
DROP FUNCTION invalidate_main_content(text);
DROP TABLE main_content_versions;
