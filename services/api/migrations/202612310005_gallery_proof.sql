-- +goose Up
SET LOCAL lock_timeout='3s';

-- Keep the generated columns, pending uniqueness and MIME used by every
-- retirement path. Bind the proof to all three server-built descriptions.
-- +goose StatementBegin
CREATE FUNCTION gallery_proof(r jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT jsonb_build_object('original',jsonb_build_object(
        'sha256',r #> '{original,sha256}','bytes',r #> '{original,bytes}','mime',r #> '{original,mime}'),
        'manifest_sha256',encode(sha256(convert_to(r::text,'UTF8')),'hex'))
$$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE FUNCTION gallery_proven(proof jsonb, full_manifest jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT CASE WHEN proof ? 'preview' THEN proof=full_manifest ELSE proof=gallery_proof(full_manifest) END
$$;
-- +goose StatementEnd

ALTER TABLE gallery_uploads DROP CONSTRAINT gallery_uploads_resources_check,
    ADD CONSTRAINT gallery_uploads_resources_check CHECK (
        (state='confirmed' AND resources ? 'manifest_sha256'
         AND resources->'original' ?& ARRAY['mime','bytes','sha256']
         AND resources->>'manifest_sha256' ~ '^[0-9a-f]{64}$') OR (
        jsonb_typeof(resources) = 'object' AND resources ?& ARRAY['original','thumbnail','preview']
        AND resources->'original' ?& ARRAY['key','mime','bytes','width','height','sha256']
        AND resources->'thumbnail' ?& ARRAY['key','mime','bytes','width','height','sha256']
        AND resources->'preview' ?& ARRAY['key','mime','bytes','width','height','sha256']
        )
    ) NOT VALID;

-- The AFTER trigger still verifies the complete OLD manifest against
-- the image produced in the same statement, before settling any bytes.
-- +goose StatementBegin
CREATE FUNCTION gallery_confirm_proof() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.resources<>OLD.resources THEN RAISE EXCEPTION 'Invalid confirmation'; END IF;
    NEW.resources:=gallery_proof(OLD.resources);
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER gallery_confirm_proof BEFORE UPDATE OF state ON gallery_uploads
    FOR EACH ROW WHEN (OLD.state='pending' AND NEW.state='confirmed') EXECUTE FUNCTION gallery_confirm_proof();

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
    -- The only legal history rewrite is a verified, one-way reduction.
    IF OLD.state='confirmed' AND OLD.resources ? 'preview'
       AND NEW.resources=gallery_proof(OLD.resources)
       AND to_jsonb(NEW)-'resources'=to_jsonb(OLD)-'resources'
       AND EXISTS(SELECT FROM gallery_images WHERE user_id=OLD.user_id AND id=OLD.image_id
            AND content_id=OLD.content_id AND resources=OLD.resources) THEN
        RETURN NULL;
    END IF;
    IF OLD.state <> 'pending' OR NEW.state = 'pending' OR
       (to_jsonb(NEW) - ARRAY['state','updated_at','pending_folder_id','resources']) <>
       (to_jsonb(OLD) - ARRAY['state','updated_at','pending_folder_id','resources']) THEN
        RAISE EXCEPTION 'Invalid upload transition';
    END IF;
    IF NEW.state<>'confirmed' AND NEW.resources<>OLD.resources THEN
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

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION retire_gallery_batch(owner_id uuid) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
    moved integer;
    batch uuid[];
BEGIN
    IF NOT EXISTS (SELECT FROM account_lifecycle WHERE id=owner_id
            AND (state='deleted' OR close_at<=statement_timestamp()) FOR UPDATE) THEN
        RAISE EXCEPTION 'Account not retired';
    END IF;
    IF NOT EXISTS(SELECT FROM users WHERE id=owner_id) THEN RETURN true; END IF;
    DELETE FROM share_items WHERE ctid=ANY(ARRAY(
        SELECT ctid FROM share_items WHERE owner=owner_id LIMIT 2000));
    GET DIAGNOSTICS moved = ROW_COUNT;
    IF moved=2000 THEN RETURN false; END IF;
    DELETE FROM album_members WHERE ctid=ANY(ARRAY(
        SELECT ctid FROM album_members WHERE owner=owner_id LIMIT 2000));
    GET DIAGNOSTICS moved = ROW_COUNT;
    IF moved=2000 THEN RETURN false; END IF;
    DELETE FROM gallery_image_tags WHERE ctid=ANY(ARRAY(
        SELECT ctid FROM gallery_image_tags WHERE user_id=owner_id LIMIT 2000));
    GET DIAGNOSTICS moved = ROW_COUNT;
    IF moved=2000 THEN RETURN false; END IF;
    DELETE FROM gallery_shares WHERE ctid=ANY(ARRAY(
        SELECT ctid FROM gallery_shares WHERE owner=owner_id LIMIT 500));
    GET DIAGNOSTICS moved = ROW_COUNT;
    IF moved=500 THEN RETURN false; END IF;
    DELETE FROM inbox_state WHERE ctid=ANY(ARRAY(
        SELECT ctid FROM inbox_state WHERE owner=owner_id LIMIT 1000));
    GET DIAGNOSTICS moved = ROW_COUNT;
    IF moved=1000 THEN RETURN false; END IF;
    DELETE FROM inbox_events WHERE ctid=ANY(ARRAY(
        SELECT ctid FROM inbox_events WHERE owner=owner_id LIMIT 500));
    GET DIAGNOSTICS moved = ROW_COUNT;
    IF moved=500 THEN RETURN false; END IF;
    DELETE FROM inbox_membership WHERE ctid=ANY(ARRAY(
        SELECT ctid FROM inbox_membership WHERE owner=owner_id LIMIT 500));
    GET DIAGNOSTICS moved = ROW_COUNT;
    IF moved=500 THEN RETURN false; END IF;
    DELETE FROM storage_overages WHERE ctid=ANY(ARRAY(
        SELECT ctid FROM storage_overages WHERE user_id=owner_id LIMIT 200));
    GET DIAGNOSTICS moved = ROW_COUNT;
    IF moved=200 THEN RETURN false; END IF;
    UPDATE support_tickets SET owner=NULL WHERE ctid=ANY(ARRAY(
        SELECT ctid FROM support_tickets WHERE owner=owner_id LIMIT 500));
    GET DIAGNOSTICS moved = ROW_COUNT;
    IF moved=500 THEN RETURN false; END IF;

    -- Pending and current confirmed versions retain their own grant horizon.
    -- Cancelled/expired intents already passed through gallery_abandoned.
    batch:=ARRAY(SELECT content_id FROM gallery_uploads WHERE user_id=owner_id ORDER BY image_id,content_id LIMIT 500);
    IF EXISTS (SELECT FROM gallery_images i JOIN gallery_uploads u ON u.content_id=i.content_id
        WHERE i.content_id=ANY(batch) AND (u.state<>'confirmed' OR NOT gallery_proven(u.resources,i.resources))) THEN
        RAISE EXCEPTION 'Invalid gallery provenance';
    END IF;
    INSERT INTO gallery_cleanup(content_id,user_id,environment,original_mime,next_attempt)
        SELECT content_id,user_id,environment,resources->'original'->>'mime',expires_at+interval '2 minutes'
        FROM gallery_uploads WHERE user_id=owner_id AND content_id=ANY(batch) AND state IN ('pending','confirmed');
    DELETE FROM gallery_images WHERE user_id=owner_id AND content_id=ANY(batch);
    DELETE FROM gallery_uploads WHERE user_id=owner_id AND content_id=ANY(batch);
    IF EXISTS (SELECT FROM gallery_uploads WHERE user_id=owner_id) THEN RETURN false; END IF;
    IF EXISTS(SELECT FROM gallery_images WHERE user_id=owner_id) THEN
        RAISE EXCEPTION 'Missing gallery provenance';
    END IF;

    -- The profile cascade can handle at most one normal library (1000
    -- tags and 1000 folders). Trash can exceed that cap. Trim leaves first.
    IF NOT EXISTS(SELECT FROM gallery_folders WHERE user_id=owner_id OFFSET 1000) THEN
        RETURN true;
    END IF;
    DELETE FROM gallery_folders WHERE id=ANY(ARRAY(
        SELECT f.id FROM gallery_folders f
        LEFT JOIN gallery_folders d ON d.user_id=f.user_id AND d.parent_id=f.id
        WHERE f.user_id=owner_id AND d.id IS NULL
        LIMIT 500)) AND user_id=owner_id;
    RETURN NOT EXISTS (SELECT FROM gallery_folders WHERE user_id=owner_id OFFSET 1000);
END $$;
-- +goose StatementEnd

-- One resumable primary-key pass. No table rewrite, no index of legacy
-- rows. A lock timeout rolls back both the cursor and the batch.
CREATE TABLE gallery_proof_progress (
    singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
    cursor_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    converted bigint NOT NULL DEFAULT 0, anomalies bigint NOT NULL DEFAULT 0,
    finished boolean NOT NULL DEFAULT false
);
INSERT INTO gallery_proof_progress DEFAULT VALUES;
-- +goose StatementBegin
CREATE FUNCTION compact_gallery_proofs() RETURNS void LANGUAGE plpgsql AS $$
DECLARE marker uuid; ids uuid[]; moved int; expected int;
BEGIN
    SELECT cursor_id INTO marker FROM gallery_proof_progress WHERE NOT finished FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN RETURN; END IF;
    ids:=ARRAY(SELECT id FROM gallery_uploads WHERE id>marker ORDER BY id LIMIT 500 FOR UPDATE);
    SELECT count(*) INTO expected FROM gallery_uploads WHERE id=ANY(ids) AND state='confirmed' AND resources ? 'preview';
    UPDATE gallery_uploads u SET resources=gallery_proof(u.resources)
    FROM gallery_images i WHERE u.id=ANY(ids) AND u.state='confirmed' AND u.resources ? 'preview'
        AND i.id=u.image_id AND i.user_id=u.user_id AND i.content_id=u.content_id AND u.resources=i.resources
        AND NOT EXISTS(SELECT FROM gallery_cleanup c WHERE c.content_id=u.content_id);
    GET DIAGNOSTICS moved = ROW_COUNT;
    UPDATE gallery_proof_progress SET cursor_id=coalesce(ids[cardinality(ids)],marker),
        converted=converted+moved,anomalies=anomalies+expected-moved,finished=cardinality(ids)<500;
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Gallery provenance requires a forward migration'; END $$;
-- +goose StatementEnd
