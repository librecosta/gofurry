-- name: CommunityMode :exec
SELECT set_config('gofurry.content_mode','NSFW',true);
-- name: CommunityRead :one
SELECT (community_read(sqlc.narg(viewer)::uuid,sqlc.arg(avatar_base)::text,sqlc.arg(payload)::jsonb)::jsonb
 || CASE WHEN sqlc.arg(payload)::jsonb->>'action'='settings' THEN
    (SELECT jsonb_build_object('show_following',coalesce(bool_or(show_following),false),
      'show_followers',coalesce(bool_or(show_followers),true)) FROM community_preferences WHERE owner=sqlc.narg(viewer))
 WHEN sqlc.arg(payload)::jsonb->>'action'='overview' THEN jsonb_build_object(
   'following_count',(SELECT count(*) FROM profile_follows WHERE follower_id=sqlc.narg(viewer)),
   'follower_count',(SELECT count(*) FROM profile_follows WHERE following_id=sqlc.narg(viewer)))
 ELSE '{}'::jsonb END)::jsonb AS result;
-- name: CommunitySubmit :one
-- Candidacy uses exactly the catalog's scheme and root equivalence. Replay a
-- committed receipt before checking whether the catalog has changed since.
SELECT coalesce(
 (SELECT jsonb_build_object('duplicate',community_label(t,sqlc.arg(locale)::text))
  FROM site_addresses a JOIN community_targets t ON t.kind='site' AND t.id=a.site_id
  WHERE a.active AND a.url=ANY(sqlc.arg(addresses)::text[])
    AND NOT EXISTS(SELECT FROM support_requests WHERE principal=sqlc.arg(person)::uuid::text AND token=sqlc.arg(request_id)::uuid)
  ORDER BY t.public_id LIMIT 1),
 (SELECT jsonb_build_object('id',s.ticket,'existing',true) FROM submissions s
  JOIN support_tickets t ON t.id=s.ticket WHERE t.owner=sqlc.arg(person)::uuid
    AND s.kind='site' AND s.identifier=ANY(sqlc.arg(addresses)::text[]) AND s.outcome='pending'
    AND NOT EXISTS(SELECT FROM support_requests WHERE principal=sqlc.arg(person)::uuid::text AND token=sqlc.arg(request_id)::uuid)
  ORDER BY t.number LIMIT 1),
 community_submit(sqlc.arg(person)::uuid,sqlc.arg(network)::text,sqlc.arg(entry)::text,sqlc.arg(payload)::jsonb)
)::jsonb AS result;
-- name: ReviewChange :one
SELECT review_change(sqlc.arg(person)::uuid,sqlc.arg(entry)::text,sqlc.arg(payload)::jsonb)::jsonb AS result;
-- name: CommunityManageList :one
SELECT community_manage_list(sqlc.arg(payload)::jsonb)::jsonb AS result;
-- name: CommunityManage :one
SELECT community_manage(sqlc.arg(entry)::text,sqlc.arg(actor)::uuid,sqlc.arg(command)::text,sqlc.arg(payload)::jsonb)::bigint AS revision;
-- name: CommunitySettings :exec
INSERT INTO community_preferences(owner,profile,history,credit,likes,show_contribution_history,show_membership,show_following,show_followers)
VALUES(sqlc.arg(owner)::uuid,
    CASE WHEN sqlc.arg(field)::text='profile' THEN sqlc.arg(enabled)::boolean ELSE true END,
    CASE WHEN sqlc.arg(field)::text='history' THEN sqlc.arg(enabled)::boolean ELSE false END,
    CASE WHEN sqlc.arg(field)::text='credit' THEN sqlc.arg(enabled)::boolean ELSE false END,
    CASE WHEN sqlc.arg(field)::text='likes' THEN sqlc.arg(enabled)::boolean ELSE true END,
    CASE WHEN sqlc.arg(field)::text='show_contribution_history' THEN sqlc.arg(enabled)::boolean ELSE true END,
    CASE WHEN sqlc.arg(field)::text='show_membership' THEN sqlc.arg(enabled)::boolean ELSE true END,
    CASE WHEN sqlc.arg(field)::text='show_following' THEN sqlc.arg(enabled)::boolean ELSE false END,
    CASE WHEN sqlc.arg(field)::text='show_followers' THEN sqlc.arg(enabled)::boolean ELSE true END)
