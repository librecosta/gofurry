-- +goose Up
CREATE TABLE homepage_editorial (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
 featured_sites text[] NOT NULL DEFAULT '{}' CHECK (cardinality(featured_sites) <= 6),
 featured_games text[] NOT NULL DEFAULT '{}' CHECK (cardinality(featured_games) <= 6),
 site_interests text[] NOT NULL DEFAULT '{}',
 game_interests text[] NOT NULL DEFAULT '{}'
);
INSERT INTO homepage_editorial DEFAULT VALUES;

CREATE VIEW game_public_editorial_tags AS
SELECT t.id,t.code,t.localizations FROM game_editorial_tags t
JOIN game_editorial_tag_categories c ON c.id=t.category_id
WHERE t.archived_at IS NULL AND c.archived_at IS NULL;

-- +goose StatementBegin
CREATE FUNCTION game_editorial_label(code text, names jsonb, locale text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
 SELECT jsonb_build_object('code',code,'name',coalesce((
  SELECT l->>'name' FROM jsonb_array_elements(names) WITH ORDINALITY labels(l,position)
  ORDER BY (l->>'locale'=locale) DESC,position LIMIT 1),code))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_public_card_summary(work uuid, pid text, slug text, first_at timestamptz, locale text) RETURNS jsonb LANGUAGE sql VOLATILE AS $$
 SELECT jsonb_build_object('public_id',pid,'slug',slug,'first_published_at',first_at,
  'localizations',game_published_text(work),'cover',game_public_cover(work,locale),
  'editorial_tags',coalesce((
   SELECT jsonb_agg(game_editorial_label(chosen.code,chosen.localizations,locale) ORDER BY chosen.priority,chosen.choice)
   FROM (
    SELECT t.code,t.localizations,CASE m.role WHEN 'primary' THEN 0 WHEN 'secondary' THEN 1 ELSE 2 END AS priority,
     CASE WHEN m.role='normal' THEN random() ELSE 0 END AS choice
    FROM game_editorial_tag_members m JOIN game_public_editorial_tags t ON t.id=m.tag_id
    WHERE m.game_id=work ORDER BY priority,choice LIMIT 3
   ) chosen
  ),'[]'::jsonb))
$$;
-- +goose StatementEnd

DROP FUNCTION game_channel_card(uuid,text,text,timestamptz,jsonb,text[],text[],text,jsonb,jsonb,jsonb);

-- +goose StatementBegin
CREATE FUNCTION game_channel_card(work uuid, pid text, slug text, first_at timestamptz, locale text,
 genres text[], systems text[], phase text, release jsonb, price jsonb) RETURNS jsonb LANGUAGE sql VOLATILE AS $$
 SELECT game_public_card_summary(work,pid,slug,first_at,locale) ||
  jsonb_build_object('genres',genres,'systems',systems,'release_state',phase,'release',release,'price_summary',price,
   'platforms',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.platform_code,s.external_key) FROM (
    SELECT platform_code,external_key,nullif(source_url,'') AS source_url FROM game_sources
    WHERE game_id=work AND active ORDER BY platform_code,external_key LIMIT 16) s),'[]'))
$$;
-- +goose StatementEnd
