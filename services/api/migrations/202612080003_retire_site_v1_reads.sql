-- +goose Up
DROP VIEW site_public_history, site_public_navigation;
ALTER TABLE sites DROP COLUMN legacy_detail;

CREATE VIEW site_public_navigation AS
 SELECT id,public_id,slug,status,revision,created_at,updated_at,published_at,archived_at,
  first_published_at,content_rating,primary_category,secondary_categories,navigation_tags,
  operating_status,logo_asset_key,featured_cover_asset_key,
  operating_status IN ('active','read_only') AS discoverable,
  (operating_status IN ('active','read_only') OR operating_status='suspended' AND suspended_visit_allowed) AS visit_allowed
 FROM sites WHERE status='published' AND content_rating='sfw';

-- Historical snapshots and their source records retain exact evidence from before V2.
DROP FUNCTION save_site_technology(uuid,uuid,text);
DROP FUNCTION site_technology_scopes(uuid,uuid,text,uuid);
