-- name: PublicGameSourceRichDetails :many
WITH source_media AS MATERIALIZED (
 SELECT m.id,s.id AS source_id,s.platform_code,g.intake_display_source,m.locale,m.store_country,
  m.egress_region,m.confirmed_at,m.observed_at,m.ruleset,m.payload
 FROM game_channel_published g
 JOIN game_sources s ON s.game_id=g.id AND s.active AND NOT game_steam_demo(s.id)
 JOIN game_source_media m ON m.game_source_id=s.id
 JOIN collection_bindings b ON b.id=m.binding_id AND b.game_source_id=s.id AND b.game_id=g.id
 WHERE g.content_rating IN ('sfw','nsfw') AND g.public_id=sqlc.arg(public_id) AND b.effective_until IS NULL
  AND m.state='present' AND m.output_schema=3 AND m.ruleset='gofurry-steam-rich-3'
), descriptions AS (
 SELECT *,row_number() OVER (ORDER BY (locale=sqlc.arg(language)::text) DESC,(locale='en') DESC,
  (source_id=intake_display_source) DESC NULLS LAST,(store_country=sqlc.arg(country)::text) DESC,
  (egress_region=sqlc.arg(egress)::text) DESC,confirmed_at DESC,source_id,id) AS ordering
 FROM source_media WHERE platform_code='steam'
  AND payload ?| ARRAY['about_the_game','detailed_description','controller_support','required_age','ratings','content_descriptors']
 ORDER BY ordering LIMIT 16
), requirements AS (
 SELECT DISTINCT ON (source_id) * FROM source_media
 WHERE payload ?| ARRAY['pc_requirements','mac_requirements','linux_requirements']
 ORDER BY source_id,(store_country=sqlc.arg(country)::text) DESC,(locale=sqlc.arg(language)::text) DESC,
  (egress_region=sqlc.arg(egress)::text) DESC,(locale='en') DESC,confirmed_at DESC,id DESC
), picked AS (
 SELECT false AS requirements,ordering,source_id,locale,store_country,egress_region,observed_at,ruleset,payload FROM descriptions
 UNION ALL
 SELECT true,0,source_id,locale,store_country,egress_region,observed_at,ruleset,payload FROM requirements
)
SELECT requirements,locale,store_country,egress_region,observed_at,ruleset,payload
FROM picked ORDER BY requirements,ordering,source_id;
