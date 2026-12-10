-- name: CreateGameEvent :one
INSERT INTO game_events (public_id, localizations, content_rating, category, organizer, format, location, official_url,
 time_zone, start_date, end_date, start_at, end_at, cover_key)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,sqlc.narg(start_date),sqlc.narg(end_date),sqlc.narg(start_at),sqlc.narg(end_at),sqlc.narg(cover_key))
ON CONFLICT (public_id) DO NOTHING RETURNING revision;

-- name: UpdateGameEvent :one
UPDATE game_events SET localizations=$2, content_rating=$3, category=$4, organizer=$5, format=$6, location=$7,
 official_url=$8, time_zone=$9, start_date=sqlc.narg(start_date), end_date=sqlc.narg(end_date),
 start_at=sqlc.narg(start_at), end_at=sqlc.narg(end_at), cover_key=sqlc.narg(cover_key),
 revision=revision+1, updated_at=transaction_timestamp()
WHERE public_id=$1 RETURNING revision;

-- name: SetGameEventState :one
UPDATE game_events SET status=$2, cancelled=$3, revision=revision+1, updated_at=transaction_timestamp()
WHERE public_id=$1 RETURNING revision;

-- name: LockGameEvent :one
SELECT * FROM game_events WHERE public_id=$1 FOR UPDATE;

-- name: ReadGameEvent :one
SELECT * FROM game_events WHERE public_id=$1;

-- name: ListGameEvents :many
SELECT * FROM game_events e
WHERE (sqlc.arg(category_filter)::text='' OR e.category=sqlc.arg(category_filter))
 AND (sqlc.arg(status_filter)::text='' OR e.status=sqlc.arg(status_filter))
 AND (sqlc.arg(keyword)::text='' OR EXISTS (
  SELECT 1 FROM jsonb_array_elements(e.localizations) t
  WHERE strpos(normalize(lower(t->>'name'),NFKC),sqlc.arg(keyword))>0))
 AND (sqlc.arg(after_id)::text='' OR e.public_id>sqlc.arg(after_id))
ORDER BY e.public_id LIMIT 31;

-- name: ListPublicGameEvents :many
SELECT * FROM public_game_events
WHERE (start_date < sqlc.arg(until_date)::date AND end_date > sqlc.arg(from_date)::date)
 OR (start_at < sqlc.arg(until_at)::timestamptz AND end_at > sqlc.arg(from_at)::timestamptz)
ORDER BY coalesce(start_date, (start_at AT TIME ZONE 'UTC')::date), start_at NULLS FIRST, public_id;

-- name: ReadPublicGameEvent :one
SELECT * FROM public_game_events WHERE public_id=$1;
