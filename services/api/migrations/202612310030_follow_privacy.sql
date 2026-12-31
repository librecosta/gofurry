-- +goose Up
ALTER TABLE community_preferences
 ADD COLUMN show_following boolean NOT NULL DEFAULT false,
 ADD COLUMN show_followers boolean NOT NULL DEFAULT true;

-- +goose Down
ALTER TABLE community_preferences DROP COLUMN show_following, DROP COLUMN show_followers;
