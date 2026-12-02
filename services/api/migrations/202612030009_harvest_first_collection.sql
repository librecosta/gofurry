-- +goose Up
CREATE TABLE harvest_first_collection (
    provider text NOT NULL CHECK (provider IN ('steam', 'web')),
    public_id text NOT NULL,
    available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '24 hours'),
    attempts integer NOT NULL DEFAULT 0,
    PRIMARY KEY (provider, public_id)
);
CREATE INDEX harvest_first_collection_ready ON harvest_first_collection (available_at);

-- +goose Down
DROP TABLE harvest_first_collection;
