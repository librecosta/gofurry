-- +goose Up
CREATE INDEX gallery_images_recent ON gallery_images(user_id, created_at DESC, id DESC);
CREATE INDEX gallery_images_by_folder ON gallery_images(user_id, folder_id, created_at DESC, id DESC);

-- +goose Down
DROP INDEX gallery_images_by_folder, gallery_images_recent;
