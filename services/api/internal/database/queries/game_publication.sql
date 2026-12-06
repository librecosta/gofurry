-- name: PreviewGamePublication :one
SELECT coalesce(jsonb_agg(jsonb_build_object('locale',p.locale,'name',p.name,'summary',p.summary,
 'text_source_id',p.text_source_id,'text_observation_id',p.text_observation_id,
 'text_source',CASE WHEN ts.id IS NOT NULL THEN jsonb_build_object('platform_code',ts.platform_code,'external_key',ts.external_key,'source_url',ts.source_url) END,

 'rich_details',rd.details) ORDER BY p.locale),'[]')::jsonb AS presentation
FROM game_localizations p
LEFT JOIN game_sources ts ON ts.id=p.text_source_id
LEFT JOIN game_draft_rich_details rd ON rd.game_id=p.game_id AND rd.locale=p.locale
WHERE p.game_id=$1;

-- name: ReadManagementPublishedGame :one
SELECT coalesce(jsonb_agg(jsonb_build_object('locale',p.locale,'name',p.name,'summary',p.summary,
 'text_source_id',p.text_source_id,'text_observation_id',p.text_observation_id,
 'text_source',CASE WHEN ts.id IS NOT NULL THEN jsonb_build_object('platform_code',ts.platform_code,'external_key',ts.external_key,'source_url',ts.source_url) END,

 'rich_details',p.rich_details,'publication_revision',p.revision) ORDER BY p.locale),'[]')::jsonb AS presentation
FROM game_published_localizations p
LEFT JOIN game_sources ts ON ts.id=p.text_source_id
WHERE p.game_id=$1;

-- name: PublishReviewedGame :one
UPDATE games SET status='published',content_rating='sfw',revision=revision+1,
 published_at=transaction_timestamp(),first_published_at=coalesce(first_published_at,published_at,transaction_timestamp()),
 updated_at=transaction_timestamp()
WHERE id=$1 AND status='draft' RETURNING *;

-- name: PublishReviewedGameChanges :one
UPDATE games SET slug=coalesce(draft_slug,slug),draft_slug=NULL,revision=revision+1,
 published_at=transaction_timestamp(),updated_at=transaction_timestamp()
WHERE id=$1 AND status='published' AND content_rating='sfw' RETURNING *;

-- name: ClearGamePublicationSnapshot :exec
DELETE FROM game_published_localizations WHERE game_id=$1;

-- name: SaveGamePublicationLocale :exec
INSERT INTO game_published_localizations
 (game_id,locale,name,summary,text_source_id,text_observation_id,revision,rich_details)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8);

-- name: SetDraftGameRating :one
UPDATE games SET content_rating=$2,revision=revision+1,updated_at=transaction_timestamp()
WHERE id=$1 AND status='draft' RETURNING *;

-- name: ManagementGameSourceCandidates :one
SELECT coalesce(jsonb_agg(to_jsonb(offers) ORDER BY observed_at DESC,source_id,observation_id,locale,section,store_country),'[]')::jsonb AS candidates
FROM (
 SELECT s.id AS source_id,m.observation_id,s.platform_code,s.external_key,
  CASE m.locale WHEN 'zh-cn' THEN 'zh' ELSE 'en' END::text AS locale,m.section,m.store_country,m.observed_at,
  left(btrim(m.payload->>'name'),160)::text AS name,
  left(btrim(coalesce(m.payload->>'description','')),2000)::text AS summary
 FROM game_sources s JOIN game_source_metadata m ON m.game_source_id=s.id
 WHERE s.game_id=sqlc.arg(game_id) AND s.active AND m.state='present' AND m.observation_id IS NOT NULL
  AND m.section='details' AND m.payload->>'type'='game' AND (m.locale='en' OR m.payload->>'localized'='true')
 UNION ALL
 SELECT s.id,i.profile_observation_id,s.platform_code,s.external_key,i.profile->>'locale','details',
  CASE WHEN i.profile_scope_key<>'' AND i.profile->>'locale'='en' AND i.platform_code='steam' THEN 'us' ELSE '' END,i.profile_at,
  left(btrim(i.profile->>'name'),160),left(btrim(coalesce(i.profile->>'summary','')),2000)
 FROM game_sources s JOIN game_intake_candidates i ON i.game_source_id=s.id AND i.game_id=s.game_id
 WHERE s.game_id=sqlc.arg(game_id) AND s.active AND i.state='accepted' AND i.profile_observation_id IS NOT NULL
  AND i.profile_at IS NOT NULL AND i.profile->>'locale' IN ('en','zh') AND btrim(i.profile->>'name')<>''
 ORDER BY observed_at DESC,source_id,observation_id,locale,section,store_country LIMIT 48
) offers;
