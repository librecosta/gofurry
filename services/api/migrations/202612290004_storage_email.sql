-- +goose Up
-- Keep the existing seven obligations and their inbox evidence. No historical
-- unsubmitted reminder should send a surprise email on deployment.
ALTER TABLE storage_reminders RENAME COLUMN email_sent_at TO email_accepted_at;
ALTER TABLE storage_reminders
    ADD COLUMN message_id uuid NOT NULL DEFAULT uuidv7() UNIQUE,
    ADD COLUMN mail_state text NOT NULL DEFAULT 'pending'
        CHECK (mail_state IN ('pending','submitting','retry','reconciling','unknown','failed','accepted','cancelled')),
    ADD COLUMN mail_attempt smallint NOT NULL DEFAULT 1 CHECK (mail_attempt BETWEEN 1 AND 3),
    ADD COLUMN mail_used bigint, ADD COLUMN mail_limit bigint, ADD COLUMN mail_review_at timestamptz;
UPDATE storage_reminders SET
    mail_state=CASE WHEN email_accepted_at IS NOT NULL THEN 'accepted'
        WHEN cancelled_at IS NOT NULL OR due_at<=now() OR visible_at IS NOT NULL THEN 'cancelled' ELSE 'pending' END,
    blocked_reason=CASE WHEN email_accepted_at IS NULL AND (visible_at IS NOT NULL OR due_at<=now()) THEN 'historical' END,
    retry_at=NULL, attempts=0;
ALTER TABLE storage_reminders ADD CHECK ((mail_state='accepted')=(email_accepted_at IS NOT NULL));
CREATE INDEX storage_mail_due ON storage_reminders(coalesce(retry_at,due_at),message_id)
    WHERE visible_at IS NOT NULL AND mail_state IN ('pending','retry','submitting','reconciling');

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION gallery_end_episode() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE gallery_images SET pending_since=NULL WHERE user_id=NEW.user_id AND pending_since IS NOT NULL;
    UPDATE user_storage SET gallery_version=gallery_version+1 WHERE user_id=NEW.user_id;
    UPDATE storage_reminders SET cancelled_at=statement_timestamp(),retry_at=NULL,
        mail_state=CASE WHEN mail_state IN ('submitting','reconciling') THEN 'unknown'
                        WHEN mail_state IN ('pending','retry') THEN 'cancelled' ELSE mail_state END
    WHERE episode_id=NEW.id AND email_accepted_at IS NULL;
    RETURN NULL;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION gallery_review(owner_id uuid, force_review boolean) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    stamp timestamptz := statement_timestamp();
    episode storage_overages%ROWTYPE;
BEGIN
    IF force_review THEN
        INSERT INTO user_storage(user_id,gallery_version) VALUES(owner_id,1)
        ON CONFLICT(user_id) DO UPDATE SET gallery_version=user_storage.gallery_version+1;
    END IF;
    SELECT * INTO episode FROM storage_overages WHERE user_id=owner_id AND ended_at IS NULL
        AND (force_review OR review_at<=stamp) FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;
    IF stamp >= episode.started_at+interval '4320 hours' THEN
        WITH plan AS MATERIALIZED (SELECT image FROM gallery_plan(owner_id))
        UPDATE gallery_images i SET pending_since=CASE WHEN pending_since IS NULL THEN stamp END
        WHERE i.user_id=owner_id AND (i.pending_since IS NOT NULL)<>(i.id IN (SELECT image FROM plan));
        IF FOUND AND NOT force_review THEN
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
