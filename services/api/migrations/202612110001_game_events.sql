-- +goose Up
CREATE TABLE game_events (
    public_id text PRIMARY KEY CHECK (public_id ~ '^[0123456789abcdefghjkmnpqrstvwxyz]{16}$'),
    revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    content_rating text NOT NULL CHECK (content_rating IN ('sfw', 'nsfw')),
    cancelled boolean NOT NULL DEFAULT false,
    localizations jsonb NOT NULL CHECK (jsonb_typeof(localizations) = 'array'),
    category text NOT NULL CHECK (category IN ('game_jam', 'festival', 'community')),
    organizer text NOT NULL,
    format text NOT NULL CHECK (format IN ('online', 'offline', 'hybrid')),
    location text NOT NULL CHECK (format <> 'online' OR location = ''),
    official_url text NOT NULL,
    time_zone text NOT NULL,
    start_date date,
    end_date date,
    start_at timestamptz,
    end_at timestamptz,
    cover_key text REFERENCES managed_game_images(object_key),
    updated_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
    CHECK (status <> 'published' OR jsonb_array_length(localizations) > 0),
    CHECK ((start_date IS NOT NULL AND end_date IS NOT NULL AND start_date < end_date AND start_at IS NULL AND end_at IS NULL)
        OR (start_date IS NULL AND end_date IS NULL AND start_at IS NOT NULL AND end_at IS NOT NULL AND start_at < end_at))
);

CREATE VIEW public_game_events AS
SELECT * FROM game_events WHERE status = 'published' AND catalog_public_rating(content_rating);

-- +goose Down
DROP VIEW public_game_events;
DROP TABLE game_events;
