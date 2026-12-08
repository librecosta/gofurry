-- +goose Up
ALTER TABLE game_channel_features DROP CONSTRAINT game_channel_features_slot_check;
DROP INDEX game_channel_features_game;
UPDATE game_channel_features SET slot=CASE slot WHEN 'primary' THEN 'showcase_1' WHEN 'secondary_1' THEN 'showcase_2' ELSE 'showcase_3' END
WHERE slot IN ('primary','secondary_1','secondary_2');
ALTER TABLE game_channel_features
 ADD CONSTRAINT game_channel_features_slot_check CHECK (slot IN ('showcase_1','showcase_2','showcase_3','collection_1','collection_2','collection_3')),
 ADD COLUMN position integer NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 4),
 ADD COLUMN starts_at timestamptz,
 ADD COLUMN ends_at timestamptz,
 ADD CHECK (ends_at > starts_at);
CREATE UNIQUE INDEX game_channel_features_showcase ON game_channel_features(entity_id) WHERE slot IN ('showcase_1','showcase_2','showcase_3');


-- +goose Down

DROP INDEX game_channel_features_showcase;
ALTER TABLE game_channel_features DROP CONSTRAINT game_channel_features_slot_check,
 DROP COLUMN position,DROP COLUMN starts_at,DROP COLUMN ends_at;
UPDATE game_channel_features SET slot=CASE slot WHEN 'showcase_1' THEN 'primary' WHEN 'showcase_2' THEN 'secondary_1' ELSE 'secondary_2' END
WHERE slot IN ('showcase_1','showcase_2','showcase_3');
ALTER TABLE game_channel_features ADD CONSTRAINT game_channel_features_slot_check
 CHECK (slot IN ('primary','secondary_1','secondary_2','collection_1','collection_2','collection_3'));
CREATE UNIQUE INDEX game_channel_features_game ON game_channel_features(entity_id) WHERE slot IN ('primary','secondary_1','secondary_2');
