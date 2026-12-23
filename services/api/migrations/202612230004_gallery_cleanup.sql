-- +goose Up
-- Survives profile removal. Only immutable image identities are deletable.
CREATE TABLE gallery_cleanup (
    image_id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES account_lifecycle(id),
    environment text NOT NULL CHECK (environment IN ('development','production')),
    original_mime text NOT NULL,
    next_attempt timestamptz NOT NULL,
    swept boolean NOT NULL DEFAULT false,
    attempts integer NOT NULL DEFAULT 0
);
CREATE INDEX gallery_cleanup_due ON gallery_cleanup(environment,next_attempt);
CREATE INDEX gallery_cleanup_owner ON gallery_cleanup(user_id);
CREATE INDEX gallery_upload_recent ON gallery_uploads(user_id,issued_at);
CREATE INDEX gallery_upload_history ON gallery_uploads(updated_at) WHERE state IN ('cancelled','expired');

-- +goose StatementBegin
CREATE FUNCTION gallery_abandoned() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO gallery_cleanup(image_id,user_id,environment,original_mime,next_attempt)
    VALUES (NEW.image_id,NEW.user_id,NEW.environment,NEW.resources->'original'->>'mime',
        NEW.expires_at + interval '2 minutes');
    RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER gallery_abandoned AFTER UPDATE OF state ON gallery_uploads
FOR EACH ROW WHEN (NEW.state IN ('cancelled','expired')) EXECUTE FUNCTION gallery_abandoned();

INSERT INTO gallery_cleanup(image_id,user_id,environment,original_mime,next_attempt)
SELECT image_id,user_id,environment,resources->'original'->>'mime',expires_at + interval '2 minutes'
FROM gallery_uploads WHERE state IN ('cancelled','expired');

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN
    IF EXISTS (SELECT FROM gallery_cleanup) THEN
        RAISE EXCEPTION 'Finish gallery cleanup before rollback';
    END IF;
END $$;
-- +goose StatementEnd
DROP TRIGGER gallery_abandoned ON gallery_uploads;
DROP FUNCTION gallery_abandoned();
DROP INDEX gallery_upload_history, gallery_upload_recent;
DROP TABLE gallery_cleanup;
