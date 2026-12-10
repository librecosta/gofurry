-- +goose Up
ALTER TABLE game_assets
 DROP CONSTRAINT game_assets_game_source_id_external_key_source_family_sourc_key,
 ADD COLUMN source_candidate boolean NOT NULL DEFAULT false,
 ADD COLUMN binding_id uuid REFERENCES collection_bindings(id),
 ADD COLUMN locale text NOT NULL DEFAULT 'und' CHECK (length(locale) BETWEEN 1 AND 35),
 ADD COLUMN store_country text NOT NULL DEFAULT '',
 ADD COLUMN confirmed_at timestamptz,
 ADD COLUMN name text NOT NULL DEFAULT '' CHECK (octet_length(name)<=256),
 ADD COLUMN original_order integer CHECK (original_order>=0),
 ADD COLUMN highlight boolean,
 ADD CONSTRAINT game_assets_candidate_scope CHECK (NOT source_candidate OR
   (binding_id IS NOT NULL AND game_source_id IS NOT NULL AND confirmed_at IS NOT NULL AND store_country <> ''));

DROP INDEX game_assets_editorial_identity;

-- Adopted rows keep the IDs already referenced by presentation and library.
WITH retained AS (
 SELECT version_id AS id FROM game_asset_library
 UNION SELECT version_id FROM game_asset_presentation_items
 UNION SELECT v.id FROM game_asset_versions v JOIN game_asset_variants t ON t.version_id=v.id WHERE t.object_key IS NOT NULL
)
INSERT INTO game_assets (id,game_id,game_source_id,platform_code,external_key,kind,category,source_family,source_role,source_identity,
 binding_id,locale,store_country,name,original_order,highlight)
SELECT v.id,a.game_id,a.game_source_id,a.platform_code,a.external_key,a.kind,a.category,a.source_family,a.source_role,a.source_identity,
 v.binding_id,v.locale,coalesce(v.origin->>'store_country',''),v.name,v.original_order,v.highlight
FROM retained r JOIN game_asset_versions v ON v.id=r.id JOIN game_assets a ON a.id=v.asset_id;

CREATE TEMP TABLE current_game_asset_migration ON COMMIT DROP AS
WITH available AS (
 SELECT m.*
 FROM game_source_media m
 JOIN game_sources s ON s.id=m.game_source_id AND s.active
 JOIN collection_bindings b ON b.id=m.binding_id AND b.effective_until IS NULL
 WHERE m.ruleset='gofurry-steam-media-2' AND m.state IN ('present','confirmed_empty')
), current_media AS (
 SELECT DISTINCT ON (m.game_source_id,m.capability,m.locale,m.store_country) m.*
 FROM available m
 ORDER BY m.game_source_id,m.capability,m.locale,m.store_country,
   (m.namespace='harvest-v2') DESC,m.confirmed_at DESC,m.position DESC,m.id DESC
)
SELECT DISTINCT ON (v.asset_id,m.locale,m.store_country) v.id AS old_id,uuidv7() AS new_id,v.asset_id,v.binding_id,
 m.locale,m.store_country,m.confirmed_at,v.name,v.original_order,v.highlight
FROM current_media latest
JOIN available m ON (m.game_source_id,m.capability,m.locale,m.store_country,m.namespace,m.binding_id)
 = (latest.game_source_id,latest.capability,latest.locale,latest.store_country,latest.namespace,latest.binding_id)
 AND (m.id=latest.id OR latest.payload->>'truncated'='true' AND m.confirmed_at<=latest.confirmed_at)
JOIN game_asset_versions v ON v.binding_id=m.binding_id AND v.observation_id=m.observation_id
 AND v.scope_key=m.scope_key AND v.egress_region=m.egress_region
JOIN game_assets a ON a.id=v.asset_id AND a.game_source_id=m.game_source_id AND a.source_family=m.capability
WHERE latest.state='present' AND m.state='present'
ORDER BY v.asset_id,m.locale,m.store_country,(m.id=latest.id) DESC,m.confirmed_at DESC,m.position DESC,m.id DESC,v.id DESC;

INSERT INTO game_assets (id,game_id,game_source_id,platform_code,external_key,kind,category,source_family,source_role,source_identity,
 source_candidate,binding_id,locale,store_country,confirmed_at,name,original_order,highlight)
SELECT c.new_id,a.game_id,a.game_source_id,a.platform_code,a.external_key,a.kind,a.category,a.source_family,a.source_role,a.source_identity,
 true,c.binding_id,c.locale,c.store_country,c.confirmed_at,c.name,c.original_order,c.highlight
