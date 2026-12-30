-- +goose Up
ALTER TABLE game_collection_taxonomy_rules ADD COLUMN match_kind text NOT NULL DEFAULT 'any'
 CHECK (match_kind IN ('any','all','exclude','legacy'));

-- Only cross-domain OR needs explicit preservation.
UPDATE game_collection_taxonomy_rules SET match_kind='legacy'
WHERE collection_id IN (
 SELECT r.collection_id FROM game_collection_taxonomy_rules r JOIN game_taxonomy_terms t USING(code)
 GROUP BY r.collection_id HAVING count(DISTINCT t.domain)>1
);

-- +goose StatementBegin
CREATE FUNCTION game_automatic_members(candidates text[], required_tags text[], forbidden text[], legacy boolean)
RETURNS SETOF uuid LANGUAGE sql STABLE AS $$
 WITH groups AS (
  SELECT array_agg(t.code) AS codes FROM game_taxonomy_terms t WHERE t.code=ANY(candidates)
  GROUP BY CASE WHEN legacy THEN '' ELSE t.domain END
 )
 SELECT g.id FROM game_channel_published g
 WHERE cardinality(candidates)+cardinality(required_tags)>0
 AND (cardinality(required_tags)=0 OR game_taxonomy_codes(g.published_information) @> required_tags)
 AND (cardinality(forbidden)=0 OR NOT game_taxonomy_codes(g.published_information) && forbidden)
 AND NOT EXISTS (SELECT FROM groups t WHERE NOT game_taxonomy_codes(g.published_information) && t.codes)
$$;
-- +goose StatementEnd

CREATE OR REPLACE VIEW game_collection_effective_members AS
WITH rules AS (
 SELECT collection_id,
  coalesce(array_agg(code) FILTER (WHERE match_kind IN ('any','legacy')),'{}') AS candidates,
  coalesce(array_agg(code) FILTER (WHERE match_kind='all'),'{}') AS required_tags,
  coalesce(array_agg(code) FILTER (WHERE match_kind='exclude'),'{}') AS forbidden,
  bool_or(match_kind='legacy') AS legacy
 FROM game_collection_taxonomy_rules GROUP BY collection_id
)
SELECT m.collection_id,m.game_id,min(m.position)::integer AS position
FROM (
 SELECT collection_id,game_id,position FROM game_collection_members
 UNION ALL
 SELECT r.collection_id,a.id,NULL::integer FROM rules r
 CROSS JOIN LATERAL game_automatic_members(r.candidates,r.required_tags,r.forbidden,r.legacy) a(id)
) m
WHERE NOT EXISTS (SELECT 1 FROM game_collection_exclusions x WHERE x.collection_id=m.collection_id AND x.game_id=m.game_id)
GROUP BY m.collection_id,m.game_id;

-- +goose Down
-- Never silently turn new rules into broader legacy matches.
-- +goose StatementBegin
DO $$
BEGIN
 IF EXISTS (SELECT FROM game_collection_taxonomy_rules r JOIN game_taxonomy_terms t USING(code)
  GROUP BY r.collection_id HAVING bool_or(match_kind IN ('all','exclude'))
    OR (bool_or(match_kind='any') AND count(DISTINCT t.domain)>1)) THEN
  RAISE EXCEPTION 'Convert advanced collection rules before rollback';
 END IF;
END $$;
-- +goose StatementEnd
CREATE OR REPLACE VIEW game_collection_effective_members AS
SELECT m.collection_id,m.game_id,min(m.position)::integer AS position
FROM (
 SELECT collection_id,game_id,position FROM game_collection_members
 UNION ALL
 SELECT r.collection_id,g.id,NULL::integer FROM game_collection_taxonomy_rules r
 JOIN game_channel_published g ON game_taxonomy_codes(g.published_information) @> ARRAY[r.code]
) m
WHERE NOT EXISTS (SELECT 1 FROM game_collection_exclusions x WHERE x.collection_id=m.collection_id AND x.game_id=m.game_id)
GROUP BY m.collection_id,m.game_id;
DROP FUNCTION game_automatic_members(text[],text[],text[],boolean);
ALTER TABLE game_collection_taxonomy_rules DROP COLUMN match_kind;
