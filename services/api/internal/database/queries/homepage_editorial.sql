-- name: ReadHomepageEditorial :one
SELECT revision,featured_sites,featured_games
FROM homepage_editorial WHERE singleton;

-- name: LockHomepageEditorial :one
SELECT revision,featured_sites,featured_games FROM homepage_editorial WHERE singleton FOR UPDATE;

-- name: SaveHomepageEditorial :one
UPDATE homepage_editorial
SET featured_sites=$1,featured_games=$2,revision=revision+1
WHERE singleton RETURNING revision;

-- name: ManagedHomepageEntities :many
SELECT 'site'::text AS kind,wanted.position,s.public_id,s.slug,s.status,s.operating_status,s.content_rating,
 coalesce((SELECT jsonb_agg(jsonb_build_object('locale',l.locale,'name',l.name,'summary',l.summary) ORDER BY l.locale)
 FROM site_localizations l WHERE l.site_id=s.id),'[]'::jsonb)::jsonb AS localizations
FROM unnest(sqlc.arg(site_ids)::text[]) WITH ORDINALITY wanted(public_id,position)
JOIN sites s ON s.public_id=wanted.public_id
UNION ALL
SELECT 'game'::text,wanted.position,g.public_id,g.slug,g.status,''::text,g.content_rating,
 coalesce((SELECT jsonb_agg(jsonb_build_object('locale',l.locale,'name',l.name,'summary',l.summary) ORDER BY l.locale)
 FROM game_localizations l WHERE l.game_id=g.id),'[]'::jsonb)::jsonb AS localizations
FROM unnest(sqlc.arg(game_ids)::text[]) WITH ORDINALITY wanted(public_id,position)
JOIN games g ON g.public_id=wanted.public_id
ORDER BY kind,position;

-- name: PublicHomepageSites :many
SELECT jsonb_build_object('public_id',s.public_id,'slug',s.slug,'primary_category',s.primary_category,
 'secondary_categories',s.secondary_categories,'tags',s.navigation_tags,'first_published_at',s.first_published_at,
 'logo_asset_key',s.logo_asset_key,'cover_asset_key',s.featured_cover_asset_key,'visit_url',a.url,'operating_status',s.operating_status,
 'localizations',coalesce((SELECT jsonb_agg(jsonb_build_object('locale',l.locale,'name',l.name,'summary',l.summary) ORDER BY l.locale)
 FROM site_localizations l WHERE l.site_id=s.id),'[]'::jsonb))::jsonb AS card
FROM unnest(sqlc.arg(public_ids)::text[]) WITH ORDINALITY wanted(public_id,position)
JOIN site_public_navigation visible ON visible.public_id=wanted.public_id AND visible.discoverable
JOIN sites s ON s.id=visible.id
LEFT JOIN site_addresses a ON a.site_id=s.id AND a.active AND a.kind='primary'
ORDER BY wanted.position LIMIT 24;

-- name: PreviewHomepageGames :many
SELECT g.public_id FROM unnest(sqlc.arg(ids)::text[]) WITH ORDINALITY wanted(public_id,position)
JOIN game_channel_public g ON g.public_id=wanted.public_id ORDER BY wanted.position;

-- name: PreviewHomepageSites :many
SELECT s.public_id FROM unnest(sqlc.arg(ids)::text[]) WITH ORDINALITY wanted(public_id,position)
JOIN site_public_navigation s ON s.public_id=wanted.public_id AND s.discoverable ORDER BY wanted.position;

-- name: HomepageRecent :many
-- No source can contribute more than eight entries to the combined top eight.
WITH candidates AS (
 (SELECT 'sites'::text AS kind,s.id,s.public_id,s.slug,s.first_published_at
  FROM site_public_navigation s
  WHERE s.discoverable AND s.first_published_at <= now()
  ORDER BY s.first_published_at DESC NULLS LAST,s.public_id LIMIT 8)
 UNION ALL
 (SELECT 'games'::text,g.id,g.public_id,g.slug,g.first_published_at
  FROM game_channel_public g
  WHERE g.first_published_at <= now()
  ORDER BY g.first_published_at DESC NULLS LAST,g.public_id LIMIT 8)
), picked AS (
 SELECT * FROM candidates ORDER BY first_published_at DESC,kind DESC,public_id LIMIT 8
)
SELECT p.kind,p.public_id,p.slug,label.locale,label.name
FROM picked p
CROSS JOIN LATERAL (
 SELECT l.locale,l.name FROM (
  SELECT s.locale,s.name FROM site_localizations s WHERE p.kind='sites' AND s.site_id=p.id
  UNION ALL
  SELECT g.locale,g.name FROM game_published_localizations g WHERE p.kind='games' AND g.game_id=p.id
 ) l ORDER BY (l.locale=sqlc.arg(locale)::text) DESC,l.locale LIMIT 1
) label
ORDER BY p.first_published_at DESC,p.kind DESC,p.public_id;
