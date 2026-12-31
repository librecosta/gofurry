-- +goose Up
ALTER TABLE profile_details ADD COLUMN website text CHECK (
  length(website) BETWEEN 1 AND 2048 AND website ~ '^https?://[^/?#[:space:]]+');

CREATE TABLE profile_follows (
 follower_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 following_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (follower_id, following_id),
 CHECK (follower_id <> following_id)
);
CREATE INDEX follows_outgoing ON profile_follows(follower_id,created_at DESC,following_id);
CREATE INDEX follows_incoming ON profile_follows(following_id,created_at DESC,follower_id);

-- A private viewer can follow, but is absent from public counts and lists.
CREATE VIEW public_relation_users AS
 SELECT a.* FROM community_authors a
 WHERE a.profile AND NOT EXISTS (
  SELECT FROM community_limits l WHERE l.person=a.id AND (l.until_at IS NULL OR l.until_at>now())
 );

-- +goose StatementBegin
CREATE FUNCTION profile_relationship(subject uuid, viewer uuid)
 RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object(
   'following_count',(SELECT count(*) FROM profile_follows f JOIN public_relation_users p ON p.id=f.following_id WHERE f.follower_id=subject),
   'follower_count',(SELECT count(*) FROM profile_follows f JOIN public_relation_users p ON p.id=f.follower_id WHERE f.following_id=subject)
 ) || CASE WHEN viewer IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(
   'following',EXISTS(SELECT FROM profile_follows WHERE follower_id=viewer AND following_id=subject),
   'follows_you',EXISTS(SELECT FROM profile_follows WHERE follower_id=subject AND following_id=viewer),
   'can_follow',viewer<>subject AND NOT EXISTS(SELECT FROM community_limits WHERE person=viewer AND (until_at IS NULL OR until_at>now()))
 ) END
 FROM public_relation_users a WHERE a.id=subject
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION profile_relationship;
DROP VIEW public_relation_users;
DROP TABLE profile_follows;
ALTER TABLE profile_details DROP COLUMN website;
