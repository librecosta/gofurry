-- name: ReadHomepageEditorial :one
SELECT revision,featured_sites,featured_games,site_interests,game_interests
FROM homepage_editorial WHERE singleton;

-- name: LockHomepageEditorial :one
SELECT revision FROM homepage_editorial WHERE singleton FOR UPDATE;

-- name: SaveHomepageEditorial :one
UPDATE homepage_editorial
SET featured_sites=$1,featured_games=$2,site_interests=$3,game_interests=$4,revision=revision+1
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

-- name: ManagedHomepageGameInterests :many
SELECT t.code,t.domain AS category,jsonb_build_array(jsonb_build_object('locale','zh','name',t.zh),
 jsonb_build_object('locale','en','name',t.en))::jsonb AS localizations
FROM unnest(sqlc.arg(codes)::text[]) WITH ORDINALITY wanted(code,position)
JOIN game_taxonomy_terms t ON t.code=wanted.code
ORDER BY wanted.position;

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
ORDER BY wanted.position LIMIT 6;

-- name: PublicHomepageGames :many
SELECT (game_public_card_summary(g.id,g.public_id,g.slug,g.first_published_at,sqlc.arg(locale)::text)
 || jsonb_build_object('genres',game_taxonomy_genres(g.published_information),
    'systems',game_runtime_platforms(g.id),'platforms',game_channel_sources(g.id,false),
    'free_distribution',game_free_distribution(g.id)))::jsonb AS card
FROM unnest(sqlc.arg(public_ids)::text[]) WITH ORDINALITY wanted(public_id,position)
JOIN game_channel_public g ON g.public_id=wanted.public_id
ORDER BY wanted.position LIMIT 6;

-- name: PublicHomepageGameInterests :many
SELECT jsonb_build_object('code',t.code,'name',CASE WHEN sqlc.arg(locale)::text='zh' THEN t.zh ELSE t.en END)::jsonb AS label
FROM unnest(sqlc.arg(codes)::text[]) WITH ORDINALITY wanted(code,position)
JOIN game_taxonomy_terms t ON t.code=wanted.code
ORDER BY wanted.position;
