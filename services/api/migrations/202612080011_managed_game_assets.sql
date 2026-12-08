-- +goose Up
CREATE TABLE managed_game_images (
 object_key text PRIMARY KEY CHECK (object_key ~ '^games/images/[0-9a-f]{64}[.]webp$'),
 owner_token uuid NOT NULL DEFAULT uuidv7(),
 ready boolean NOT NULL DEFAULT false,
 width integer NOT NULL CHECK (width BETWEEN 1 AND 1920),
 height integer NOT NULL CHECK (height BETWEEN 1 AND 1920)
);

ALTER TABLE game_assets
 ALTER COLUMN game_source_id DROP NOT NULL,
 ADD CONSTRAINT game_assets_editorial_source_check CHECK ((game_source_id IS NULL)=(platform_code='editorial')),
 ADD FOREIGN KEY (game_id) REFERENCES games(id);
CREATE UNIQUE INDEX game_assets_editorial_identity ON game_assets (game_id,kind,source_identity) WHERE game_source_id IS NULL;

ALTER TABLE game_asset_versions
 ALTER COLUMN binding_id DROP NOT NULL,
 ALTER COLUMN observation_id DROP NOT NULL,
 DROP CONSTRAINT game_asset_versions_scope_key_check,
 DROP CONSTRAINT game_asset_versions_egress_region_check,
 ADD CONSTRAINT game_asset_versions_origin_binding_check CHECK (
  (binding_id IS NULL AND observation_id IS NULL AND scope_key='' AND egress_region='' AND origin='{}'::jsonb)
  OR (binding_id IS NOT NULL AND observation_id IS NOT NULL AND scope_key ~ '^[a-f0-9]{64}$'
      AND egress_region ~ '^[a-z0-9][a-z0-9_-]{0,34}$')
 );
CREATE UNIQUE INDEX game_asset_versions_editorial_version ON game_asset_versions (asset_id) WHERE binding_id IS NULL;

ALTER TABLE game_asset_variants
 ADD COLUMN object_key text REFERENCES managed_game_images(object_key),
 DROP CONSTRAINT game_asset_variants_url_check,
 ADD CONSTRAINT game_asset_variants_location_check CHECK (
  (object_key IS NULL AND url LIKE 'https://%' AND octet_length(url)<=2048)
  OR (object_key IS NOT NULL AND url='')
 );
CREATE INDEX game_asset_variants_managed_image ON game_asset_variants (object_key) WHERE object_key IS NOT NULL;

ALTER TABLE game_asset_presentations
 DROP CONSTRAINT game_asset_presentations_locale_check,
 ADD CONSTRAINT game_asset_presentations_locale_check CHECK (locale IN ('en','zh','und'));
ALTER TABLE game_asset_presentation_items
 DROP CONSTRAINT game_asset_presentation_items_slot_check,
 DROP CONSTRAINT game_asset_presentation_items_cover_position_check,
 ADD CONSTRAINT game_asset_presentation_items_slot_check CHECK (slot IN ('cover','portrait','background','gallery')),
 ADD CONSTRAINT game_asset_presentation_items_single_position_check CHECK (slot='gallery' OR position=0);

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_public_presentation(work uuid, language text) RETURNS SETOF game_asset_presentations
LANGUAGE sql STABLE AS $$
 SELECT p.* FROM game_channel_public g JOIN game_asset_presentations p ON p.game_id=g.id
 WHERE g.id=work AND p.surface='published' AND EXISTS (
  SELECT 1 FROM game_published_localizations l WHERE l.game_id=g.id AND l.revision=p.revision
    AND (p.locale='und' OR l.locale=p.locale))
  AND (p.locale IN (language,'und') OR NOT EXISTS (
   SELECT 1 FROM game_published_localizations exact WHERE exact.game_id=g.id AND exact.locale=language))
 ORDER BY (p.locale=language) DESC,(p.locale='und') DESC,p.locale LIMIT 1
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION game_public_cover(work uuid, language text) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('position',i.position,'role',a.source_role,'thumbnail_url',thumbnail.location,'full_url',full_image.location)
 FROM game_public_presentation(work,language) p
 JOIN game_asset_presentation_items i ON i.game_id=p.game_id AND i.surface=p.surface AND i.locale IN (p.locale,'und')
 JOIN game_asset_versions v ON v.id=i.version_id JOIN game_assets a ON a.id=v.asset_id
 CROSS JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('full','standard','2x','thumbnail')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['full','standard','2x','thumbnail'],t.variant_key) LIMIT 1
 ) full_image
 LEFT JOIN LATERAL (
  SELECT coalesce(object_key,url) AS location FROM game_asset_variants t WHERE t.version_id=v.id AND t.variant_key IN ('thumbnail','standard','2x','full')
  ORDER BY (t.variant_key=i.variant_key) DESC NULLS LAST,
   array_position(ARRAY['thumbnail','standard','2x','full'],t.variant_key) LIMIT 1
 ) thumbnail ON true
 WHERE i.slot='cover' AND a.kind='image'
 ORDER BY (i.locale=p.locale) DESC LIMIT 1
$$;
-- +goose StatementEnd
-- Preserve both bodies when an editor previously saved two different pieces.
-- Existing source observations keep their original two fields.
UPDATE game_draft_rich_details
SET details=(details-'detailed_description')||jsonb_build_object('about_the_game',
 CASE
  WHEN coalesce(details->>'about_the_game','')='' THEN details->>'detailed_description'
  WHEN coalesce(details->>'detailed_description','')='' OR details->>'about_the_game'=details->>'detailed_description' THEN details->>'about_the_game'
  ELSE (details->>'about_the_game')||(details->>'detailed_description')
 END)
WHERE details->>'detailed_description' IS NOT NULL;

UPDATE game_published_localizations
SET rich_details=(rich_details-'detailed_description')||jsonb_build_object('about_the_game',
 CASE
  WHEN coalesce(rich_details->>'about_the_game','')='' THEN rich_details->>'detailed_description'
  WHEN coalesce(rich_details->>'detailed_description','')='' OR rich_details->>'about_the_game'=rich_details->>'detailed_description' THEN rich_details->>'about_the_game'
  ELSE (rich_details->>'about_the_game')||(rich_details->>'detailed_description')
 END)
WHERE rich_details->>'detailed_description' IS NOT NULL;