ON CONFLICT(owner) DO UPDATE SET
    profile=CASE WHEN sqlc.arg(field)::text='profile' THEN excluded.profile ELSE community_preferences.profile END,
    history=CASE WHEN sqlc.arg(field)::text='history' THEN excluded.history ELSE community_preferences.history END,
    credit=CASE WHEN sqlc.arg(field)::text='credit' THEN excluded.credit ELSE community_preferences.credit END,
    likes=CASE WHEN sqlc.arg(field)::text='likes' THEN excluded.likes ELSE community_preferences.likes END,
    show_contribution_history=CASE WHEN sqlc.arg(field)::text='show_contribution_history' THEN excluded.show_contribution_history ELSE community_preferences.show_contribution_history END,
    show_membership=CASE WHEN sqlc.arg(field)::text='show_membership' THEN excluded.show_membership ELSE community_preferences.show_membership END,
    show_following=CASE WHEN sqlc.arg(field)::text='show_following' THEN excluded.show_following ELSE community_preferences.show_following END,
    show_followers=CASE WHEN sqlc.arg(field)::text='show_followers' THEN excluded.show_followers ELSE community_preferences.show_followers END;
-- name: ContributionCredit :execrows
UPDATE submissions s SET credit=sqlc.arg(credit)::boolean FROM support_tickets t
 WHERE s.ticket=t.id AND t.id=sqlc.arg(ticket)::text AND t.owner=sqlc.arg(person)::uuid AND s.outcome='accepted';

-- name: ReprocessContribution :execrows
-- Called only inside a management transaction before support_operate('reopen').
-- The submission trigger rechecks quota and duplicates under the user's lock.
UPDATE submissions SET outcome='pending' WHERE outcome='revoked' AND ticket=(
 SELECT id FROM support_tickets WHERE id=sqlc.arg(entry)::text AND revision=sqlc.arg(revision)::bigint
  AND kind='submission' AND status IN ('closed','resolved') FOR UPDATE
);

