-- +goose Up
ALTER TABLE gallery_images ADD COLUMN taken_at timestamptz,
    ADD COLUMN camera_local boolean NOT NULL DEFAULT false;
CREATE INDEX gallery_taken_order ON gallery_images(user_id,coalesce(taken_at,created_at),id);

-- Only the immutable base and original size participate in a replacement.
-- Do not bind a candidate to a folder that may change during processing.
ALTER TABLE gallery_uploads ADD COLUMN replaces uuid,
    ADD COLUMN previous_bytes bigint NOT NULL DEFAULT 0,
    ADD COLUMN taken_at timestamptz,
    ADD COLUMN camera_local boolean NOT NULL DEFAULT false,
    ADD CHECK ((replaces IS NULL AND previous_bytes=0) OR
               (replaces IS NOT NULL AND replaces<>content_id AND previous_bytes>0 AND folder_id IS NULL));

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION gallery_upload_accounting() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    current_week timestamptz := date_trunc('week', statement_timestamp(), 'UTC');
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.replaces IS NOT NULL AND NOT EXISTS (
            SELECT FROM gallery_images WHERE user_id=NEW.user_id AND id=NEW.image_id
            AND content_id=NEW.replaces AND original_bytes=NEW.previous_bytes
        ) THEN RAISE EXCEPTION 'Invalid replacement base'; END IF;
        IF NEW.state <> 'pending' OR EXISTS (SELECT FROM gallery_cleanup WHERE content_id=NEW.content_id) THEN
            RAISE EXCEPTION 'Invalid upload or retired content';
        END IF;
        INSERT INTO user_storage(user_id,reserved_bytes) VALUES (NEW.user_id,greatest(0,NEW.original_bytes-NEW.previous_bytes))
        ON CONFLICT (user_id) DO UPDATE
        SET reserved_bytes = user_storage.reserved_bytes + excluded.reserved_bytes, updated_at = clock_timestamp();
        RETURN NULL;
    END IF;
    IF OLD.state <> 'pending' OR NEW.state = 'pending' OR
       (to_jsonb(NEW) - ARRAY['state','updated_at','pending_folder_id']) <>
       (to_jsonb(OLD) - ARRAY['state','updated_at','pending_folder_id']) THEN
        RAISE EXCEPTION 'Invalid upload transition';
    END IF;
    IF NEW.state = 'confirmed' THEN
        IF OLD.confirm_before <= statement_timestamp() OR NOT EXISTS (
            SELECT FROM gallery_images WHERE id = OLD.image_id AND user_id = OLD.user_id
            AND content_id = OLD.content_id AND (OLD.replaces IS NOT NULL OR folder_id IS NOT DISTINCT FROM OLD.folder_id)
            AND resources = OLD.resources AND original_filename = OLD.original_filename
            AND (OLD.replaces IS NOT NULL OR source_url IS NOT DISTINCT FROM OLD.source_url)
            AND taken_at IS NOT DISTINCT FROM OLD.taken_at AND camera_local=OLD.camera_local
        ) THEN RAISE EXCEPTION 'Missing or expired gallery image'; END IF;
        UPDATE user_storage s SET reserved_bytes = reserved_bytes - greatest(0,OLD.original_bytes-OLD.previous_bytes),
            used_bytes = used_bytes + (OLD.original_bytes - OLD.previous_bytes),
            upload_week = current_week,
            uploaded_bytes = CASE WHEN upload_week = current_week THEN uploaded_bytes ELSE 0 END + OLD.original_bytes,
            uploaded_files = CASE WHEN upload_week = current_week THEN uploaded_files ELSE 0 END + 1,
            updated_at = clock_timestamp()
        FROM users u JOIN storage_policy p ON p.tier=u.membership_tier
        WHERE s.user_id=OLD.user_id AND u.id=s.user_id
          AND (OLD.original_bytes <= OLD.previous_bytes OR s.used_bytes <= p.limit_bytes - (OLD.original_bytes-OLD.previous_bytes))
          AND (s.upload_week IS DISTINCT FROM current_week OR
              (s.uploaded_bytes <= p.weekly_bytes - OLD.original_bytes AND s.uploaded_files < p.weekly_files));
    ELSE
        UPDATE user_storage SET reserved_bytes = reserved_bytes - greatest(0,OLD.original_bytes-OLD.previous_bytes),
            updated_at = clock_timestamp() WHERE user_id = OLD.user_id;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invalid settlement or missing reservation'; END IF;
    RETURN NULL;
END $$;
-- +goose StatementEnd


-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN
    RAISE EXCEPTION 'Content replacements require a forward migration';
END $$;
-- +goose StatementEnd
