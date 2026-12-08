-- +goose Up
ALTER TABLE games ADD COLUMN showcase_eligible boolean NOT NULL DEFAULT false;
UPDATE games SET
 showcase_eligible=CASE WHEN first_published_at IS NULL THEN draft_information->>'showcase_eligible'='true'
 ELSE published_information->>'showcase_eligible'='true' END IS TRUE,
 draft_information=draft_information-'showcase_eligible',
 published_information=published_information-'showcase_eligible'
WHERE draft_information ? 'showcase_eligible' OR published_information ? 'showcase_eligible';

CREATE TABLE game_showcase_recommendations (
 game_id uuid PRIMARY KEY REFERENCES games(id),
 position integer NOT NULL CHECK (position BETWEEN 0 AND 4),
 starts_at timestamptz,
 ends_at timestamptz,
 enabled boolean NOT NULL DEFAULT true,
 revision bigint NOT NULL DEFAULT 1,
 CHECK (ends_at > starts_at)
);
INSERT INTO game_showcase_recommendations (game_id,position,starts_at,ends_at,revision)
SELECT DISTINCT ON (g.id) g.id,f.position,f.starts_at,f.ends_at,f.revision
FROM game_channel_features f JOIN games g ON g.id=f.entity_id
WHERE f.slot IN ('showcase_1','showcase_2','showcase_3')
ORDER BY g.id,(f.ends_at IS NULL OR f.ends_at>statement_timestamp()) DESC,
 (f.starts_at IS NULL OR f.starts_at<=statement_timestamp()) DESC,f.slot;

DELETE FROM game_channel_features WHERE slot IN ('showcase_1','showcase_2','showcase_3');
DROP INDEX game_channel_features_showcase;
ALTER TABLE game_channel_features DROP COLUMN position,DROP COLUMN starts_at,DROP COLUMN ends_at,
 DROP CONSTRAINT game_channel_features_slot_check;
ALTER TABLE game_channel_features ADD CONSTRAINT game_channel_features_slot_check
 CHECK (slot IN ('collection_1','collection_2','collection_3'));

CREATE OR REPLACE VIEW advertising_live AS
SELECT c.campaign_id,c.id AS creative_id,c.locale,c.format,c.title,c.summary,c.target,
 c.object_key,p.still_key,a.placements,a.regions,g.public_id AS game_public_id,
 (a.game_id IS NOT NULL) AS game_linked,
 coalesce((SELECT showcase_eligible FROM games WHERE id=g.id),false) AS game_eligible
FROM advertising_campaigns a JOIN advertising_creatives c ON c.campaign_id=a.id AND c.campaign_revision=a.revision
LEFT JOIN promotion_images p ON p.object_key=c.object_key
LEFT JOIN game_channel_public g ON g.id=a.game_id
WHERE a.enabled AND statement_timestamp()>=a.starts_at AND statement_timestamp()<a.ends_at
 AND (a.game_id IS NULL OR g.id IS NOT NULL);

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Restore a verified backup to reverse Showcase recommendations'; END $$;
-- +goose StatementEnd
