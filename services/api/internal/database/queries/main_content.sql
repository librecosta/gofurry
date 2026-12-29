-- name: MainContentGeneration :one
SELECT generation FROM main_content_versions WHERE scope=$1;

-- name: MainContentVersions :many
SELECT scope,changed_at FROM main_content_versions ORDER BY scope;

-- name: InvalidateMainContent :exec
SELECT invalidate_main_content(sqlc.arg(scope)::text);
