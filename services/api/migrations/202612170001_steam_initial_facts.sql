-- +goose Up
-- A first display value is never a daily sample. No change trigger, history
-- comparison, availability or price ledger reads this table.
CREATE TABLE steam_initial_facts (
 LIKE steam_game_daily_facts INCLUDING DEFAULTS INCLUDING CONSTRAINTS,
 PRIMARY KEY (binding_id,kind),
 FOREIGN KEY (binding_id) REFERENCES collection_bindings(id),
 CHECK (locale='en' AND market='us')
);

CREATE VIEW steam_display_facts AS
 SELECT * FROM steam_game_daily_facts
 UNION ALL
 SELECT f.* FROM steam_initial_facts f
 WHERE NOT EXISTS (SELECT FROM steam_game_daily_facts d
   WHERE d.binding_id=f.binding_id AND d.market='us' AND d.locale='en' AND d.kind=f.kind);

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION steam_current_daily_fact(bindings uuid[], fact_kind text) RETURNS SETOF steam_game_daily_facts
LANGUAGE sql STABLE AS $$
 SELECT d.* FROM steam_display_facts d
 WHERE d.binding_id=ANY(bindings) AND d.market='us' AND d.locale='en' AND d.kind=fact_kind
 ORDER BY d.day DESC,d.observed_at DESC,d.observation_id DESC,d.binding_id DESC LIMIT 1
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

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Restore a verified backup to remove the initial display projection'; END $$;
-- +goose StatementEnd
