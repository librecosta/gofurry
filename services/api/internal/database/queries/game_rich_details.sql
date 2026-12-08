-- name: PublicGameSourceDescription :many
SELECT m.payload,m.locale
FROM game_channel_public g
JOIN game_sources s ON s.game_id=g.id AND s.active AND s.platform_code='steam' AND NOT s.demo
JOIN game_source_media m ON m.game_source_id=s.id
JOIN collection_bindings b ON b.id=m.binding_id AND b.game_source_id=s.id AND b.game_id=g.id
WHERE g.public_id=sqlc.arg(public_id) AND b.effective_until IS NULL
 AND m.state='present' AND m.output_schema=3 AND m.ruleset='gofurry-steam-rich-3'
 AND (nullif(btrim(m.payload->>'about_the_game'),'') IS NOT NULL OR nullif(btrim(m.payload->>'detailed_description'),'') IS NOT NULL)
ORDER BY (m.locale=sqlc.arg(language)::text) DESC,(m.locale='en') DESC,
 (s.id=g.intake_display_source) DESC NULLS LAST,(m.store_country=sqlc.arg(country)::text) DESC,
 (m.egress_region=sqlc.arg(egress)::text) DESC,m.confirmed_at DESC,s.id,m.id LIMIT 16;

-- name: PublicGameSourceRequirements :many
SELECT DISTINCT ON (s.id) m.*
FROM game_sources s JOIN game_source_media m ON m.game_source_id=s.id
JOIN collection_bindings b ON b.id=m.binding_id AND b.game_source_id=s.id AND b.game_id=s.game_id
JOIN game_channel_public g ON g.id=s.game_id
WHERE g.public_id=sqlc.arg(public_id) AND s.active AND NOT s.demo AND b.effective_until IS NULL
 AND m.state='present' AND m.output_schema=3 AND m.ruleset='gofurry-steam-rich-3'
 AND m.payload ?| ARRAY['pc_requirements','mac_requirements','linux_requirements']
ORDER BY s.id,(m.store_country=sqlc.arg(country)::text) DESC,(m.locale=sqlc.arg(language)::text) DESC,
 (m.egress_region=sqlc.arg(egress)::text) DESC,(m.locale='en') DESC,m.confirmed_at DESC,m.id DESC;
