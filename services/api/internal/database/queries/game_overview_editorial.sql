-- name: ReadGameOverviewEditorial :one
SELECT revision, genre_codes, resources FROM game_overview_editorial WHERE singleton;

-- name: GameOverviewGenreOptions :many
SELECT code, zh, en FROM game_taxonomy_terms WHERE domain = 'genre' ORDER BY position, code;

-- name: SaveGameOverviewEditorial :one
UPDATE game_overview_editorial
SET genre_codes = $1, resources = $2, revision = revision + 1
WHERE singleton AND revision = sqlc.arg(expected_revision)
RETURNING revision;
