-- +goose Up
-- A balance or reminder is never deletion authority. Recovery candidates
-- can be retired only after final account closure, even if accounting drifts.
-- +goose StatementBegin
CREATE FUNCTION protect_gallery_recovery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT FROM account_lifecycle WHERE id=OLD.user_id
            AND (state='deleted' OR close_at<=statement_timestamp())) THEN
        RAISE EXCEPTION 'Recovery items cannot be purged';
    END IF;
    RETURN OLD;
END $$;
-- +goose StatementEnd
CREATE TRIGGER protect_gallery_recovery BEFORE DELETE ON gallery_images
    FOR EACH ROW WHEN (OLD.pending_since IS NOT NULL) EXECUTE FUNCTION protect_gallery_recovery();

-- Only the lifecycle worker holds the exclusive owner fence across a batch.
-- Child-first deletion also bounds fan-out for widely shared images.
-- +goose StatementBegin
CREATE FUNCTION retire_gallery_batch(owner_id uuid) RETURNS boolean LANGUAGE plpgsql AS $$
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
        WHERE i.content_id=ANY(batch) AND (u.state<>'confirmed' OR u.resources<>i.resources)) THEN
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

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION gallery_review(owner_id uuid, force_review boolean) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    stamp timestamptz := statement_timestamp();
    episode storage_overages%ROWTYPE;
BEGIN
    SELECT * INTO episode FROM storage_overages WHERE user_id=owner_id AND ended_at IS NULL
        AND (force_review OR review_at<=stamp) FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;
    IF stamp >= episode.started_at+interval '4320 hours' THEN
        WITH plan AS MATERIALIZED (SELECT image FROM gallery_plan(owner_id))
        UPDATE gallery_images i SET pending_since=CASE WHEN pending_since IS NULL THEN stamp END
        WHERE i.user_id=owner_id AND (i.pending_since IS NOT NULL)<>(i.id IN (SELECT image FROM plan));
        IF FOUND THEN
            UPDATE user_storage SET gallery_version=gallery_version+1 WHERE user_id=owner_id;
        END IF;
        UPDATE gallery_uploads u SET state='cancelled',updated_at=stamp
        FROM gallery_images i WHERE u.user_id=owner_id AND i.user_id=owner_id AND i.pending_since IS NOT NULL
            AND u.state='pending' AND u.replaces=i.content_id;
    END IF;
    -- Only the visibility transition publishes an inbox event. Submission
    -- retries and personal inbox state are independent of this schedule.
    UPDATE storage_reminders SET visible_at=stamp
    WHERE episode_id=episode.id AND due_at<=stamp AND cancelled_at IS NULL AND visible_at IS NULL;
    UPDATE storage_overages SET review_at=least(stamp+interval '24 hours',
        (SELECT min(due_at) FROM storage_reminders
          WHERE episode_id=episode.id AND cancelled_at IS NULL AND visible_at IS NULL),
        CASE WHEN episode.started_at+interval '4320 hours'>stamp THEN episode.started_at+interval '4320 hours' END)
    WHERE id=episode.id;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION gallery_changed(owner_id uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO user_storage(user_id,gallery_version) VALUES(owner_id,1)
        ON CONFLICT(user_id) DO UPDATE SET gallery_version=user_storage.gallery_version+1;
    PERFORM gallery_review(owner_id,true);
END $$;
-- +goose StatementEnd

-- A tier change can alter the export plan before any image enters recovery.
-- +goose StatementBegin
CREATE FUNCTION gallery_tier_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM gallery_changed(NEW.id);
    RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER tier_export AFTER UPDATE OF membership_tier ON users FOR EACH ROW
WHEN (NEW.membership_tier<>OLD.membership_tier) EXECUTE FUNCTION gallery_tier_changed();

-- No foreign key to the profile. Never retain manifests or object locations.
CREATE TABLE storage_repairs (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    owner uuid NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    previous_used bigint NOT NULL, previous_reserved bigint NOT NULL,
    actual_used bigint NOT NULL, actual_reserved bigint NOT NULL
);

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Use a forward change for gallery integrity'; END $$;
-- +goose StatementEnd
