-- +goose Up
CREATE TABLE user_storage (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    used_bytes bigint NOT NULL DEFAULT 0 CHECK (used_bytes >= 0),
    reserved_bytes bigint NOT NULL DEFAULT 0 CHECK (reserved_bytes >= 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (used_bytes <= 9223372036854775807 - reserved_bytes)
);

-- Resources are a single server-built manifest. Index the original without
-- maintaining a second client-supplied copy of its hash or billing size.
CREATE TABLE gallery_images (
    id uuid PRIMARY KEY CHECK (uuid_extract_version(id) IS NOT DISTINCT FROM 7),
    user_id uuid NOT NULL REFERENCES users(id),
    folder_id uuid,
    original_filename text NOT NULL CHECK (octet_length(original_filename) BETWEEN 1 AND 1024),
    source_url text CHECK (octet_length(source_url) BETWEEN 1 AND 4096),
    resources jsonb NOT NULL CHECK (
        jsonb_typeof(resources) = 'object' AND resources ?& ARRAY['original','thumbnail','preview']
        AND resources->'original' ?& ARRAY['key','mime','bytes','width','height','sha256']
        AND resources->'thumbnail' ?& ARRAY['key','mime','bytes','width','height','sha256']
        AND resources->'preview' ?& ARRAY['key','mime','bytes','width','height','sha256']
    ),
    original_sha256 text GENERATED ALWAYS AS (resources->'original'->>'sha256') STORED NOT NULL,
    original_bytes bigint GENERATED ALWAYS AS ((resources->'original'->>'bytes')::bigint) STORED NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (original_sha256 ~ '^[0-9a-f]{64}$' AND original_bytes > 0),
    FOREIGN KEY (user_id, folder_id) REFERENCES gallery_folders(user_id, id),
    UNIQUE (user_id, original_sha256)
);
CREATE INDEX gallery_image_folder ON gallery_images(user_id, folder_id);

CREATE TABLE gallery_uploads (
    id uuid PRIMARY KEY CHECK (uuid_extract_version(id) IS NOT DISTINCT FROM 7),
    image_id uuid NOT NULL UNIQUE CHECK (uuid_extract_version(image_id) IS NOT DISTINCT FROM 7),
    user_id uuid NOT NULL REFERENCES users(id),
    folder_id uuid,
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','confirmed','cancelled','expired')),
    -- Retain the requested destination in history even after its subtree is gone.
    pending_folder_id uuid GENERATED ALWAYS AS (CASE WHEN state = 'pending' THEN folder_id END) STORED,
    original_filename text NOT NULL CHECK (octet_length(original_filename) BETWEEN 1 AND 1024),
    source_url text CHECK (octet_length(source_url) BETWEEN 1 AND 4096),
    resources jsonb NOT NULL CHECK (
        jsonb_typeof(resources) = 'object' AND resources ?& ARRAY['original','thumbnail','preview']
        AND resources->'original' ?& ARRAY['key','mime','bytes','width','height','sha256']
        AND resources->'thumbnail' ?& ARRAY['key','mime','bytes','width','height','sha256']
        AND resources->'preview' ?& ARRAY['key','mime','bytes','width','height','sha256']
    ),
    original_sha256 text GENERATED ALWAYS AS (resources->'original'->>'sha256') STORED NOT NULL,
    original_bytes bigint GENERATED ALWAYS AS ((resources->'original'->>'bytes')::bigint) STORED NOT NULL,
    environment text NOT NULL CHECK (environment IN ('development','production')),
    issued_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    confirm_before timestamptz NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (issued_at < expires_at AND expires_at < confirm_before),
    CHECK (original_sha256 ~ '^[0-9a-f]{64}$' AND original_bytes > 0),
    FOREIGN KEY (user_id, pending_folder_id) REFERENCES gallery_folders(user_id, id)
);
CREATE UNIQUE INDEX gallery_upload_pending ON gallery_uploads(user_id, original_sha256) WHERE state = 'pending';
CREATE INDEX gallery_upload_folder ON gallery_uploads(user_id, pending_folder_id);
CREATE INDEX gallery_upload_due ON gallery_uploads(confirm_before, user_id) WHERE state = 'pending';

-- Every transition accounts for the same original exactly once, including
-- batch expiry and subtree cancellation. An accounting failure aborts the write.
-- +goose StatementBegin
CREATE FUNCTION gallery_upload_accounting() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.state <> 'pending' THEN
            RAISE EXCEPTION 'Upload must start pending';
        END IF;
        INSERT INTO user_storage(user_id, reserved_bytes) VALUES (NEW.user_id, NEW.original_bytes)
        ON CONFLICT (user_id) DO UPDATE
        SET reserved_bytes = user_storage.reserved_bytes + excluded.reserved_bytes, updated_at = clock_timestamp();
        RETURN NULL;
    END IF;

    IF OLD.state <> 'pending' OR NEW.state = 'pending' OR
       (to_jsonb(NEW) - ARRAY['state','updated_at','pending_folder_id']) <>
       (to_jsonb(OLD) - ARRAY['state','updated_at','pending_folder_id']) THEN
        RAISE EXCEPTION 'Invalid upload transition';
    END IF;
    -- Only a future receipt-verifying transaction may insert the matching image.
    IF NEW.state = 'confirmed' AND (OLD.confirm_before <= clock_timestamp() OR NOT EXISTS (
        SELECT FROM gallery_images WHERE id = OLD.image_id AND user_id = OLD.user_id
        AND folder_id IS NOT DISTINCT FROM OLD.folder_id AND resources = OLD.resources
        AND original_filename = OLD.original_filename AND source_url IS NOT DISTINCT FROM OLD.source_url
    )) THEN
        RAISE EXCEPTION 'Missing or expired gallery image';
    END IF;
    UPDATE user_storage SET reserved_bytes = reserved_bytes - OLD.original_bytes,
        used_bytes = used_bytes + CASE WHEN NEW.state = 'confirmed' THEN OLD.original_bytes ELSE 0 END,
        updated_at = clock_timestamp()
    WHERE user_id = OLD.user_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Missing upload reservation';
    END IF;
    RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER gallery_upload_accounting AFTER INSERT OR UPDATE ON gallery_uploads
FOR EACH ROW EXECUTE FUNCTION gallery_upload_accounting();

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN
    IF EXISTS (SELECT FROM gallery_images) OR EXISTS (SELECT FROM gallery_uploads) OR EXISTS (SELECT FROM user_storage) THEN
        RAISE EXCEPTION 'Restore a verified backup to remove gallery storage data';
    END IF;
END $$;
-- +goose StatementEnd
DROP TABLE gallery_uploads, gallery_images, user_storage;
DROP FUNCTION gallery_upload_accounting();
