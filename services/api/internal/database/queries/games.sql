-- name: CreateGame :one
INSERT INTO games (id,public_id,slug) VALUES ($1,$2,$3)
ON CONFLICT (public_id) DO NOTHING RETURNING *;

-- name: LockGame :one
SELECT * FROM games WHERE id=$1 FOR UPDATE;

-- name: UpdateGameDraft :one
UPDATE games SET slug=CASE WHEN status='draft' THEN sqlc.arg(edit_slug)::text ELSE slug END,
 draft_slug=CASE WHEN status='published' THEN nullif(sqlc.arg(edit_slug),slug) END,
 revision=revision+1,updated_at=transaction_timestamp()
WHERE id=sqlc.arg(game_id) AND status IN ('draft','published') RETURNING *;

-- name: ChangeGameVisibility :one
UPDATE games SET status=sqlc.arg(new_status),content_rating=sqlc.arg(content_rating),
 slug=CASE WHEN sqlc.arg(new_status)::text='draft' THEN coalesce(draft_slug,slug) ELSE slug END,
 draft_slug=CASE WHEN sqlc.arg(new_status)::text='draft' THEN NULL ELSE draft_slug END,
 revision=revision+1,updated_at=transaction_timestamp(),
 archived_at=CASE WHEN sqlc.arg(new_status)::text='archived' THEN transaction_timestamp() ELSE NULL END
WHERE id=sqlc.arg(id) AND sqlc.arg(new_status)::text IN ('archived','draft') RETURNING *;

-- name: ClearGameLocalizations :exec
DELETE FROM game_localizations WHERE game_id=$1;

-- name: AddGameLocalization :exec
INSERT INTO game_localizations (game_id,locale,name,summary,description) VALUES ($1,$2,$3,$4,$5);

-- name: SaveGameDraftText :exec
INSERT INTO game_localizations (game_id,locale,name,summary,text_source_id,text_observation_id,description)
VALUES ($1,$2,$3,$4,$5,$6,$7);

-- name: AttributeNewGameDraftText :exec
UPDATE game_localizations SET text_source_id=$5,text_observation_id=$6
WHERE game_id=$1 AND locale=$2 AND name=$3 AND summary=$4
 AND text_source_id IS NULL AND text_observation_id IS NULL;

-- name: DisableGameSources :exec
UPDATE game_sources SET active=false WHERE game_id=$1 AND active;

-- name: SaveGameSource :one
INSERT INTO game_sources (id,game_id,platform_code,external_key,source_url,channel_name,delisted,free_distribution)
VALUES (sqlc.arg(id),sqlc.arg(game_id),sqlc.arg(platform_code),
 coalesce(nullif(sqlc.arg(external_key)::text,''),game_distribution_key(sqlc.arg(platform_code),sqlc.arg(source_url),'')),
 sqlc.arg(source_url),sqlc.arg(channel_name),sqlc.arg(delisted),sqlc.arg(free_distribution))
ON CONFLICT (platform_code,distribution_key) DO UPDATE SET source_url=excluded.source_url,active=true,
 channel_name=excluded.channel_name,delisted=excluded.delisted,free_distribution=excluded.free_distribution
WHERE game_sources.game_id=excluded.game_id RETURNING id;

-- name: GameDistribution :one
SELECT game_channel_sources(sqlc.arg(game_id),true)::jsonb;

-- name: GameDistributionIdentity :one
SELECT game_distribution_key(sqlc.arg(platform),sqlc.arg(address),sqlc.arg(external_id))::text;

-- name: GameDistributionOwner :one
SELECT game_id FROM game_sources WHERE platform_code=$1 AND distribution_key=$2;

-- name: SetGameDraftInformation :exec
UPDATE games SET draft_information=$2,draft_distribution=$3 WHERE id=$1;

-- name: PublishGameInformation :exec
UPDATE games SET published_information=draft_information,draft_distribution=NULL WHERE id=$1;

-- name: GameSteamSuggestion :one
SELECT m.payload FROM games g JOIN game_sources s ON s.game_id=g.id
JOIN game_source_metadata m ON m.game_source_id=s.id
WHERE g.id=$1 AND s.active AND s.platform_code='steam' AND NOT game_steam_demo(s.id) AND m.section='details' AND m.state='present' AND m.payload IS NOT NULL
ORDER BY (s.id=g.intake_display_source) DESC NULLS LAST,(m.locale='en') DESC,m.observed_at DESC,s.id LIMIT 1;

-- name: GameSteamLinkSuggestions :many
-- Read only link evidence from the active source, never the description or support email.
SELECT s.external_key,
 jsonb_build_object('app_id',m.payload->'app_id','tier',m.payload->'tier','source_url',m.payload->'source_url',
  'website',m.payload->'website','support_info',jsonb_build_object('url',m.payload#>'{support_info,url}'),
  'invalid',m.payload->'invalid','truncated',m.payload->'truncated')::jsonb AS evidence
FROM games g JOIN game_sources s ON s.game_id=g.id
JOIN game_source_media m ON m.game_source_id=s.id
JOIN collection_bindings b ON b.id=m.binding_id AND b.game_source_id=s.id AND b.game_id=g.id
WHERE g.id=$1 AND s.active AND s.platform_code='steam' AND NOT game_steam_demo(s.id)
 AND b.effective_until IS NULL AND b.purpose='steam' AND m.state='present'
 AND m.output_schema=3 AND m.ruleset='gofurry-steam-rich-3'
 AND (m.payload ? 'website' OR m.payload#>>'{support_info,url}' IS NOT NULL)
ORDER BY (s.id=g.intake_display_source) DESC NULLS LAST,(m.locale='en') DESC,m.confirmed_at DESC,s.id,m.id;
