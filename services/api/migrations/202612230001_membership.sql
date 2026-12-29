-- +goose Up
ALTER TABLE users ADD COLUMN membership_tier text NOT NULL DEFAULT 'free'
    CHECK (membership_tier IN ('free','go','plus','pro'));

-- +goose Down
ALTER TABLE users DROP COLUMN membership_tier;
