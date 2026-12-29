-- +goose Up
ALTER TABLE game_channel_features DROP CONSTRAINT game_channel_features_slot_check;
ALTER TABLE game_channel_features ADD CONSTRAINT game_channel_features_slot_check
 CHECK (slot IN ('collection_1','collection_2','collection_3','collection_4','collection_5'));
DROP INDEX game_channel_features_collection;
CREATE UNIQUE INDEX game_channel_features_collection ON game_channel_features(entity_id);
INSERT INTO game_channel_features (slot) VALUES ('collection_4'),('collection_5');

-- +goose Down
DELETE FROM game_channel_features WHERE slot IN ('collection_4','collection_5') AND entity_id IS NULL;
ALTER TABLE game_channel_features DROP CONSTRAINT game_channel_features_slot_check;
ALTER TABLE game_channel_features ADD CONSTRAINT game_channel_features_slot_check
 CHECK (slot IN ('collection_1','collection_2','collection_3'));
DROP INDEX game_channel_features_collection;
CREATE UNIQUE INDEX game_channel_features_collection ON game_channel_features(entity_id)
 WHERE slot IN ('collection_1','collection_2','collection_3');
