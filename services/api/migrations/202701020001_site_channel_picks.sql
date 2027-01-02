-- +goose Up
ALTER TABLE site_navigation_editorial
 DROP CONSTRAINT site_navigation_editorial_featured_sites_check,
 ADD CONSTRAINT site_navigation_editorial_featured_sites_check
 CHECK (cardinality(featured_sites) <= 12 AND navigation_distinct_codes(featured_sites));

-- +goose Down
-- Refuse rollback while more than eight picks are saved.
ALTER TABLE site_navigation_editorial
 DROP CONSTRAINT site_navigation_editorial_featured_sites_check,
 ADD CONSTRAINT site_navigation_editorial_featured_sites_check
 CHECK (cardinality(featured_sites) <= 8 AND navigation_distinct_codes(featured_sites));
