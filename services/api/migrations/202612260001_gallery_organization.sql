-- +goose Up
-- Canonically equivalent Unicode input has the same literal search and sort key.
CREATE FUNCTION gallery_fold(text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$ SELECT casefold(normalize($1) COLLATE pg_unicode_fast) $$;

-- C1 allows only HTTP(S) URLs with a host and no userinfo. Extract the
-- authority without its optional port, retaining subdomains and IPv6 literals.
ALTER TABLE gallery_images
    ADD COLUMN author_name text CHECK (char_length(author_name) BETWEEN 1 AND 128 AND octet_length(author_name) <= 512),
    ADD COLUMN source_host text GENERATED ALWAYS AS (
        lower(rtrim(btrim(substring(source_url FROM '^[^:]+://(\[[^]]+\]|[^:/?#]+)'), '[]'), '.') COLLATE pg_unicode_fast)
    ) STORED,
    ADD CONSTRAINT gallery_image_owner UNIQUE (user_id,id);

CREATE INDEX gallery_image_name_order ON gallery_images(user_id,gallery_fold(original_filename),id);
CREATE INDEX gallery_image_size_order ON gallery_images(user_id,original_bytes,id);

CREATE TABLE gallery_tags (
    id uuid PRIMARY KEY DEFAULT uuidv7() CHECK (uuid_extract_version(id) IS NOT DISTINCT FROM 7),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 32 AND octet_length(name) <= 128),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(user_id,id)
);
CREATE UNIQUE INDEX gallery_tag_names ON gallery_tags(user_id,gallery_fold(name));

CREATE TABLE gallery_image_tags (
    user_id uuid NOT NULL,
    image_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    PRIMARY KEY(user_id,image_id,tag_id),
    FOREIGN KEY(user_id,image_id) REFERENCES gallery_images(user_id,id) ON DELETE CASCADE,
    FOREIGN KEY(user_id,tag_id) REFERENCES gallery_tags(user_id,id) ON DELETE CASCADE
);
CREATE INDEX gallery_tag_images ON gallery_image_tags(user_id,tag_id,image_id);

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN
    IF EXISTS (SELECT FROM gallery_tags) OR EXISTS (SELECT FROM gallery_images WHERE author_name IS NOT NULL) THEN
        RAISE EXCEPTION 'Restore a verified backup before removing gallery metadata';
    END IF;
END $$;
-- +goose StatementEnd
DROP TABLE gallery_image_tags,gallery_tags;
DROP INDEX gallery_image_name_order,gallery_image_size_order;
ALTER TABLE gallery_images DROP CONSTRAINT gallery_image_owner, DROP COLUMN author_name, DROP COLUMN source_host;
DROP FUNCTION gallery_fold(text);
