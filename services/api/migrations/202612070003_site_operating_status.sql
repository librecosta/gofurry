-- +goose Up
ALTER TABLE sites
 ADD COLUMN operating_status text NOT NULL DEFAULT 'active'
  CHECK (operating_status IN ('active','suspended','read_only','closed')),
 ADD COLUMN operating_effective_on date,
 ADD COLUMN suspended_visit_allowed boolean NOT NULL DEFAULT false,
 ADD COLUMN operating_status_changed_at timestamptz,
 ADD COLUMN operating_status_changed_by text,
 ADD COLUMN collection_resumed_at timestamptz,
 ADD CHECK (operating_status='suspended' OR NOT suspended_visit_allowed);
ALTER TABLE site_localizations ADD COLUMN operating_note text NOT NULL DEFAULT '' CHECK (char_length(operating_note)<=400);

CREATE OR REPLACE VIEW site_public_history AS
 SELECT id,public_id,slug,status,revision,created_at,updated_at,published_at,archived_at,
  first_published_at,content_rating,legacy_detail,primary_category,secondary_categories,navigation_tags
 FROM sites WHERE status='published' AND (content_rating='sfw' OR (content_rating='unreviewed' AND legacy_detail));

CREATE OR REPLACE VIEW site_public_navigation AS
 SELECT id,public_id,slug,status,revision,created_at,updated_at,published_at,archived_at,
  first_published_at,content_rating,legacy_detail,primary_category,secondary_categories,navigation_tags,
  operating_status,logo_asset_key,featured_cover_asset_key,
  operating_status IN ('active','read_only') AS discoverable,
  (operating_status IN ('active','read_only') OR operating_status='suspended' AND suspended_visit_allowed) AS visit_allowed
 FROM sites WHERE status='published' AND content_rating='sfw';

CREATE VIEW site_collection_members AS
 SELECT id,public_id,collection_resumed_at FROM sites
 WHERE status IN ('draft','published') AND operating_status<>'closed';

-- +goose Down
DROP VIEW site_collection_members,site_public_navigation,site_public_history;
CREATE VIEW site_public_history AS
 SELECT id,public_id,slug,status,revision,created_at,updated_at,published_at,archived_at,
  first_published_at,content_rating,legacy_detail,primary_category,secondary_categories,navigation_tags
 FROM sites WHERE (content_rating='sfw' OR (content_rating='unreviewed' AND legacy_detail)) AND status IN ('published','archived');
CREATE VIEW site_public_navigation AS
 SELECT id,public_id,slug,status,revision,created_at,updated_at,published_at,archived_at,
  first_published_at,content_rating,legacy_detail,primary_category,secondary_categories,navigation_tags
 FROM sites WHERE status='published' AND content_rating='sfw';
ALTER TABLE site_localizations DROP COLUMN operating_note;
ALTER TABLE sites DROP COLUMN operating_status, DROP COLUMN operating_effective_on, DROP COLUMN suspended_visit_allowed,
 DROP COLUMN operating_status_changed_at, DROP COLUMN operating_status_changed_by, DROP COLUMN collection_resumed_at;
