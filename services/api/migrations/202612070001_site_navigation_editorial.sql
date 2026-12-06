-- +goose Up
CREATE TABLE site_navigation_editorial (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
 featured_sites text[] NOT NULL DEFAULT '{}'
  CHECK (cardinality(featured_sites) <= 4 AND navigation_distinct_codes(featured_sites))
);

INSERT INTO site_navigation_editorial (featured_sites)
SELECT ARRAY(
 SELECT s.public_id FROM site_navigation_features f JOIN sites s ON s.id=f.site_id
 ORDER BY array_position(ARRAY['primary','secondary_1','secondary_2'], f.slot)
);

DROP TABLE site_navigation_features;

-- +goose Down
CREATE TABLE site_navigation_features (
 slot text PRIMARY KEY CHECK (slot IN ('primary','secondary_1','secondary_2')),
 site_id uuid UNIQUE CHECK (uuid_extract_version(site_id)=7),
 revision bigint NOT NULL DEFAULT 0 CHECK (revision>=0),
 actor text,
 reason text,
 updated_at timestamptz,
 CHECK ((revision=0 AND site_id IS NULL AND actor IS NULL AND reason IS NULL AND updated_at IS NULL)
  OR (revision>0 AND actor IS NOT NULL AND reason IS NOT NULL AND updated_at IS NOT NULL))
);
INSERT INTO site_navigation_features (slot,site_id,revision,actor,reason,updated_at)
SELECT slot,s.id,CASE WHEN s.id IS NULL THEN 0 ELSE e.revision END,
 CASE WHEN s.id IS NOT NULL THEN 'migration' END,
 CASE WHEN s.id IS NOT NULL THEN 'Restored from ordered Sites editorial' END,
 CASE WHEN s.id IS NOT NULL THEN transaction_timestamp() END
FROM site_navigation_editorial e
CROSS JOIN unnest(ARRAY['primary','secondary_1','secondary_2']) WITH ORDINALITY AS slots(slot,position)
LEFT JOIN sites s ON s.public_id=e.featured_sites[slots.position::integer];

DROP TABLE site_navigation_editorial;
