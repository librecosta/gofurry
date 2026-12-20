-- +goose Up
ALTER TABLE users
    ADD COLUMN avatar_prefix text CHECK (avatar_prefix ~ '^(1|[1-9][0-9]{7})/avatar/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/$'),
    ADD COLUMN avatar_day date,
    ADD COLUMN avatar_changes smallint NOT NULL DEFAULT 0 CHECK (avatar_changes BETWEEN 0 AND 20);
CREATE UNIQUE INDEX users_avatar ON users(avatar_prefix) WHERE avatar_prefix IS NOT NULL;

-- The lifecycle fence outlives profiles, including during storage outages.
CREATE TABLE avatar_uploads (
    id uuid PRIMARY KEY CHECK (uuid_extract_version(id) IS NOT DISTINCT FROM 7),
    user_id uuid NOT NULL REFERENCES account_lifecycle(id),
    object_prefix text NOT NULL CHECK (
        object_prefix ~ '^(1|[1-9][0-9]{7})/avatar/[0-9a-f-]{36}/$' AND split_part(object_prefix, '/', 3) = id::text
    ),
    pending boolean NOT NULL DEFAULT true,
    confirm_before timestamptz NOT NULL,
    next_attempt timestamptz NOT NULL CHECK (next_attempt >= confirm_before),
    attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 10)
);
CREATE UNIQUE INDEX avatar_pending ON avatar_uploads(user_id) WHERE pending;
CREATE INDEX avatar_owner ON avatar_uploads(user_id);
CREATE INDEX avatar_due ON avatar_uploads(next_attempt);

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT FROM avatar_uploads) OR EXISTS (SELECT FROM users WHERE avatar_prefix IS NOT NULL) THEN
        RAISE EXCEPTION 'Finish avatar disposition before downgrade';
    END IF;
END $$;
-- +goose StatementEnd
DROP TABLE avatar_uploads;
ALTER TABLE users DROP COLUMN avatar_prefix, DROP COLUMN avatar_day, DROP COLUMN avatar_changes;
