-- name: CreateSite :one
INSERT INTO sites (id,public_id,slug) VALUES ($1,$2,$3)
ON CONFLICT (public_id) DO NOTHING RETURNING *;

-- name: LockSite :one
SELECT * FROM sites WHERE id=$1 FOR UPDATE;

-- name: LockSiteAddress :exec
SELECT pg_advisory_xact_lock(hashtextextended('gofurry/site-intake/' || sqlc.arg(address_key)::text,0));

-- name: SiteAddressOwners :many
SELECT s.public_id,s.status,s.operating_status,
 bool_or(a.active AND s.status<>'archived' AND s.operating_status<>'closed'
  AND EXISTS (SELECT 1 FROM site_address_periods p WHERE p.address_id=a.id AND p.effective_until IS NULL))::boolean AS current
FROM site_addresses a JOIN sites s ON s.id=a.site_id
WHERE a.site_id<>sqlc.arg(site_id)::uuid AND a.url=ANY(sqlc.arg(urls)::text[])
GROUP BY s.public_id,s.status,s.operating_status
ORDER BY current DESC,s.public_id;

-- name: OpenSiteAddressPeriods :execrows
INSERT INTO site_address_periods (address_id,kind,effective_from)
SELECT a.id,a.kind,transaction_timestamp()
FROM site_addresses a JOIN sites s ON s.id=a.site_id
WHERE a.site_id=$1 AND a.active AND s.status<>'archived' AND s.operating_status<>'closed'
 AND NOT EXISTS (SELECT 1 FROM site_address_periods p WHERE p.address_id=a.id AND p.effective_until IS NULL)
ON CONFLICT (address_id,effective_from) DO UPDATE SET kind=excluded.kind,effective_until=NULL;

-- name: UpdateSite :one
UPDATE sites SET slug=$2,revision=revision+1,updated_at=transaction_timestamp()
WHERE id=$1 RETURNING *;

-- name: UpdateSiteOperating :exec
UPDATE sites SET operating_status=sqlc.arg(operating_status),operating_effective_on=sqlc.narg(operating_effective_on)::date,
 suspended_visit_allowed=sqlc.arg(suspended_visit_allowed),
 operating_status_changed_at=CASE WHEN operating_status<>sqlc.arg(operating_status) THEN transaction_timestamp() ELSE operating_status_changed_at END,
 operating_status_changed_by=CASE WHEN operating_status<>sqlc.arg(operating_status) THEN sqlc.arg(actor)::text ELSE operating_status_changed_by END
WHERE id=sqlc.arg(id);

-- name: SetSiteOperatingNote :exec
UPDATE site_localizations SET operating_note=$3 WHERE site_id=$1 AND locale=$2;

-- name: ChangeSiteStatus :one
UPDATE sites SET status=sqlc.arg(new_status),revision=revision+1,updated_at=transaction_timestamp(),
 published_at=CASE WHEN sqlc.arg(new_status)::text='published' THEN transaction_timestamp() ELSE published_at END,
 first_published_at=CASE WHEN sqlc.arg(new_status)::text='published' AND published_at IS NULL
  THEN coalesce(first_published_at,transaction_timestamp()) ELSE first_published_at END,
 archived_at=CASE WHEN sqlc.arg(new_status)::text='archived' THEN transaction_timestamp() ELSE NULL END
WHERE id=sqlc.arg(id) RETURNING *;

-- name: RemoveOmittedSiteLocalizations :exec
DELETE FROM site_localizations WHERE site_id=$1 AND NOT (locale=ANY(sqlc.arg(locales)::text[]));

-- name: AddSiteLocalization :exec
INSERT INTO site_localizations (site_id,locale,name,summary) VALUES ($1,$2,$3,$4)
ON CONFLICT (site_id,locale) DO UPDATE SET name=excluded.name,summary=excluded.summary;

-- name: DisableSiteAddresses :exec
UPDATE site_addresses SET active=false WHERE site_id=$1 AND active
 AND (NOT (url=ANY(sqlc.arg(urls)::text[])) OR (kind='primary' AND url<>sqlc.arg(primary_url)::text));

-- name: SitePublicationFields :one
SELECT EXISTS(SELECT 1 FROM site_localizations l WHERE l.site_id=sqlc.arg(id)::uuid AND btrim(l.name)<>'') AS has_name,
 EXISTS(SELECT 1 FROM site_addresses a WHERE a.site_id=sqlc.arg(id)::uuid AND active AND kind='primary') AS has_address;

-- name: SaveSiteAddress :exec
INSERT INTO site_addresses (id,site_id,url,kind) VALUES ($1,$2,$3,$4)
ON CONFLICT (site_id,url) DO UPDATE SET kind=excluded.kind,active=true;

-- name: PublishedSite :one
SELECT e.id,e.public_id,e.slug,COALESCE((SELECT jsonb_agg(jsonb_build_object('locale',l.locale,'name',l.name,'summary',l.summary,
 'body',CASE WHEN n.id IS NOT NULL THEN l.body ELSE '' END,
 'operating_note',CASE WHEN n.id IS NOT NULL THEN l.operating_note ELSE '' END) ORDER BY l.locale)
 FROM site_localizations l WHERE l.site_id=e.id),'[]'::jsonb)::jsonb AS localizations,
 (n.id IS NOT NULL)::boolean AS interaction_eligible,
 n.primary_category,n.secondary_categories,n.navigation_tags,n.first_published_at,s.logo_asset_key,s.operating_status,s.operating_effective_on,
 coalesce(n.visit_allowed,false)::boolean AS visit_allowed, coalesce(n.discoverable,false)::boolean AS discoverable,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('kind',x.kind,'url',x.url) ORDER BY x.kind DESC,x.url COLLATE "C")
 FROM site_addresses x WHERE x.site_id=n.id AND x.active),'[]'::jsonb)::jsonb AS addresses
FROM site_public_history e JOIN sites s ON s.id=e.id LEFT JOIN site_public_navigation n ON n.id=e.id
WHERE e.public_id=$1 AND e.status='published';

-- name: PublishedSitePage :many
SELECT e.public_id,e.slug,COALESCE((SELECT jsonb_agg(jsonb_build_object('locale',l.locale,'name',l.name,'summary',l.summary) ORDER BY l.locale)
 FROM site_localizations l WHERE l.site_id=e.id),'[]'::jsonb)::jsonb AS localizations
FROM site_public_navigation e WHERE e.public_id>sqlc.arg(after_public_id)
ORDER BY e.public_id LIMIT sqlc.arg(page_size);
