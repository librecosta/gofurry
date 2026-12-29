-- +goose Up
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

-- When ANALYZE sees no pending rows PostgreSQL can price a full scan of
-- gallery_upload_target below a keyed probe, even with many unvacuumed
-- entries. Keep the three partial predicates distinct for the planner.
-- State is NOT NULL. All three describe exactly the same live set.
CREATE UNIQUE INDEX gallery_pending_owner ON gallery_uploads(user_id,original_sha256)
    WHERE state IS NOT DISTINCT FROM 'pending';
CREATE INDEX gallery_pending_expiry ON gallery_uploads(confirm_before,user_id)
    WHERE (state='pending') IS TRUE;
DROP INDEX gallery_upload_pending, gallery_upload_due;

-- A large confirmed history should not defer vacuum until another 20%
-- of the table has turned over. Leave the database-wide settings alone.
ALTER TABLE gallery_uploads SET (autovacuum_vacuum_scale_factor=0.01);

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Pending upload predicates require a forward migration'; END $$;
-- +goose StatementEnd
