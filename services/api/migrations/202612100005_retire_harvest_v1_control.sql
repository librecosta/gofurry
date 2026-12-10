-- +goose Up
-- Preserve attributed observations beyond the samples already in the domain history.
WITH attributed AS (
 SELECT DISTINCT ON (o.game_source_id,o.scope->>'egress_region',e.observation_id)
  o.game_source_id,o.scope->>'egress_region' AS exit,(e.observed_at AT TIME ZONE 'UTC')::date AS day,
  e.observation_id,e.players,e.observed_at,o.binding_id
 FROM game_evidence_players e CROSS JOIN LATERAL game_insight_owners(e.source_id,'steam.players',e.observed_at) o
 WHERE e.scope_key=game_insight_scope_hash(o.namespace,o.scope->>'egress_region','players')
 ORDER BY o.game_source_id,o.scope->>'egress_region',e.observation_id,o.binding_id
), missing AS (
 SELECT a.* FROM attributed a WHERE NOT EXISTS (
  SELECT FROM game_player_daily d CROSS JOIN LATERAL jsonb_each(d.samples) p
  WHERE (d.game_source_id,d.egress_region,d.utc_day)=(a.game_source_id,a.exit,a.day) AND p.value->>2=a.observation_id::text
 )
)
INSERT INTO game_player_daily AS existing (game_source_id,egress_region,utc_day,samples)
SELECT game_source_id,exit,day,jsonb_object_agg(observation_id::text,jsonb_build_array(players,observed_at,observation_id,binding_id))
FROM missing GROUP BY game_source_id,exit,day
ON CONFLICT (game_source_id,egress_region,utc_day) DO UPDATE SET samples=existing.samples||excluded.samples;

DROP TRIGGER track_game_player_day ON game_evidence_players;
DROP FUNCTION track_game_player_day();
DROP FUNCTION keep_game_player_sample(game_evidence_players);
DROP FUNCTION game_insight_owners(uuid,text,timestamptz);
DROP VIEW steam_fact_inputs;
DROP TABLE steam_fact_reset_inputs;
DROP TABLE game_evidence_players;
DROP TABLE collection_current;
DROP TABLE collection_gaps;
DROP TABLE collection_consumer;
DROP TABLE collection_plan_bindings;
DROP TABLE collection_plans;
