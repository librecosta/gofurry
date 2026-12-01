-- +goose Up
CREATE TABLE harvest_v2_result_sync (
 provider text PRIMARY KEY CHECK (provider IN ('steam','web')),
 cursor text NOT NULL DEFAULT '',
 position bigint NOT NULL DEFAULT 0 CHECK (position>=0),
 member_version bigint NOT NULL DEFAULT 0 CHECK (member_version>=0),
 snapshot_page text NOT NULL DEFAULT '',
 snapshot_cursor text NOT NULL DEFAULT '',
 snapshot_position bigint NOT NULL DEFAULT 0 CHECK (snapshot_position>=0),
 snapshot_members bigint NOT NULL DEFAULT 0 CHECK (snapshot_members>=0),
 updated_at timestamptz NOT NULL DEFAULT transaction_timestamp()
);

CREATE TABLE harvest_v2_result_current (
 id uuid NOT NULL UNIQUE CHECK (uuid_extract_version(id)=7),
 provider text NOT NULL REFERENCES harvest_v2_result_sync(provider),
 source_key text NOT NULL CHECK (length(source_key) BETWEEN 1 AND 1024),
 section text NOT NULL CHECK (length(section) BETWEEN 1 AND 96),
 condition_key text NOT NULL CHECK (length(condition_key) BETWEEN 2 AND 2048),
 content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
 position bigint NOT NULL CHECK (position>0),
 observed_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL,
 egress_region text NOT NULL,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) IN ('object','array')),
 PRIMARY KEY (provider,source_key,section,condition_key)
);

CREATE TABLE harvest_v2_result_stage (LIKE harvest_v2_result_current INCLUDING ALL);

CREATE TABLE harvest_v2_result_history (
 id uuid NOT NULL UNIQUE CHECK (uuid_extract_version(id)=7),
 provider text NOT NULL REFERENCES harvest_v2_result_sync(provider),
 position bigint NOT NULL CHECK (position>0),
 source_key text NOT NULL,
 section text NOT NULL,
 condition_key text NOT NULL,
 content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
 operation text NOT NULL CHECK (operation IN ('updated','confirmed','sample','partial')),
 observed_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL,
 egress_region text NOT NULL,
 data jsonb NOT NULL CHECK (jsonb_typeof(data) IN ('object','array')),
 PRIMARY KEY (provider,position)
);
CREATE INDEX harvest_v2_history_source ON harvest_v2_result_history (provider,source_key,section,observed_at DESC);

CREATE TABLE harvest_v2_result_gaps (
 provider text NOT NULL REFERENCES harvest_v2_result_sync(provider),
 cursor text NOT NULL,
 previous_position bigint NOT NULL,
 retained_through bigint NOT NULL,
 reason text NOT NULL CHECK (reason IN ('history_expired','registration_changed','position_invalid')),
 recorded_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY(provider,cursor,reason)
);

-- +goose Down
DROP TABLE harvest_v2_result_gaps;
DROP TABLE harvest_v2_result_history;
DROP TABLE harvest_v2_result_stage;
DROP TABLE harvest_v2_result_current;
DROP TABLE harvest_v2_result_sync;
