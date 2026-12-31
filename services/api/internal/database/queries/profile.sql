-- name: CancelAvatar :exec
UPDATE avatar_uploads SET pending=false WHERE user_id=$1 AND pending AND split_part(object_prefix,'/',2)='avatar';

-- name: CancelCover :exec
UPDATE avatar_uploads SET pending=false WHERE user_id=$1 AND pending AND split_part(object_prefix,'/',2)='cover';

-- name: ReadPresentation :one
SELECT (p.presentation || jsonb_build_object('bio_hidden',field_blocked(p.id,'bio',d.bio),'website_hidden',field_blocked(p.id,'website',d.website),
 'restricted_cover',CASE WHEN field_blocked(p.id,'cover',d.cover_prefix) THEN split_part(d.cover_prefix,'/',3) END,
 'website',CASE WHEN NOT field_blocked(p.id,'website',d.website) THEN d.website END,'revision',p.revision))::jsonb AS details
FROM profile_presentation p LEFT JOIN profile_details d ON d.owner=p.id WHERE p.id=$1;

-- name: SaveWebsite :exec
INSERT INTO profile_details(owner,website) VALUES ($1,nullif(sqlc.arg(address)::text,''))
 ON CONFLICT (owner) DO UPDATE SET website=excluded.website,updated_at=clock_timestamp();

-- name: VisibleCover :one
SELECT d.cover_prefix FROM profile_details d JOIN community_authors a ON a.id=d.owner
 WHERE a.uid=$1 AND (CASE WHEN sqlc.narg(viewer)::uuid IS NULL THEN a.profile ELSE a.id=sqlc.narg(viewer)::uuid END) AND NOT field_blocked(d.owner,'cover',d.cover_prefix) AND split_part(d.cover_prefix,'/',3)=sqlc.arg(asset)::text;

-- name: ProfileLock :exec
SELECT pg_advisory_xact_lock(hashtextextended('community:'||sqlc.arg(person)::uuid,0));

-- name: ProfileRestricted :one
SELECT (service_status($1,'main')<>'active')::boolean AS restricted;

-- name: SaveBio :exec
INSERT INTO profile_details(owner,bio) VALUES ($1,nullif(sqlc.arg(body)::text,''))
 ON CONFLICT (owner) DO UPDATE SET bio=excluded.bio,updated_at=clock_timestamp();

-- name: CoverState :one
SELECT u.uid,coalesce(d.cover_revision,0)::bigint AS revision,coalesce(d.cover_prefix,'')::text AS current_prefix,
 coalesce(d.changes>=20 AND d.cover_day=(now() AT TIME ZONE 'UTC')::date,false)::boolean AS limited
 FROM users u LEFT JOIN profile_details d ON u.id=d.owner WHERE u.id=$1 FOR UPDATE OF u;

-- name: ReplaceCover :exec
INSERT INTO profile_details(owner,cover_prefix,cover_width,cover_height,framing,cover_revision,cover_day,changes)
 VALUES ($1,$2,$3,$4,$5,1,(now() AT TIME ZONE 'UTC')::date,1)
 ON CONFLICT (owner) DO UPDATE SET cover_prefix=excluded.cover_prefix,
 cover_width=excluded.cover_width,cover_height=excluded.cover_height,framing=excluded.framing,
 cover_revision=profile_details.cover_revision+1,updated_at=clock_timestamp(),cover_day=excluded.cover_day,
 changes=CASE WHEN profile_details.cover_day=excluded.cover_day THEN profile_details.changes+1 ELSE 1 END;

-- name: ReframeCover :exec
UPDATE profile_details SET framing=$2,cover_revision=cover_revision+1,updated_at=clock_timestamp() WHERE owner=$1;

-- name: RemoveCover :exec
UPDATE profile_details SET cover_prefix=NULL,cover_width=NULL,cover_height=NULL,framing=NULL,
 cover_revision=cover_revision+1,updated_at=clock_timestamp() WHERE owner=$1;
