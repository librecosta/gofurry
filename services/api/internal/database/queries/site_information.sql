-- name: UpdateSiteInformation :exec
UPDATE sites SET supported_languages=coalesce(sqlc.narg(languages)::text[],supported_languages),
 access_content=coalesce(sqlc.narg(content)::text,access_content),
 access_registration=coalesce(sqlc.narg(registration)::text,access_registration),
 access_paid=coalesce(sqlc.narg(paid)::boolean,access_paid),
 official_links=coalesce(sqlc.narg(links)::jsonb,official_links)
WHERE id=sqlc.arg(site_id);

-- name: UpdateSiteAccessNote :exec
UPDATE site_localizations SET access_note=$3 WHERE site_id=$1 AND locale=$2;

-- name: SiteOperatingHistory :many
SELECT id,previous_status,operating_status,effective_on,confirmed_at,actor,notes
FROM site_operating_history WHERE site_id=$1 ORDER BY confirmed_at DESC,id DESC;

-- name: RecordSiteOperatingChange :exec
INSERT INTO site_operating_history (site_id,previous_status,operating_status,effective_on,actor,notes)
VALUES ($1,$2,$3,$4,$5,$6);

-- name: CorrectSiteOperatingChange :exec
UPDATE site_operating_history AS target SET effective_on=sqlc.narg(effective_on)::date,notes=sqlc.arg(notes)
WHERE target.operating_status=sqlc.arg(operating_status) AND target.id=(SELECT h.id FROM site_operating_history h WHERE h.site_id=sqlc.arg(site_id)
 ORDER BY h.confirmed_at DESC,h.id DESC LIMIT 1)
 AND (target.effective_on,target.notes) IS DISTINCT FROM (sqlc.narg(effective_on)::date,sqlc.arg(notes));

-- name: CorrectHistoricalOperatingChange :execrows
UPDATE site_operating_history AS target SET effective_on=sqlc.narg(effective_on)::date,notes=sqlc.arg(notes)
WHERE target.site_id=sqlc.arg(site_id) AND target.id=sqlc.arg(event_id)
 AND target.id<>(SELECT h.id FROM site_operating_history h WHERE h.site_id=sqlc.arg(site_id)
 ORDER BY h.confirmed_at DESC,h.id DESC LIMIT 1);