FROM current_game_asset_migration c JOIN game_assets a ON a.id=c.asset_id;

ALTER TABLE game_asset_variants DROP CONSTRAINT game_asset_variants_version_id_fkey;
ALTER TABLE game_asset_presentation_items DROP CONSTRAINT game_asset_presentation_items_version_id_game_id_fkey;
ALTER TABLE game_asset_library DROP CONSTRAINT game_asset_library_version_id_game_id_fkey;

INSERT INTO game_asset_variants (version_id,variant_key,url,object_key,format,source_role,source_asset_id,source_slot,source_digest,source_family,source_order,width,height)
SELECT c.new_id,t.variant_key,t.url,t.object_key,t.format,t.source_role,t.source_asset_id,t.source_slot,t.source_digest,t.source_family,t.source_order,t.width,t.height
FROM current_game_asset_migration c JOIN game_asset_variants t ON t.version_id=c.old_id;

DELETE FROM game_asset_variants t WHERE NOT EXISTS (SELECT FROM game_assets a WHERE a.id=t.version_id);
DROP TABLE game_asset_versions;
DELETE FROM game_assets a WHERE NOT a.source_candidate AND NOT EXISTS (SELECT FROM game_asset_variants t WHERE t.version_id=a.id)
 AND NOT EXISTS (SELECT FROM game_asset_library l WHERE l.version_id=a.id)
 AND NOT EXISTS (SELECT FROM game_asset_presentation_items i WHERE i.version_id=a.id);

CREATE UNIQUE INDEX game_assets_current_identity ON game_assets (game_source_id,source_family,locale,store_country,source_role,source_identity)
 WHERE source_candidate;
CREATE UNIQUE INDEX game_assets_editorial_identity ON game_assets (game_id,kind,source_identity) WHERE game_source_id IS NULL;

ALTER TABLE game_asset_variants RENAME COLUMN version_id TO asset_id;
ALTER TABLE game_asset_variants RENAME CONSTRAINT game_asset_variants_version_id_variant_key_key TO game_asset_variants_asset_id_variant_key_key;
ALTER TABLE game_asset_variants ADD FOREIGN KEY (asset_id) REFERENCES game_assets(id) ON DELETE CASCADE;

ALTER TABLE game_asset_library RENAME COLUMN version_id TO asset_id;
ALTER TABLE game_asset_library ADD FOREIGN KEY (asset_id,game_id) REFERENCES game_assets(id,game_id);

ALTER TABLE game_asset_presentation_items RENAME COLUMN version_id TO asset_id;
ALTER TABLE game_asset_presentation_items RENAME CONSTRAINT game_asset_presentation_items_version_id_variant_key_fkey TO game_asset_presentation_items_asset_id_variant_key_fkey;
ALTER TABLE game_asset_presentation_items ADD FOREIGN KEY (asset_id,game_id) REFERENCES game_assets(id,game_id);

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_public_image(work uuid, language text, requested_slot text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('position',i.position,'role',a.source_role,'thumbnail_url',thumbnail.location,'full_url',full_image.location)
 FROM game_public_presentation(work,language) p
 JOIN game_asset_presentation_items i ON i.game_id=p.game_id AND i.surface=p.surface AND i.locale IN (p.locale,'und')
 JOIN game_assets a ON a.id=i.asset_id
 CROSS JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.asset_id=a.id AND t.variant_key IN ('full','standard','2x','thumbnail')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['full','standard','2x','thumbnail'],t.variant_key) LIMIT 1
 ) full_image
 LEFT JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.asset_id=a.id AND t.variant_key IN ('thumbnail','standard','2x','full')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['thumbnail','standard','2x','full'],t.variant_key) LIMIT 1
 ) thumbnail ON true
 WHERE a.kind='image' AND (i.slot=requested_slot OR
  (requested_slot='showcase_hero' AND i.slot='gallery' AND a.source_role IN ('library_hero','library_hero_2x')))
 ORDER BY (i.locale=p.locale) DESC,i.position LIMIT 1
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_same_asset_resources(first_asset uuid, second_asset uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT NOT EXISTS (
  (SELECT variant_key,url,object_key,format,width,height FROM game_asset_variants WHERE asset_id=first_asset
   EXCEPT SELECT variant_key,url,object_key,format,width,height FROM game_asset_variants WHERE asset_id=second_asset)
  UNION ALL
  (SELECT variant_key,url,object_key,format,width,height FROM game_asset_variants WHERE asset_id=second_asset
   EXCEPT SELECT variant_key,url,object_key,format,width,height FROM game_asset_variants WHERE asset_id=first_asset)
 )
$$;
-- +goose StatementEnd
