-- name: SitemapCatalogEntries :many
SELECT kind,public_id,slug,locale,year,modified_at
FROM (
 SELECT 'sites'::text AS kind,s.public_id,s.slug,l.locale,0::integer AS year,NULL::timestamptz AS modified_at
 FROM site_published_navigation s JOIN site_localizations l ON l.site_id=s.id
 WHERE s.content_rating IN ('sfw','nsfw')
 UNION ALL
 SELECT 'games',g.public_id,g.slug,l.locale,0,NULL::timestamptz
 FROM game_channel_published g JOIN game_published_localizations l ON l.game_id=g.id
 WHERE g.content_rating IN ('sfw','nsfw')
 UNION ALL
 SELECT 'collections',c.public_id,c.slug,l.value->>'locale',0,NULL::timestamptz
 FROM game_collections c CROSS JOIN LATERAL jsonb_array_elements(c.localizations) l
 WHERE c.status='published'
 UNION ALL
 SELECT 'site-yearbooks',s.public_id,s.slug,l.value->>'locale',e.year,coalesce(e.updated_at,e.published_at)
 FROM site_yearbook_editions e JOIN site_public_navigation s ON (s.id,s.public_id)=(e.site_id,e.public_id)
 CROSS JOIN LATERAL jsonb_array_elements(e.document->'names') l
 WHERE e.year BETWEEN 2000 AND sqlc.arg(current_year)::int
 AND (e.edition='current' OR e.year<=sqlc.arg(last_year)::int)
) AS entries
WHERE locale IN ('en','zh')
ORDER BY kind,public_id,year,locale
LIMIT 50001;
