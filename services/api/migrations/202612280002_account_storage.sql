-- +goose Up
-- One policy for application admission, accounting and changes to product tiers.
CREATE VIEW storage_policy AS
SELECT 'free'::text AS tier, 2000000000::bigint AS limit_bytes, 10000000000::bigint AS weekly_bytes, 2000::bigint AS weekly_files
UNION ALL SELECT 'go',   15000000000,  75000000000, 10000
UNION ALL SELECT 'plus', 50000000000, 250000000000, 30000
UNION ALL SELECT 'pro', 100000000000, 500000000000, 50000;

ALTER TABLE user_storage
    ADD COLUMN upload_week timestamptz,
    ADD COLUMN uploaded_bytes bigint NOT NULL DEFAULT 0 CHECK (uploaded_bytes >= 0),
    ADD COLUMN uploaded_files bigint NOT NULL DEFAULT 0 CHECK (uploaded_files >= 0);

-- Existing physical prefixes are already unique. No object copies or renames.
ALTER TABLE gallery_uploads DISABLE TRIGGER gallery_upload_accounting;
ALTER TABLE gallery_uploads ADD COLUMN content_id uuid,
    ADD COLUMN reserved_week timestamptz NOT NULL DEFAULT date_trunc('week', statement_timestamp(), 'UTC');
UPDATE gallery_uploads SET content_id = image_id;
ALTER TABLE gallery_uploads ENABLE TRIGGER gallery_upload_accounting;
ALTER TABLE gallery_uploads ALTER COLUMN content_id SET NOT NULL,
    ADD CONSTRAINT gallery_content_unique UNIQUE (content_id),
    ADD CONSTRAINT gallery_content_source UNIQUE (user_id, image_id, content_id),
    DROP CONSTRAINT gallery_uploads_image_id_key;
CREATE UNIQUE INDEX gallery_upload_target ON gallery_uploads(image_id) WHERE state = 'pending';
ALTER TABLE gallery_images ADD COLUMN content_id uuid, ADD COLUMN protected boolean NOT NULL DEFAULT false;
UPDATE gallery_images SET content_id=id;
ALTER TABLE gallery_images ALTER COLUMN content_id SET NOT NULL,
    ADD UNIQUE (content_id),
    ADD FOREIGN KEY (user_id, id, content_id) REFERENCES gallery_uploads(user_id, image_id, content_id)
        DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX gallery_protected ON gallery_images(user_id) INCLUDE (original_bytes) WHERE protected;
ALTER TABLE gallery_cleanup RENAME COLUMN image_id TO content_id;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION gallery_abandoned() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO gallery_cleanup(content_id,user_id,environment,original_mime,next_attempt)
    VALUES (NEW.content_id,NEW.user_id,NEW.environment,NEW.resources->'original'->>'mime',
        NEW.expires_at + interval '2 minutes');
    RETURN NULL;
END $$;
-- +goose StatementEnd

-- Only live intents reserve this week. Dropping a pending state releases both
-- dimensions, including across week boundaries, without a second balance.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION gallery_upload_accounting() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    current_week timestamptz := date_trunc('week', statement_timestamp(), 'UTC');
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.state <> 'pending' OR EXISTS (SELECT FROM gallery_cleanup WHERE content_id=NEW.content_id) THEN
            RAISE EXCEPTION 'Invalid upload or retired content';
        END IF;
        INSERT INTO user_storage(user_id,reserved_bytes) VALUES (NEW.user_id,NEW.original_bytes)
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
            AND content_id = OLD.content_id AND folder_id IS NOT DISTINCT FROM OLD.folder_id
            AND resources = OLD.resources AND original_filename = OLD.original_filename
            AND source_url IS NOT DISTINCT FROM OLD.source_url
        ) THEN RAISE EXCEPTION 'Missing or expired gallery image'; END IF;
        UPDATE user_storage s SET reserved_bytes = reserved_bytes - OLD.original_bytes,
            used_bytes = used_bytes + OLD.original_bytes,
            upload_week = current_week,
            uploaded_bytes = CASE WHEN upload_week = current_week THEN uploaded_bytes ELSE 0 END + OLD.original_bytes,
            uploaded_files = CASE WHEN upload_week = current_week THEN uploaded_files ELSE 0 END + 1,
            updated_at = clock_timestamp()
        FROM users u JOIN storage_policy p ON p.tier=u.membership_tier
        WHERE s.user_id=OLD.user_id AND u.id=s.user_id
          AND s.used_bytes <= p.limit_bytes - OLD.original_bytes
          AND (s.upload_week IS DISTINCT FROM current_week OR
              (s.uploaded_bytes <= p.weekly_bytes - OLD.original_bytes AND s.uploaded_files < p.weekly_files));
    ELSE
        UPDATE user_storage SET reserved_bytes = reserved_bytes - OLD.original_bytes,
            updated_at = clock_timestamp() WHERE user_id = OLD.user_id;
    END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'Invalid settlement or missing reservation'; END IF;
    RETURN NULL;
END $$;
-- +goose StatementEnd

CREATE TABLE storage_overages (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    ended_at timestamptz
);
CREATE UNIQUE INDEX storage_open ON storage_overages(user_id) WHERE ended_at IS NULL;
CREATE TABLE storage_reminders (
    episode_id uuid NOT NULL REFERENCES storage_overages(id) ON DELETE CASCADE,
    day_number smallint NOT NULL,
    due_at timestamptz NOT NULL,
    PRIMARY KEY(episode_id,day_number)
);
CREATE INDEX storage_reminders_due ON storage_reminders(due_at);

-- Obligations are effective only for an open episode. No delivery or deletion.
-- +goose StatementBegin
CREATE FUNCTION reconcile_storage(owner_id uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM user_storage s JOIN users u ON u.id=s.user_id
               JOIN storage_policy p ON p.tier=u.membership_tier
               WHERE s.user_id=owner_id AND s.used_bytes > p.limit_bytes) THEN
        WITH started AS (
          INSERT INTO storage_overages(user_id) VALUES(owner_id)
          ON CONFLICT DO NOTHING RETURNING id,started_at
        )
        INSERT INTO storage_reminders(episode_id,day_number,due_at)
        SELECT id,day,started_at+day*interval '24 hours'
        FROM started CROSS JOIN unnest(ARRAY[0,90,150,173,180,203,209]) AS d(day);
    ELSE
        UPDATE storage_overages SET ended_at=clock_timestamp()
        WHERE user_id=owner_id AND ended_at IS NULL;
    END IF;
END $$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE FUNCTION storage_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME='users' THEN
        PERFORM reconcile_storage(NEW.id);
    ELSE
        PERFORM reconcile_storage(NEW.user_id);
    END IF;
    RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER storage_tier_changed AFTER UPDATE OF membership_tier ON users
FOR EACH ROW EXECUTE FUNCTION storage_changed();
CREATE TRIGGER storage_used_changed AFTER INSERT OR UPDATE OF used_bytes ON user_storage
FOR EACH ROW EXECUTE FUNCTION storage_changed();

-- Never infer an earlier start from historic upload dates.
SELECT reconcile_storage(s.user_id) FROM user_storage s JOIN users u ON u.id=s.user_id
JOIN storage_policy p ON p.tier=u.membership_tier WHERE s.used_bytes>p.limit_bytes;

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN
    RAISE EXCEPTION 'Content identities and weekly usage require a forward migration';
END $$;
-- +goose StatementEnd
