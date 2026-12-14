-- +goose Up
-- Refuse to reinterpret any manual trial as a full distribution.
-- +goose StatementBegin
DO $$
BEGIN
 IF EXISTS (SELECT FROM game_sources WHERE demo)
  OR EXISTS (SELECT FROM games WHERE draft_distribution @> '[{"demo":true}]') THEN
  RAISE EXCEPTION 'Review trial sources and draft distributions before retiring the manual flag';
 END IF;
END $$;
-- +goose StatementEnd

UPDATE games g SET draft_distribution=(
 SELECT jsonb_agg(item - 'demo' ORDER BY ordinal)
 FROM jsonb_array_elements(g.draft_distribution) WITH ORDINALITY AS t(item,ordinal)
) WHERE draft_distribution @> '[{"demo":false}]';

ALTER TABLE game_sources DROP COLUMN demo;

-- +goose StatementBegin
CREATE FUNCTION game_steam_demo(source_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (SELECT FROM game_source_metadata m
  WHERE m.game_source_id=source_id AND m.section='details' AND m.payload->>'type'='demo')
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_channel_sources(work uuid, include_delisted_addresses boolean) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.platform_code,s.external_key),'[]') FROM (
  SELECT platform_code,external_key,CASE WHEN include_delisted_addresses OR NOT delisted THEN nullif(source_url,'') END AS source_url,nullif(channel_name,'') AS channel_name,
   delisted,free_distribution FROM game_sources WHERE game_id=work AND active
   AND (include_delisted_addresses OR NOT game_steam_demo(id)) ORDER BY platform_code,external_key LIMIT 16
 ) s
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_free_distribution(work uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS (
  SELECT 1 FROM game_sources s WHERE s.game_id=work AND s.active AND NOT s.delisted
   AND (s.free_distribution OR (s.platform_code='steam'
    AND NOT game_steam_demo(s.id)
    AND EXISTS (
     SELECT 1 FROM collection_bindings b
     CROSS JOIN LATERAL steam_current_daily_fact(ARRAY(SELECT steam_active_fact_bindings(b.id)),'free') fact
     WHERE b.game_source_id=s.id AND b.game_id=work AND b.effective_until IS NULL AND fact.value='true'::jsonb
    )))
 )
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_recommended_quotes(country text, currency text, egress text)
RETURNS TABLE (game_id uuid, game_source_id uuid, locale text, confirmed_at timestamptz, price jsonb)
LANGUAGE sql STABLE AS $$
 SELECT q.* FROM game_channel_quotes(country,currency,egress) q
 JOIN game_sources s ON s.id=q.game_source_id
 WHERE NOT s.delisted AND NOT game_steam_demo(s.id)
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
   JOIN steam_game_daily_facts d ON d.binding_id=b.id AND d.market='us' AND d.locale='en' AND d.kind='release'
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

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_yearbook_announcements(exit_region text)
RETURNS TABLE(game_id uuid, app_id text, gid text, article_id uuid, published_at timestamptz,
 language integer, observed_at timestamptz, title text, url text)
LANGUAGE sql STABLE AS $$
 SELECT g.id,s.external_key,e.announcement_gid,e.id,e.published_at,e.language,e.observed_at,e.headline,e.metadata->>'url'
 FROM game_channel_public g
 JOIN game_sources s ON s.game_id=g.id AND s.active AND s.platform_code='steam' AND NOT game_steam_demo(s.id)
 JOIN game_steam_events e ON e.game_source_id=s.id
 WHERE e.eligible AND NOT e.hidden AND e.language IN (0,6) AND e.published_at<=transaction_timestamp()
  AND coalesce(e.metadata->>'url','')<>'' AND (e.namespace='harvest-v2' OR e.egress_region=exit_region)
  AND EXISTS (SELECT 1 FROM game_steam_event_versions v WHERE (v.event_id,v.body_hash)=(e.id,e.body_hash))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_yearbook_player_evidence(exit_region text, from_day date, until_day date)
RETURNS TABLE(game_id uuid, source_id uuid, preferred_source uuid, active boolean, external_key text,
 utc_day date, egress_region text, players bigint, observed_at timestamptz, hourly boolean)
LANGUAGE sql STABLE AS $$
 SELECT g.id,s.id,g.intake_display_source,s.active,s.external_key,d.utc_day,d.egress_region,
  (p.sample->>0)::bigint,(p.sample->>1)::timestamptz,b.id IS NOT NULL
 FROM game_channel_public g
 JOIN game_sources s ON s.game_id=g.id AND s.platform_code='steam'
 JOIN game_player_daily d ON d.game_source_id=s.id
 CROSS JOIN LATERAL game_player_sample_points(d.samples) p
 LEFT JOIN LATERAL (
  SELECT b.id FROM collection_bindings b JOIN collection_sources c ON c.id=b.source_id
  WHERE b.game_source_id=s.id AND b.id::text=p.sample->>3 AND (c.namespace,c.provider)=('harvest-v2','steam')
 ) b ON true
 WHERE d.utc_day>=from_day AND d.utc_day<until_day AND d.utc_day<=(transaction_timestamp() AT TIME ZONE 'UTC')::date
  AND (d.egress_region=exit_region OR b.id IS NOT NULL)
  AND (p.sample->>1)::timestamptz<=transaction_timestamp()
  AND NOT game_steam_demo(s.id)
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_steam_fact_binding(work uuid) RETURNS TABLE (id uuid, external_key text)
LANGUAGE sql STABLE AS $$
 SELECT b.id,s.external_key FROM games g
 JOIN game_sources s ON s.game_id=g.id
 JOIN collection_bindings b ON b.game_source_id=s.id AND b.game_id=g.id
 JOIN collection_sources src ON src.id=b.source_id AND src.provider='steam' AND src.external_key=s.external_key
 WHERE g.id=work AND g.status<>'archived' AND s.platform_code='steam' AND s.active AND NOT game_steam_demo(s.id)
  AND b.purpose='steam' AND b.effective_until IS NULL AND b.effective_from<=transaction_timestamp()
 ORDER BY (s.id=g.intake_display_source) DESC NULLS LAST,b.effective_from DESC,b.id DESC LIMIT 1
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Restore a verified backup to recover manual trial classifications'; END $$;
-- +goose StatementEnd
