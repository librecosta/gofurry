-- +goose Up
-- Position remains the last durable delta boundary during a membership rebuild.
ALTER TABLE harvest_v2_result_sync
 ADD COLUMN resume_cursor text NOT NULL DEFAULT '',
 ADD COLUMN history_target bigint NOT NULL DEFAULT 0 CHECK (history_target>=0),
 ADD COLUMN snapshot_rows bigint NOT NULL DEFAULT 0 CHECK (snapshot_rows>=0),
 ADD COLUMN snapshot_started_at timestamptz,
 ADD COLUMN last_reset text NOT NULL DEFAULT '',
 ADD COLUMN last_reset_at timestamptz;

-- A new activation must see the full snapshot even when the provider row is unchanged.
ALTER TABLE collection_bindings ADD COLUMN steam_snapshot_applied boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE collection_bindings DROP COLUMN steam_snapshot_applied;
ALTER TABLE harvest_v2_result_sync DROP COLUMN resume_cursor, DROP COLUMN history_target,
 DROP COLUMN snapshot_rows, DROP COLUMN snapshot_started_at, DROP COLUMN last_reset, DROP COLUMN last_reset_at;
