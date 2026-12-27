-- +goose Up
-- The old reader ordered by name, id. Preserve that order within every
-- sibling group, including the virtual root, without changing updated_at.
ALTER TABLE gallery_folders ADD COLUMN sort_order bigint;
WITH ranked AS (
    SELECT id, row_number() OVER (PARTITION BY user_id, parent_id ORDER BY name, id) * 1024 AS position
    FROM gallery_folders
)
UPDATE gallery_folders f SET sort_order = ranked.position FROM ranked WHERE ranked.id = f.id;
ALTER TABLE gallery_folders
    ALTER COLUMN sort_order SET NOT NULL,
    ALTER COLUMN sort_order SET DEFAULT 1024,
    ADD CONSTRAINT gallery_folder_positive_order CHECK (sort_order > 0);

-- +goose Down
ALTER TABLE gallery_folders DROP COLUMN sort_order;
