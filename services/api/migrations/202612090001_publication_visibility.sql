-- +goose Up
ALTER TABLE games DROP CONSTRAINT games_published_sfw, DROP CONSTRAINT games_content_rating_check;
ALTER TABLE sites DROP CONSTRAINT sites_content_rating_check;
ALTER TABLE catalog_publication_decisions DROP CONSTRAINT catalog_publication_decisions_content_rating_check;
ALTER TABLE catalog_publication_decisions ADD CHECK (content_rating IN ('unreviewed','sfw','nsfw','mixed','adult'));
ALTER TABLE site_navigation_reviews DROP CONSTRAINT site_navigation_reviews_previous_rating_check,
 DROP CONSTRAINT site_navigation_reviews_rating_check,
 ADD CHECK (previous_rating IN ('unreviewed','sfw','nsfw','mixed','adult')),
 ADD CHECK (rating IN ('unreviewed','sfw','nsfw','mixed','adult'));

UPDATE games SET content_rating='nsfw' WHERE content_rating IN ('mixed','adult');
UPDATE sites SET content_rating='nsfw' WHERE content_rating IN ('mixed','adult');
ALTER TABLE games ADD CHECK (content_rating IN ('unreviewed','sfw','nsfw'));
ALTER TABLE sites ADD CHECK (content_rating IN ('unreviewed','sfw','nsfw'));

-- A request may opt in only through a transaction-local setting. Without one,
-- all public SQL consumers (including maintenance callers) read SFW only.
CREATE FUNCTION catalog_public_rating(rating text) RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT rating='sfw' OR (rating='nsfw' AND current_setting('gofurry.content_mode',true) IS NOT DISTINCT FROM 'NSFW') $$;

CREATE VIEW game_channel_published AS
SELECT g.id,g.public_id,g.slug,g.first_published_at,g.intake_display_source,g.published_information,g.content_rating
FROM games g WHERE g.status='published'
 AND EXISTS (SELECT 1 FROM game_published_localizations p WHERE p.game_id=g.id);

CREATE OR REPLACE VIEW game_channel_public AS
SELECT id,public_id,slug,first_published_at,intake_display_source,published_information
FROM game_channel_published WHERE catalog_public_rating(content_rating);

CREATE VIEW site_published_navigation AS
 SELECT id,public_id,slug,status,revision,created_at,updated_at,published_at,archived_at,
  first_published_at,content_rating,primary_category,secondary_categories,navigation_tags,
  operating_status,logo_asset_key,featured_cover_asset_key,
  operating_status IN ('active','read_only') AS discoverable,
  (operating_status IN ('active','read_only') OR operating_status='suspended' AND suspended_visit_allowed) AS visit_allowed
 FROM sites WHERE status='published';

CREATE OR REPLACE VIEW site_public_navigation AS
SELECT * FROM site_published_navigation WHERE catalog_public_rating(content_rating);

CREATE OR REPLACE VIEW game_collection_effective_members AS
SELECT m.collection_id,m.game_id,min(m.position)::integer AS position
FROM (
 SELECT collection_id,game_id,position FROM game_collection_members
 UNION ALL
 SELECT r.collection_id,g.id,NULL::integer FROM game_collection_taxonomy_rules r
 JOIN game_channel_published g ON game_taxonomy_codes(g.published_information) @> ARRAY[r.code]
) m
WHERE NOT EXISTS (SELECT 1 FROM game_collection_exclusions x WHERE x.collection_id=m.collection_id AND x.game_id=m.game_id)
GROUP BY m.collection_id,m.game_id;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION bump_game_taxonomy_collection_revisions() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE before_codes text[];
DECLARE after_codes text[];
DECLARE ids uuid[];
BEGIN
 before_codes:=CASE WHEN OLD.status='published' THEN game_taxonomy_codes(OLD.published_information) ELSE '{}' END;
 after_codes:=CASE WHEN NEW.status='published' THEN game_taxonomy_codes(NEW.published_information) ELSE '{}' END;
 SELECT array_agg(collection_id) INTO ids FROM (
  SELECT collection_id FROM game_collection_taxonomy_rules
   WHERE (code=ANY(before_codes)) IS DISTINCT FROM (code=ANY(after_codes))
     OR (OLD.content_rating<>NEW.content_rating AND (code=ANY(before_codes) OR code=ANY(after_codes)))
  UNION
  SELECT collection_id FROM game_collection_members WHERE game_id=NEW.id
   AND (OLD.status,OLD.content_rating) IS DISTINCT FROM (NEW.status,NEW.content_rating)
 ) affected;
 PERFORM id FROM game_collections WHERE id=ANY(ids) ORDER BY id FOR UPDATE;
 UPDATE game_collections SET revision=revision+1,derived_membership_revision=derived_membership_revision+1,
  updated_at=transaction_timestamp() WHERE id=ANY(ids);
 RETURN NULL;
END;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Restore a verified backup to reverse publication and visibility'; END $$;
-- +goose StatementEnd
