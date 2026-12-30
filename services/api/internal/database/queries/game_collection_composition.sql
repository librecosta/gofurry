-- name: ReadCollectionComposition :one
SELECT * FROM game_collections WHERE public_id=$1;

-- name: CollectionCompositionPage :one
WITH automatic AS MATERIALIZED (
 SELECT game_automatic_members(sqlc.arg(rule_codes)::text[],sqlc.arg(rule_all)::text[],
   sqlc.arg(rule_exclude)::text[],sqlc.arg(legacy)::boolean)::uuid AS game_id
), manual AS (
 SELECT g.id AS game_id,array_position(sqlc.arg(manual_ids)::text[],g.public_id::text)::integer AS pin_position
 FROM games g WHERE g.public_id=ANY(sqlc.arg(manual_ids)::text[])
), combined AS MATERIALIZED (
 SELECT g.id,g.public_id,g.content_rating,p.id IS NOT NULL AS published,m.pin_position AS position,
  CASE WHEN a.game_id IS NULL THEN 'manual' WHEN m.game_id IS NULL THEN 'automatic' ELSE 'both' END AS source
 FROM automatic a FULL JOIN manual m USING (game_id)
 JOIN games g ON g.id=coalesce(a.game_id,m.game_id)
 JOIN game_channel_published p ON p.id=g.id
), effective AS MATERIALIZED (
 SELECT * FROM combined g
 WHERE NOT (g.public_id=ANY(sqlc.arg(excluded_ids)::text[]))
), matching AS MATERIALIZED (
 SELECT e.* FROM effective e
 WHERE (sqlc.arg(member_source)::text='' OR e.source=sqlc.arg(member_source))
 AND (sqlc.arg(keyword)::text='' OR e.public_id=sqlc.arg(keyword) OR EXISTS (
  SELECT FROM game_channel_locales l WHERE l.game_id=e.id AND strpos(lower(l.name),lower(sqlc.arg(keyword)))>0
 ) OR EXISTS (
  SELECT FROM game_localizations l WHERE l.game_id=e.id AND strpos(lower(l.name),lower(sqlc.arg(keyword)))>0
 ) OR EXISTS (
  SELECT FROM game_sources s WHERE s.game_id=e.id
   AND (s.external_key=sqlc.arg(keyword) OR s.platform_code||':'||s.external_key=lower(sqlc.arg(keyword))
    OR s.source_url=sqlc.arg(keyword))
 ))
), page AS (
 SELECT public_id,source,position FROM matching WHERE public_id>sqlc.arg(after_id)::text
 ORDER BY public_id LIMIT 31
)
SELECT (SELECT count(*) FROM automatic)::bigint AS automatic,
 (SELECT count(*) FROM combined WHERE source='manual')::integer AS manual,
 (SELECT count(*) FROM combined WHERE public_id=ANY(sqlc.arg(excluded_ids)::text[]))::integer AS excluded,
 count(*)::bigint AS effective,
 count(*) FILTER (WHERE published AND content_rating='sfw')::bigint AS sfw,
 count(*) FILTER (WHERE published AND content_rating='nsfw')::bigint AS nsfw,
 (SELECT count(*) FROM matching)::bigint AS total,
 (SELECT coalesce(jsonb_agg(to_jsonb(page) ORDER BY public_id),'[]') FROM page)::jsonb AS items
FROM effective;

-- name: CollectionMemberCards :many
SELECT g.public_id,g.status,g.content_rating,coalesce(p.name,d.name,'未命名游戏')::text AS name,
 media.cover::jsonb AS cover
FROM games g
LEFT JOIN LATERAL (
 SELECT name FROM game_channel_locales l WHERE l.game_id=g.id
 ORDER BY l.locale DESC LIMIT 1
) p ON g.status='published'
LEFT JOIN LATERAL (
 SELECT name FROM game_localizations l WHERE l.game_id=g.id
 ORDER BY l.locale DESC LIMIT 1
) d ON true
LEFT JOIN LATERAL (
 SELECT jsonb_build_object('position',i.position,'role',a.source_role,
  'thumbnail_url',coalesce(v.object_key,v.url),'full_url',coalesce(v.object_key,v.url)) AS cover
 FROM game_asset_presentation_items i
 JOIN game_assets a ON a.id=i.asset_id AND a.kind='image'
 JOIN game_asset_variants v ON v.asset_id=i.asset_id AND v.variant_key IN ('thumbnail','standard','full','2x')
 WHERE i.game_id=g.id AND i.slot='cover'
  AND i.surface=CASE WHEN g.status='published' THEN 'published' ELSE 'draft' END
 ORDER BY array_position(ARRAY['zh','und','en'],i.locale),
  array_position(ARRAY['thumbnail','standard','full','2x'],v.variant_key)
 LIMIT 1
) media ON true
WHERE g.public_id=ANY(sqlc.arg(public_ids)::text[])
ORDER BY array_position(sqlc.arg(public_ids)::text[],g.public_id::text);

-- name: AddGameCollectionExclusion :exec
INSERT INTO game_collection_exclusions (collection_id,game_id) VALUES ($1,$2);
