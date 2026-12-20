-- +goose Up
-- Only the number survives final disposition. Runtime never updates this table.
CREATE TABLE allocated_uids (
    uid integer PRIMARY KEY CHECK (uid = 1 OR uid BETWEEN 10000000 AND 99999999)
);

-- This row also serializes first provisioning with delivery before first login.
CREATE TABLE account_lifecycle (
    id uuid PRIMARY KEY CHECK (uuid_extract_version(id) IS NOT DISTINCT FROM 7),
    revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
    state text NOT NULL DEFAULT 'active' CHECK (state IN ('active','deleting','deleted')),
    close_at timestamptz,
    retry_at timestamptz,
    retired_at timestamptz,
    CHECK ((state = 'deleted') = (retired_at IS NOT NULL)),
    CHECK (retry_at IS NULL OR close_at IS NOT NULL)
);
CREATE INDEX account_closure_due ON account_lifecycle (close_at) WHERE close_at IS NOT NULL;
CREATE INDEX account_retirement ON account_lifecycle (retired_at) WHERE retired_at IS NOT NULL;

CREATE TABLE users (
    id uuid PRIMARY KEY REFERENCES account_lifecycle(id),
    uid integer NOT NULL UNIQUE REFERENCES allocated_uids(uid),
    display_name text CHECK (octet_length(display_name) BETWEEN 1 AND 1024),
    display_name_changed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((display_name IS NULL) = (display_name_changed_at IS NULL))
);

CREATE TABLE user_sessions (
    digest bytea PRIMARY KEY CHECK (octet_length(digest) = 32),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    vault bytea NOT NULL,
    generation bigint NOT NULL DEFAULT 1 CHECK (generation > 0),
    expires_at timestamptz NOT NULL,
    lease_until timestamptz,
    revoke_at timestamptz
);
CREATE INDEX user_sessions_owner ON user_sessions (user_id);
CREATE INDEX user_sessions_expiry ON user_sessions (expires_at);
CREATE INDEX user_sessions_logout ON user_sessions (revoke_at) WHERE revoke_at IS NOT NULL;

-- +goose Down
-- Never silently lose allocated numbers or unfinished dispositions.
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT FROM allocated_uids) OR EXISTS (SELECT FROM account_lifecycle) THEN
        RAISE EXCEPTION 'Product account data exists';
    END IF;
END $$;
-- +goose StatementEnd
DROP TABLE user_sessions, users, account_lifecycle, allocated_uids;
