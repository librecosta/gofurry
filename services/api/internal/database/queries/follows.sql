-- name: Follow :exec
INSERT INTO profile_follows(follower_id,following_id)
SELECT sqlc.arg(viewer)::uuid,u.id FROM public_relation_users u
WHERE u.uid=sqlc.arg(uid) AND u.id<>sqlc.arg(viewer)
ON CONFLICT DO NOTHING;

-- name: Unfollow :exec
DELETE FROM profile_follows f USING users u
WHERE f.follower_id=sqlc.arg(viewer) AND f.following_id=u.id AND u.uid=sqlc.arg(uid);

-- name: Relationship :one
SELECT coalesce((SELECT profile_relationship(u.id,sqlc.arg(viewer)::uuid)
 FROM public_relation_users u WHERE u.uid=sqlc.arg(uid)), '{}'::jsonb)::jsonb AS summary;

-- name: RelationList :one
-- Only the authenticated management action passes manage=true. Resolve the owner
-- before expanding edges. The stable cursor never contains a database key.
WITH subject AS (
 SELECT sqlc.arg(manage)::boolean AS manage, sqlc.narg(viewer)::uuid AS viewer,
  NOT EXISTS(SELECT FROM community_limits WHERE person=sqlc.narg(viewer) AND (until_at IS NULL OR until_at>now())) AS allowed,
  u.id FROM users u WHERE (sqlc.arg(manage) AND u.id=sqlc.narg(viewer)) OR
  (NOT sqlc.arg(manage) AND u.uid=sqlc.arg(uid) AND EXISTS(SELECT FROM public_relation_users a WHERE a.id=u.id))
), edges AS (
 SELECT f.created_at,f.following_id AS person FROM profile_follows f JOIN subject s ON s.id=f.follower_id WHERE sqlc.arg(outgoing)::boolean
 UNION ALL
 SELECT f.created_at,f.follower_id FROM profile_follows f JOIN subject s ON s.id=f.following_id WHERE NOT sqlc.arg(outgoing)
), batch AS MATERIALIZED (
 SELECT e.created_at, u.uid, u.id, a.name, a.avatar_prefix
 FROM edges e JOIN users u ON u.id=e.person LEFT JOIN public_relation_users a ON a.id=u.id
 WHERE (a.id IS NOT NULL OR sqlc.arg(manage))
 AND (sqlc.arg(after_uid)::int=0 OR (e.created_at,u.uid)<(sqlc.arg(stamp)::timestamptz,sqlc.arg(after_uid)::int))
 ORDER BY e.created_at DESC,u.uid DESC LIMIT 21
), items AS (
 SELECT b.created_at,b.uid,
 jsonb_build_object('uid',b.uid,'stamp',b.created_at)
 || CASE WHEN b.name IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(
   'name',b.name,'avatar',nullif(sqlc.arg(avatar_base)::text,'')||b.avatar_prefix||'64.webp',
   'bio',left(split_part(d.bio,E'\n',1),100)) END
 || CASE WHEN s.viewer IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(
   'following',outgoing.follower_id IS NOT NULL,
   'follows_you',b.name IS NOT NULL AND incoming.follower_id IS NOT NULL,
   'can_follow',b.name IS NOT NULL AND s.allowed AND b.id<>s.viewer) END AS item
 FROM batch b CROSS JOIN subject s
 LEFT JOIN profile_details d ON d.owner=b.id AND b.name IS NOT NULL
 LEFT JOIN profile_follows outgoing ON outgoing.follower_id=s.viewer AND outgoing.following_id=b.id
 LEFT JOIN profile_follows incoming ON incoming.following_id=s.viewer AND incoming.follower_id=b.id
 ORDER BY b.created_at DESC,b.uid DESC LIMIT 20
)
SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(item ORDER BY created_at DESC,uid DESC) FROM items),'[]'),
 'more',(SELECT count(*)>20 FROM batch))::jsonb AS result FROM subject;

-- name: RelationshipOwner :one
SELECT uid FROM users WHERE id=$1;
