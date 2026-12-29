-- +goose Up
CREATE TABLE gallery_folders (
    id uuid PRIMARY KEY DEFAULT uuidv7() CHECK (uuid_extract_version(id) IS NOT DISTINCT FROM 7),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id uuid,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 64 AND octet_length(name) <= 256),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, id),
    FOREIGN KEY (user_id, parent_id) REFERENCES gallery_folders(user_id, id) ON DELETE CASCADE,
    CHECK (parent_id <> id)
);

-- NULL is the virtual root. Fold consistently even on databases with a C locale.
CREATE UNIQUE INDEX gallery_folder_siblings ON gallery_folders
    (user_id, parent_id, casefold(name COLLATE pg_unicode_fast)) NULLS NOT DISTINCT;

-- +goose Down
DROP TABLE gallery_folders;
