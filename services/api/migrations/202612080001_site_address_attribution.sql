-- +goose Up
-- End open claims at the recorded retirement when available. An older closed
-- record without an operating timeline can only be retired prospectively.
UPDATE site_address_periods p
SET effective_until=greatest(p.effective_from,coalesce(least(s.archived_at,
 CASE WHEN s.operating_status='closed' THEN s.operating_status_changed_at END),transaction_timestamp()))
FROM site_addresses a JOIN sites s ON s.id=a.site_id
WHERE p.address_id=a.id AND p.effective_until IS NULL
 AND (s.status='archived' OR s.operating_status='closed');

-- The last known resumption establishes the current claim's lower bound.
-- There is no recorded start for earlier closures to backfill.
WITH ended AS (
 UPDATE site_address_periods p SET effective_until=s.collection_resumed_at
 FROM site_addresses a JOIN sites s ON s.id=a.site_id
 WHERE p.address_id=a.id AND p.effective_until IS NULL AND p.effective_from<s.collection_resumed_at
 RETURNING p.address_id,p.kind,p.effective_until
)
INSERT INTO site_address_periods(address_id,kind,effective_from)
SELECT address_id,kind,effective_until FROM ended;

DELETE FROM site_web_v2_current c
WHERE NOT EXISTS (
 SELECT 1 FROM site_address_periods p WHERE p.address_id=c.address_id
 AND c.observed_at>=p.effective_from AND (p.effective_until IS NULL OR c.observed_at<p.effective_until)
);

-- Keep confirmations for different claims separate, including when an
-- address is retired and reopened within the same month.
ALTER TABLE site_web_v2_coverage ADD COLUMN address_from timestamptz;
UPDATE site_web_v2_coverage c SET address_from=(
 SELECT max(p.effective_from) FROM site_address_periods p WHERE p.address_id=c.address_id
 AND c.last_confirmed_at>=p.effective_from
 AND (p.effective_until IS NULL OR c.last_confirmed_at<p.effective_until)
);
ALTER TABLE site_web_v2_coverage DROP CONSTRAINT site_web_v2_coverage_pkey;
ALTER TABLE site_web_v2_coverage ADD UNIQUE NULLS NOT DISTINCT
 (site_id,address_id,source_key,capability,scope_key,month,address_from);

DROP VIEW site_collection_members;
ALTER TABLE sites DROP COLUMN collection_resumed_at;
CREATE VIEW site_collection_members AS
 SELECT id,public_id FROM sites WHERE status<>'archived' AND operating_status<>'closed';

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION track_site_address_period() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE at_time timestamptz := transaction_timestamp();
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.active=NEW.active AND OLD.kind=NEW.kind THEN RETURN NEW; END IF;
  UPDATE site_address_periods SET effective_until=greatest(effective_from,at_time)
  WHERE address_id=NEW.id AND effective_until IS NULL;
 END IF;
 IF NEW.active AND EXISTS (
  SELECT 1 FROM site_collection_members WHERE id=NEW.site_id
 ) THEN
  INSERT INTO site_address_periods (address_id,kind,effective_from)
  VALUES (NEW.id,NEW.kind,at_time)
  ON CONFLICT (address_id,effective_from) DO UPDATE SET kind=excluded.kind,effective_until=NULL;
 END IF;
 RETURN NEW;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION retire_site_address_claims() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='archived' OR NEW.operating_status='closed' THEN
  UPDATE site_address_periods p SET effective_until=greatest(p.effective_from,transaction_timestamp())
  FROM site_addresses a WHERE p.address_id=a.id AND a.site_id=NEW.id AND p.effective_until IS NULL;
  DELETE FROM harvest_first_collection WHERE provider='web' AND public_id=NEW.public_id;
 END IF;
 RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER site_address_claims AFTER UPDATE OF status,operating_status ON sites
 FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.operating_status IS DISTINCT FROM NEW.operating_status)
 EXECUTE FUNCTION retire_site_address_claims();

ALTER TABLE catalog_publication_decisions DROP CONSTRAINT catalog_publication_decisions_action_check;
ALTER TABLE catalog_publication_decisions ADD CHECK (
 action IN ('publish','publish_changes','unpublish','archive','restore','block','clear_block','rating')
 OR (entity_kind='site' AND action='restore_draft'));
