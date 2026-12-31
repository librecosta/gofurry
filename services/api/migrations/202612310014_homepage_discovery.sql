-- +goose Up
ALTER TABLE homepage_editorial
 DROP CONSTRAINT homepage_editorial_featured_sites_check,
 DROP CONSTRAINT homepage_editorial_featured_games_check;

-- +goose Down
-- Refuse rollback if the live lists no longer fit. Never truncate an editor's picks.
ALTER TABLE homepage_editorial
 ADD CONSTRAINT homepage_editorial_featured_sites_check CHECK (cardinality(featured_sites)<=12),
 ADD CONSTRAINT homepage_editorial_featured_games_check CHECK (cardinality(featured_games)<=12);
