-- +goose Up
ALTER TABLE harvest_v2_result_current ADD COLUMN partial boolean NOT NULL DEFAULT false;
ALTER TABLE harvest_v2_result_stage ADD COLUMN partial boolean NOT NULL DEFAULT false;

-- Consumers that already took a V2-G snapshot did not retain the wire flag.
UPDATE harvest_v2_result_current
SET partial = true
WHERE provider='steam' AND (
 (section IN ('assets','media') AND data->'truncated'='true'::jsonb)
 OR (section='rich_details' AND (
  coalesce(data->'truncated','[]'::jsonb)<>'[]'::jsonb OR coalesce(data->'invalid','[]'::jsonb)<>'[]'::jsonb
 ))
);

-- Revisit current partial Steam evidence skipped by the earlier delta consumer.
DELETE FROM harvest_v2_result_stage WHERE provider='steam';
UPDATE harvest_v2_result_sync
SET cursor='',snapshot_page='',snapshot_cursor='',snapshot_position=0,snapshot_members=0,updated_at=transaction_timestamp()
WHERE provider='steam';

ALTER TABLE game_steam_events DROP CONSTRAINT game_steam_events_event_gid_check,
 DROP CONSTRAINT game_steam_events_game_source_id_egress_region_event_gid_la_key,
 ADD CONSTRAINT game_steam_events_event_gid_check CHECK (event_gid='0' OR event_gid ~ '^[1-9][0-9]{0,19}$'),
 ADD COLUMN occurrence_key text GENERATED ALWAYS AS (
  CASE WHEN event_gid='0' THEN 'announcement/'||announcement_gid ELSE event_gid END
 ) STORED NOT NULL,
 ADD CONSTRAINT game_steam_events_occurrence_key_unique UNIQUE (game_source_id,egress_region,occurrence_key,language);

-- +goose Down
ALTER TABLE game_steam_events DROP CONSTRAINT game_steam_events_occurrence_key_unique,
 DROP COLUMN occurrence_key,
 DROP CONSTRAINT game_steam_events_event_gid_check,
 ADD CONSTRAINT game_steam_events_event_gid_check CHECK (event_gid ~ '^[1-9][0-9]{0,19}$'),
 ADD CONSTRAINT game_steam_events_game_source_id_egress_region_event_gid_la_key UNIQUE (game_source_id,egress_region,event_gid,language);
ALTER TABLE harvest_v2_result_stage DROP COLUMN partial;
ALTER TABLE harvest_v2_result_current DROP COLUMN partial;
