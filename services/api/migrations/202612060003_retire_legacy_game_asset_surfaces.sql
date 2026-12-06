-- +goose Up
DELETE FROM game_asset_presentations WHERE surface IN ('legacy_draft', 'legacy_published');

ALTER TABLE game_asset_presentations
 DROP CONSTRAINT game_asset_presentations_surface_check,
 ADD CONSTRAINT game_asset_presentations_surface_check CHECK (surface IN ('draft', 'published'));

ALTER TABLE game_asset_presentation_items
 DROP CONSTRAINT game_asset_presentation_items_check,
 DROP CONSTRAINT game_asset_presentation_items_slot_check,
 ADD CONSTRAINT game_asset_presentation_items_slot_check CHECK (slot IN ('cover', 'gallery')),
 ADD CONSTRAINT game_asset_presentation_items_cover_position_check CHECK (slot <> 'cover' OR position = 0);
