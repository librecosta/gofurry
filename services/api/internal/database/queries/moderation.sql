-- name: ProductAccess :one
SELECT service_status(sqlc.arg(person)::uuid,sqlc.arg(product)::text)::text AS state;

-- name: AccountDisplay :one
SELECT field_blocked(id,'name',display_name)::boolean AS name_hidden,
 field_blocked(id,'avatar',avatar_prefix)::boolean AS avatar_hidden,
 service_status(id,'main')::text AS main,service_status(id,'start')::text AS start,
 service_status(id,'workspace')::text AS workspace FROM users WHERE id=$1;

-- name: FieldBlocked :one
SELECT field_blocked(sqlc.arg(person)::uuid,sqlc.arg(field)::text,sqlc.arg(value)::text)::boolean AS blocked;

-- name: BannedPage :one
SELECT EXISTS(SELECT FROM users u JOIN account_lifecycle a ON u.id=a.id LEFT JOIN community_preferences p ON p.owner=u.id
 WHERE u.uid=$1 AND a.state='active' AND a.close_at IS NULL AND coalesce(p.profile,true) AND service_status(u.id,'main')='banned');

-- name: RememberImage :exec
INSERT INTO profile_image_hashes(prefix,digest) VALUES($1,$2) ON CONFLICT (prefix) DO UPDATE SET digest=excluded.digest
 WHERE profile_image_hashes.digest=profile_image_hashes.prefix;

-- name: ModerationImage :one
SELECT f.value AS prefix,f.version,coalesce(d.framing,'{}')::jsonb AS framing
 FROM profile_fields f JOIN account_lifecycle a ON a.id=f.person
 LEFT JOIN profile_details d ON d.owner=f.person LEFT JOIN community_preferences p ON p.owner=f.person
 WHERE f.uid=$1 AND f.subject=$2 AND a.state='active' AND a.close_at IS NULL
 AND (f.subject='avatar' OR coalesce(p.profile,true));

-- name: StoreReportPreview :execrows
UPDATE profile_reports SET preview=$2 WHERE ticket=$1 AND version=$3 AND preview IS NULL AND retain_until>now();

-- name: ReadReportPreview :one
SELECT preview FROM profile_reports WHERE ticket=$1 AND retain_until>now() AND preview IS NOT NULL;
