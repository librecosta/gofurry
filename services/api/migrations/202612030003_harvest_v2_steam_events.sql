-- +goose Up
ALTER TABLE game_steam_events ALTER COLUMN target_id DROP NOT NULL,
 ALTER COLUMN requested_locale DROP NOT NULL;
CREATE INDEX game_steam_event_announcement ON game_steam_events (game_source_id,announcement_gid,language);
ALTER TABLE game_steam_events ADD COLUMN interaction_observed_at timestamptz;

-- +goose Down
DO $$ BEGIN RAISE EXCEPTION 'Harvest V2 Steam Events require a forward repair or a verified restore'; END $$;
