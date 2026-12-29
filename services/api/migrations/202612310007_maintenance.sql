-- +goose Up
SET LOCAL lock_timeout='3s';
-- next_attempt is the compare-and-set token both during a lease and on
-- retry. Only an unacknowledged claim keeps leased=true after its deadline.
ALTER TABLE gallery_cleanup ADD COLUMN leased boolean NOT NULL DEFAULT false;
CREATE TABLE gallery_sweeps (
    environment text PRIMARY KEY CHECK(environment IN ('development','production')),
    running_until timestamptz, finished_at timestamptz,
    catching_up boolean NOT NULL DEFAULT false, due_sample integer NOT NULL DEFAULT 0,
    claimed integer NOT NULL DEFAULT 0, first_pass integer NOT NULL DEFAULT 0,
    completed integer NOT NULL DEFAULT 0, failures integer NOT NULL DEFAULT 0,
    duration_ms integer NOT NULL DEFAULT 0
);
INSERT INTO gallery_sweeps(environment) VALUES ('development'),('production');

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Maintenance leases require a forward migration'; END $$;
-- +goose StatementEnd
