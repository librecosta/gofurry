-- name: ListGameTaxonomy :many
WITH counts AS (
 SELECT selected.code,count(DISTINCT g.id) AS games
 FROM games g CROSS JOIN LATERAL unnest(game_taxonomy_codes(g.draft_information)) selected(code)
 WHERE g.status<>'archived' GROUP BY selected.code
)
SELECT d.code AS domain,d.zh AS domain_zh,d.en AS domain_en,t.code,t.zh,t.en,coalesce(c.games,0)::bigint AS game_count
FROM game_taxonomy_domains d JOIN game_taxonomy_terms t ON t.domain=d.code
LEFT JOIN counts c ON c.code=t.code ORDER BY d.position,t.position;

-- name: GameTaxonomyTermDomains :many
SELECT code,domain FROM game_taxonomy_terms WHERE code=ANY(sqlc.arg(codes)::text[]);

-- name: DirectoryGameTaxonomy :many
SELECT d.code AS domain,(CASE WHEN sqlc.arg(locale)::text='zh' THEN d.zh ELSE d.en END)::text AS domain_name,
 t.code,(CASE WHEN sqlc.arg(locale)::text='zh' THEN t.zh ELSE t.en END)::text AS name
FROM game_taxonomy_domains d JOIN game_taxonomy_terms t ON t.domain=d.code ORDER BY d.position,t.position;

-- name: GamePublishedTaxonomy :one
SELECT game_taxonomy_labels(g.published_information,sqlc.arg(locale)::text)::jsonb AS labels
FROM game_channel_public g WHERE g.public_id=sqlc.arg(public_id)::text;

-- name: ManagementCollectionTags :many
SELECT t.code,t.zh AS name
FROM game_collection_taxonomy_rules r JOIN game_taxonomy_terms t ON t.code=r.code
WHERE r.collection_id=$1 ORDER BY t.domain,t.position;

-- name: ManagementCollectionExclusions :many
SELECT g.public_id,coalesce((SELECT name FROM game_channel_locales l
 WHERE l.game_id=g.id ORDER BY l.locale DESC LIMIT 1),g.public_id)::text AS name
FROM game_collection_exclusions e JOIN games g ON g.id=e.game_id
WHERE e.collection_id=$1 ORDER BY g.public_id;

-- name: RemoveGameCollectionRule :exec
DELETE FROM game_collection_taxonomy_rules WHERE collection_id=$1 AND code=$2;

-- name: AddGameTaxonomyCollectionRule :one
INSERT INTO game_collection_taxonomy_rules (collection_id,code)
SELECT sqlc.arg(collection_id)::uuid,t.code FROM game_taxonomy_terms t WHERE t.code=sqlc.arg(code)::text
RETURNING code;

-- name: RemoveGameCollectionExclusion :exec
DELETE FROM game_collection_exclusions e USING games g
WHERE e.collection_id=sqlc.arg(collection_id) AND e.game_id=g.id AND g.public_id=sqlc.arg(public_id);

-- name: ResolveEditorialGame :one
SELECT id FROM games WHERE public_id=$1;
