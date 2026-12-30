-- name: CommunityMode :exec
SELECT set_config('gofurry.content_mode','NSFW',true);
-- name: CommunityRead :one
SELECT (community_read(sqlc.narg(viewer)::uuid,sqlc.arg(avatar_base)::text,sqlc.arg(payload)::jsonb)::jsonb ||
  CASE WHEN sqlc.arg(payload)::jsonb->>'action'='profile'
       THEN coalesce((SELECT presentation FROM profile_presentation WHERE uid=(sqlc.arg(payload)::jsonb->>'uid')::integer AND profile),'{}'::jsonb)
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
INSERT INTO community_preferences(owner,profile,history,credit,likes,show_contribution_history,show_membership)
VALUES(sqlc.arg(owner)::uuid,
    CASE WHEN sqlc.arg(field)::text='profile' THEN sqlc.arg(enabled)::boolean ELSE true END,
    CASE WHEN sqlc.arg(field)::text='history' THEN sqlc.arg(enabled)::boolean ELSE false END,
    CASE WHEN sqlc.arg(field)::text='credit' THEN sqlc.arg(enabled)::boolean ELSE false END,
    CASE WHEN sqlc.arg(field)::text='likes' THEN sqlc.arg(enabled)::boolean ELSE true END,
    CASE WHEN sqlc.arg(field)::text='show_contribution_history' THEN sqlc.arg(enabled)::boolean ELSE true END,
    CASE WHEN sqlc.arg(field)::text='show_membership' THEN sqlc.arg(enabled)::boolean ELSE true END)
ON CONFLICT(owner) DO UPDATE SET
    profile=CASE WHEN sqlc.arg(field)::text='profile' THEN excluded.profile ELSE community_preferences.profile END,
    history=CASE WHEN sqlc.arg(field)::text='history' THEN excluded.history ELSE community_preferences.history END,
    credit=CASE WHEN sqlc.arg(field)::text='credit' THEN excluded.credit ELSE community_preferences.credit END,
    likes=CASE WHEN sqlc.arg(field)::text='likes' THEN excluded.likes ELSE community_preferences.likes END,
    show_contribution_history=CASE WHEN sqlc.arg(field)::text='show_contribution_history' THEN excluded.show_contribution_history ELSE community_preferences.show_contribution_history END,
    show_membership=CASE WHEN sqlc.arg(field)::text='show_membership' THEN excluded.show_membership ELSE community_preferences.show_membership END;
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