-- name: PublicProfile :one
-- One visibility snapshot. Only the selected page needs text, media and like data.
WITH person AS MATERIALIZED (
 SELECT a.id,a.history,coalesce(p.show_contribution_history,true) AS credits,
        (d.presentation-'joined'-'cover') || jsonb_build_object('cover',
          CASE WHEN d.presentation->>'cover' IS NOT NULL AND sqlc.arg(avatar_base)::text<>'' THEN jsonb_build_object(
            'desktop',sqlc.arg(avatar_base)::text||details.cover_prefix||d.revision||'/desktop.webp',
            'mobile',sqlc.arg(avatar_base)::text||details.cover_prefix||d.revision||'/mobile.webp') END,
         'website',CASE WHEN NOT field_blocked(a.id,'website',details.website) THEN details.website END,
         'show_following',coalesce(p.show_following,false),'show_followers',coalesce(p.show_followers,true),'joined',left(d.presentation->>'joined',7)) AS details
 FROM community_authors a JOIN profile_presentation d ON d.id=a.id
 LEFT JOIN profile_details details ON details.owner=a.id
 LEFT JOIN community_preferences p ON p.owner=a.id
 WHERE a.uid=sqlc.arg(uid) AND a.profile
), written AS MATERIALIZED (
 SELECT r.id,r.status,r.created_at,t.kind,t.public_id,
   CASE WHEN sqlc.arg(sort)::text='popular' AND r.status='published' THEN
    (SELECT count(*) FROM review_likes l JOIN community_authors a ON a.id=l.person WHERE l.review=r.id) END AS popularity
 FROM person p JOIN community_reviews r ON r.author=p.id
 JOIN community_targets t ON t.public_id=coalesce(r.site,r.game) AND (t.kind='site')=(r.site IS NOT NULL)
 WHERE p.history AND r.status IN ('published','banned') AND r.body<>''
), credited AS MATERIALIZED (
 SELECT s.ticket,s.kind,s.accepted_at,array_agg(x ORDER BY x.public_id) AS targets
 FROM person p JOIN support_tickets t ON t.owner=p.id JOIN submissions s ON s.ticket=t.id
 JOIN contribution_links l ON l.ticket=t.id
 JOIN community_targets x ON x.public_id=coalesce(l.site,l.game) AND (x.kind='site')=(l.site IS NOT NULL)
 WHERE p.credits AND s.outcome='accepted' AND s.credit GROUP BY s.ticket
), counts AS (
 SELECT p.*, w.*, c.*
 FROM person p
 CROSS JOIN (SELECT count(*) FILTER(WHERE status='published') AS reviews,count(*) FILTER(WHERE kind='site' AND status='published') AS site_reviews FROM written) w
 CROSS JOIN (SELECT count(*) AS contributions,count(*) FILTER(WHERE kind IN ('site','site_fix')) AS site_contributions FROM credited) c
), selected AS (
 SELECT c.*, CASE
   WHEN c.history AND sqlc.arg(tab)::text='reviews' THEN 'reviews'
   WHEN c.credits AND sqlc.arg(tab)::text='contributions' THEN 'contributions'
   WHEN c.history AND (c.reviews>0 OR NOT c.credits OR c.contributions=0) THEN 'reviews'
   WHEN c.credits THEN 'contributions' END AS active
 FROM counts c
), filtered_reviews AS (
 SELECT * FROM written w WHERE sqlc.arg(kind)::text='' OR w.kind=sqlc.arg(kind)::text
), filtered_credits AS (
 SELECT * FROM credited f WHERE sqlc.arg(kind)::text='' OR f.kind IN (sqlc.arg(kind)::text,sqlc.arg(kind)::text||'_fix')
)
SELECT (s.details || coalesce(profile_relationship(s.id,sqlc.narg(viewer)::uuid),'{}'::jsonb) || jsonb_build_object('author',community_identity(author,sqlc.arg(avatar_base)::text),'tab',s.active)
  || CASE WHEN s.history THEN jsonb_build_object('reviews',s.reviews,'site_reviews',s.site_reviews) ELSE '{}'::jsonb END
  || CASE WHEN s.credits THEN jsonb_build_object('contributions',s.contributions,'site_contributions',s.site_contributions) ELSE '{}'::jsonb END
  || CASE s.active
    WHEN 'reviews' THEN jsonb_build_object('total',(SELECT count(*) FROM filtered_reviews),'items',coalesce((
      SELECT jsonb_agg((public_review(r,sqlc.narg(viewer)::uuid,sqlc.arg(avatar_base)::text)
         -ARRAY['author','reason','status','revision']) ||
         jsonb_build_object('target',community_label(t,sqlc.arg(lang)::text,true))
         ORDER BY b.popularity DESC,CASE WHEN sqlc.arg(sort)::text='oldest' THEN b.created_at END,b.created_at DESC,b.id DESC)
      FROM (SELECT * FROM filtered_reviews ORDER BY popularity DESC,CASE WHEN sqlc.arg(sort)::text='oldest' THEN created_at END,created_at DESC,id DESC LIMIT 12 OFFSET sqlc.arg(skip_rows)::int) b
      JOIN community_reviews r ON r.id=b.id JOIN community_targets t ON t.public_id=b.public_id AND t.kind=b.kind
     ),'[]'))
    WHEN 'contributions' THEN jsonb_build_object('total',(SELECT count(*) FROM filtered_credits),'items',coalesce((
      SELECT jsonb_agg(jsonb_build_object('id',encode(sha256(convert_to('profile-credit:'||b.ticket,'UTF8')),'hex'),
        'kind',b.kind,'accepted_at',b.accepted_at,'targets',
        (SELECT jsonb_agg(community_label(x,sqlc.arg(lang)::text,true) ORDER BY x.public_id) FROM unnest(b.targets) x))
        ORDER BY CASE WHEN sqlc.arg(sort)::text='oldest' THEN b.accepted_at END,b.accepted_at DESC,b.ticket)
      FROM (SELECT * FROM filtered_credits ORDER BY CASE WHEN sqlc.arg(sort)::text='oldest' THEN accepted_at END,accepted_at DESC,ticket LIMIT 12 OFFSET sqlc.arg(skip_rows)::int) b
     ),'[]'))
    ELSE '{}'::jsonb END)::jsonb AS result
FROM selected s JOIN community_authors author ON author.id=s.id;
