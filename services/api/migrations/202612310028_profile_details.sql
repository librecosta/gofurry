-- +goose Up
-- Use the existing leased identity upload queue, with independent pending slots.
ALTER TABLE avatar_uploads DROP CONSTRAINT avatar_uploads_check,
 ADD CONSTRAINT avatar_uploads_path CHECK (
   object_prefix ~ '^(1|[1-9][0-9]{7})/(avatar|cover)/[0-9a-f-]{36}/$'
   AND split_part(object_prefix,'/',3)=id::text);
DROP INDEX avatar_pending;
CREATE UNIQUE INDEX avatar_pending ON avatar_uploads(user_id,split_part(object_prefix,'/',2)) WHERE pending;

CREATE TABLE profile_details (
 owner uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 bio text CHECK (char_length(bio) BETWEEN 1 AND 200 AND
    char_length(bio)-char_length(replace(bio,E'\n','')) <= 4 AND
    replace(bio,E'\n','') !~ U&'[\0001-\001f\007f-\009f\00ad\061c\200b\200e\200f\2028-\202e\2060-\206f\feff]' AND
    bio !~ U&'(^|[[:space:]\200c\200d])[\200c\200d]|[\200c\200d]($|[[:space:]])'),
 cover_prefix text UNIQUE CHECK (cover_prefix ~ '^(1|[1-9][0-9]{7})/cover/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/$'),
 cover_width integer, cover_height integer, framing jsonb,
 cover_revision bigint NOT NULL DEFAULT 0,
 cover_day date, changes smallint NOT NULL DEFAULT 0 CHECK (changes BETWEEN 0 AND 20),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((cover_prefix IS NULL AND cover_width IS NULL AND cover_height IS NULL AND framing IS NULL)
   OR (cover_prefix IS NOT NULL AND cover_width IS NOT NULL AND cover_height IS NOT NULL
   AND cover_width BETWEEN 1 AND 2560 AND cover_height BETWEEN 1 AND 2560
   AND framing IS NOT NULL AND framing @> '{"version":1}' AND framing ?& ARRAY['desktop','mobile']))
);

-- +goose StatementBegin
CREATE FUNCTION retire_profile_cover() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE asset uuid; deadline timestamptz;
BEGIN
 IF OLD.cover_prefix IS NOT NULL AND (TG_OP='DELETE' OR OLD.cover_prefix IS DISTINCT FROM NEW.cover_prefix) THEN
   asset:=split_part(OLD.cover_prefix,'/',3)::uuid;
   deadline:=uuid_extract_timestamp(asset)+interval '15 minutes';
   INSERT INTO avatar_uploads(id,user_id,object_prefix,pending,confirm_before,next_attempt)
   VALUES(asset,OLD.owner,OLD.cover_prefix,false,deadline,greatest(clock_timestamp(),deadline));
 END IF;
 RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER retire_cover AFTER UPDATE OF cover_prefix OR DELETE ON profile_details
 FOR EACH ROW EXECUTE FUNCTION retire_profile_cover();

-- One projection for the owner and the public profile. Never expose object paths.
CREATE VIEW profile_presentation AS
 SELECT u.id,u.uid,a.profile,
 jsonb_build_object('joined',u.created_at,'bio',d.bio,'cover',
   CASE WHEN d.cover_prefix IS NOT NULL THEN jsonb_build_object(
    'asset',split_part(d.cover_prefix,'/',3),'width',d.cover_width,'height',d.cover_height,'framing',d.framing) END) AS presentation,
 coalesce(d.cover_revision,0) AS revision
 FROM users u JOIN community_authors a ON a.id=u.id LEFT JOIN profile_details d ON d.owner=u.id;

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN
 IF EXISTS(SELECT FROM profile_details WHERE cover_prefix IS NOT NULL OR bio IS NOT NULL)
    OR EXISTS(SELECT FROM avatar_uploads WHERE split_part(object_prefix,'/',2)='cover') THEN
   RAISE EXCEPTION 'Clear profile data and drain cover work before downgrade';
 END IF;
END $$;
-- +goose StatementEnd
DROP VIEW profile_presentation;
DROP TABLE profile_details;
DROP FUNCTION retire_profile_cover();
DROP INDEX avatar_pending;
CREATE UNIQUE INDEX avatar_pending ON avatar_uploads(user_id) WHERE pending;
ALTER TABLE avatar_uploads DROP CONSTRAINT avatar_uploads_path,
 ADD CONSTRAINT avatar_uploads_check CHECK (
   object_prefix ~ '^(1|[1-9][0-9]{7})/avatar/[0-9a-f-]{36}/$' AND split_part(object_prefix,'/',3)=id::text);
