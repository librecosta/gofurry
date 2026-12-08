-- +goose Up
CREATE TABLE game_overview_editorial (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
    genre_codes text[] NOT NULL CHECK (cardinality(genre_codes) <= 8),
    resources jsonb NOT NULL CHECK (jsonb_typeof(resources) = 'array' AND jsonb_array_length(resources) <= 12)
);

-- Capture the same published genres, in registry order, that Overview showed before this migration.
INSERT INTO game_overview_editorial (genre_codes, resources)
VALUES (
    ARRAY(SELECT term.code
          FROM game_taxonomy_terms term
          WHERE term.domain = 'genre' AND EXISTS (
              SELECT 1 FROM game_channel_public game
              WHERE term.code = ANY(game_taxonomy_genres(game.published_information))
          )
          ORDER BY term.position, term.code
          LIMIT 8),
    '[{"name":"Steam","url":"https://store.steampowered.com/"},
      {"name":"SteamDB","url":"https://steamdb.info/"},
      {"name":"itch.io","url":"https://itch.io/games"},
      {"name":"PCGamingWiki","url":"https://www.pcgamingwiki.com/"}]'::jsonb
);

-- +goose Down
DROP TABLE game_overview_editorial;
