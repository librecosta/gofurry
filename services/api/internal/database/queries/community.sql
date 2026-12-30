-- name: CommunityMode :exec
SELECT set_config('gofurry.content_mode','NSFW',true);
-- name: CommunityRead :one
SELECT community_read(sqlc.narg(viewer)::uuid,sqlc.arg(avatar_base)::text,sqlc.arg(payload)::jsonb)::jsonb AS result;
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
INSERT INTO community_preferences(owner,profile,history,credit,likes) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(owner) DO UPDATE SET profile=excluded.profile,history=excluded.history,credit=excluded.credit,likes=excluded.likes;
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
