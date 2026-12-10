-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION game_yearbook_player_evidence(exit_region text, from_day date, until_day date)
RETURNS TABLE(game_id uuid, source_id uuid, preferred_source uuid, active boolean, external_key text,
 utc_day date, egress_region text, players bigint, observed_at timestamptz, hourly boolean)
LANGUAGE sql STABLE AS $$
 SELECT g.id,s.id,g.intake_display_source,s.active,s.external_key,d.utc_day,d.egress_region,
  (p.sample->>0)::bigint,(p.sample->>1)::timestamptz,b.id IS NOT NULL
 FROM game_channel_public g
 JOIN game_sources s ON s.game_id=g.id AND s.platform_code='steam' AND NOT s.demo
 JOIN game_player_daily d ON d.game_source_id=s.id
 CROSS JOIN LATERAL game_player_sample_points(d.samples) p
 LEFT JOIN LATERAL (
  SELECT b.id FROM collection_bindings b JOIN collection_sources c ON c.id=b.source_id
  WHERE b.game_source_id=s.id AND b.id::text=p.sample->>3 AND (c.namespace,c.provider)=('harvest-v2','steam')
 ) b ON true
 WHERE d.utc_day>=from_day AND d.utc_day<until_day AND d.utc_day<=(transaction_timestamp() AT TIME ZONE 'UTC')::date
  AND (d.egress_region=exit_region OR b.id IS NOT NULL)
  AND (p.sample->>1)::timestamptz<=transaction_timestamp()
  AND NOT EXISTS (SELECT 1 FROM game_source_metadata m
   WHERE m.game_source_id=s.id AND m.section='details' AND m.payload->>'type'='demo')
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_yearbook_player_samples(exit_region text, from_day date, until_day date)
RETURNS TABLE(game_id uuid, utc_day date, players bigint) LANGUAGE sql STABLE AS $$
 WITH evidence AS MATERIALIZED (
  SELECT * FROM game_yearbook_player_evidence(exit_region,from_day,until_day)
 ), source_choice AS (
  SELECT DISTINCT ON (e.game_id) e.game_id,e.source_id FROM evidence e
  ORDER BY e.game_id,(e.source_id=e.preferred_source) DESC NULLS LAST,e.active DESC,e.external_key,e.source_id
 ), samples AS (
  SELECT e.*,date_bin(CASE WHEN e.hourly THEN interval '1 hour' ELSE interval '30 minutes' END,
   e.observed_at,'2000-01-01 UTC') AS slot
  FROM evidence e JOIN source_choice c USING(game_id,source_id)
 )
 SELECT DISTINCT ON (s.game_id,s.slot) s.game_id,s.utc_day,s.players
 FROM samples s ORDER BY s.game_id,s.slot,s.observed_at DESC,s.egress_region
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_yearbook_change_evidence(exit_region text, from_day date, until_day date)
RETURNS TABLE(game_id uuid, id uuid, binding_id uuid, day date, code text, market text, currency text,
 observed_at timestamptz, previous_observed_at timestamptz, before_value jsonb, after_value jsonb)
LANGUAGE sql STABLE AS $$
 SELECT g.id,e.id,e.binding_id,e.day,e.code,e.market,e.currency,e.observed_at,e.previous_observed_at,e.before_value,e.after_value
 FROM steam_game_changes e JOIN collection_bindings b ON b.id=e.binding_id
 JOIN game_channel_public g ON g.id=b.game_id JOIN collection_sources s ON s.id=b.source_id
 WHERE e.day>=from_day AND e.day<until_day AND e.observed_at<=transaction_timestamp()
  AND (e.currency<>'' OR (e.market,e.locale)=('us','en'))
  AND (e.egress=exit_region OR (s.namespace,s.provider)=('harvest-v2','steam'))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_yearbook_changes(exit_region text, from_day date, until_day date)
RETURNS TABLE(game_id uuid, id uuid, day date, code text, market text, currency text,
 observed_at timestamptz, previous_observed_at timestamptz, before_value jsonb, after_value jsonb)
LANGUAGE sql STABLE AS $$
 SELECT DISTINCT ON (e.game_id,e.binding_id,e.day,e.code,e.market,e.currency)
  e.game_id,e.id,e.day,e.code,e.market,e.currency,e.observed_at,e.previous_observed_at,e.before_value,e.after_value
 FROM game_yearbook_change_evidence(exit_region,from_day,until_day) e
 ORDER BY e.game_id,e.binding_id,e.day,e.code,e.market,e.currency,
  (e.previous_observed_at IS NOT NULL) DESC,e.observed_at DESC,e.id
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_yearbook_changes(exit_region text, from_day date, until_day date)
RETURNS TABLE(game_id uuid, id uuid, day date, code text, market text, currency text,
 observed_at timestamptz, previous_observed_at timestamptz, before_value jsonb, after_value jsonb)
LANGUAGE sql STABLE AS $$
 SELECT DISTINCT ON (g.id,e.binding_id,e.day,e.code,e.market,e.currency)
  g.id,e.id,e.day,e.code,e.market,e.currency,e.observed_at,e.previous_observed_at,e.before_value,e.after_value
 FROM steam_game_changes e JOIN collection_bindings b ON b.id=e.binding_id
 JOIN game_channel_public g ON g.id=b.game_id JOIN collection_sources s ON s.id=b.source_id
 WHERE e.day>=from_day AND e.day<until_day AND e.observed_at<=transaction_timestamp()
  AND (e.currency<>'' OR (e.market,e.locale)=('us','en'))
  AND (e.egress=exit_region OR (s.namespace,s.provider)=('harvest-v2','steam'))
 ORDER BY g.id,e.binding_id,e.day,e.code,e.market,e.currency,
  (e.previous_observed_at IS NOT NULL) DESC,e.observed_at DESC,e.id
$$;
-- +goose StatementEnd
DROP FUNCTION game_yearbook_change_evidence(text,date,date);
DROP FUNCTION game_yearbook_player_samples(text,date,date);
DROP FUNCTION game_yearbook_player_evidence(text,date,date);
