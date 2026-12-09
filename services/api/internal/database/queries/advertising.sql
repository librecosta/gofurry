-- name: ReservePromotionImage :exec
INSERT INTO promotion_images (object_key,width,height) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING;

-- name: ReadPromotionImage :one
SELECT * FROM promotion_images WHERE object_key=$1;

-- name: LockPromotionImage :one
SELECT * FROM promotion_images WHERE object_key=$1 FOR UPDATE;

-- name: MarkPromotionImageReady :exec
UPDATE promotion_images SET ready=true,still_key=sqlc.narg(still_key)::text WHERE object_key=$1;

-- name: MarkPromotionImageForDeletion :exec
UPDATE promotion_images SET deletion_pending=true WHERE object_key=$1;

-- name: ForgetPromotionImage :exec
DELETE FROM promotion_images WHERE object_key=$1;

-- name: CreateAdvertisingCampaign :one
INSERT INTO advertising_campaigns(id,name,enabled,starts_at,ends_at,regions,placements,game_id)
VALUES ($1,$2,$3,$4,$5,$6,$7,sqlc.narg(game_id)::uuid) RETURNING revision;

-- name: EditAdvertisingCampaign :one
UPDATE advertising_campaigns SET name=$2,enabled=$3,starts_at=$4,ends_at=$5,regions=$6,placements=$7,
 game_id=sqlc.narg(game_id)::uuid,revision=revision+1,updated_at=statement_timestamp()
WHERE id=$1 AND revision=sqlc.arg(expected_revision) RETURNING revision;

-- name: SaveAdvertisingCreative :exec
INSERT INTO advertising_creatives(id,campaign_id,campaign_revision,locale,format,object_key,title,summary,target)
VALUES ($1,$2,$3,$4,$5,sqlc.narg(object_key)::text,$6,$7,$8);

-- name: ListAdvertisingCampaigns :many
SELECT a.*,coalesce(g.public_id,'')::text AS game_public_id,
 coalesce((SELECT jsonb_agg(jsonb_build_object('locale',c.locale,'format',c.format,'object_key',c.object_key,
 'title',c.title,'summary',c.summary,'target',c.target) ORDER BY c.format,c.locale) FROM advertising_creatives c
 WHERE c.campaign_id=a.id AND c.campaign_revision=a.revision),'[]'::jsonb)::jsonb AS creatives
FROM advertising_campaigns a LEFT JOIN games g ON g.id=a.game_id
WHERE NOT sqlc.arg(has_after)::boolean OR a.id<sqlc.arg(after_id)::uuid
ORDER BY a.id DESC LIMIT 33;

-- name: DeliverAdvertising :many
SELECT DISTINCT ON (slot.id,a.format) slot.id::text AS placement,a.campaign_id,a.creative_id,a.format,a.title,a.summary,a.target,
 coalesce(a.object_key,'')::text AS object_key,coalesce(a.still_key,'')::text AS still_key,
 coalesce(a.game_public_id,'')::text AS game_public_id
FROM (SELECT unnest(sqlc.arg(placements)::text[]) AS id) AS slot
JOIN advertising_live a ON slot.id=ANY(a.placements)
WHERE sqlc.arg(region)::text=ANY(a.regions) AND a.locale IN (sqlc.arg(locale)::text,'und')
AND (slot.id<>'games.overview.showcase' OR NOT a.game_linked OR a.game_eligible)
ORDER BY slot.id,a.format,(a.locale=sqlc.arg(locale)) DESC,
 md5(a.campaign_id::text || slot.id || (statement_timestamp() AT TIME ZONE 'UTC')::date::text),a.creative_id;

-- name: CountAdvertising :execrows
INSERT INTO advertising_days (campaign_id,creative_id,placement,region,utc_day,impressions,clicks)
SELECT a.campaign_id,a.creative_id,sqlc.arg(placement),sqlc.arg(region),sqlc.arg(utc_day),sqlc.arg(impressions),sqlc.arg(clicks)
FROM advertising_live a WHERE a.creative_id=sqlc.arg(creative_id) AND a.campaign_id=sqlc.arg(campaign_id)
 AND sqlc.arg(placement)::text=ANY(a.placements) AND sqlc.arg(region)::text=ANY(a.regions)
 AND a.format=ANY(sqlc.arg(formats)::text[])
 AND (sqlc.arg(placement)<>'games.overview.showcase' OR NOT a.game_linked OR a.game_eligible)
ON CONFLICT(campaign_id,creative_id,placement,region,utc_day) DO UPDATE
SET impressions=advertising_days.impressions+excluded.impressions,clicks=advertising_days.clicks+excluded.clicks;

-- name: AdvertisingStatistics :many
SELECT d.utc_day,d.region,d.placement,d.campaign_id,a.name,
 sum(d.impressions)::bigint AS impressions,sum(d.clicks)::bigint AS clicks
FROM advertising_days d JOIN advertising_campaigns a ON a.id=d.campaign_id
WHERE d.utc_day BETWEEN sqlc.arg(from_day)::date AND sqlc.arg(through_day)::date
 AND (sqlc.arg(region)::text='' OR d.region=sqlc.arg(region))
 AND (sqlc.arg(placement)::text='' OR d.placement=sqlc.arg(placement))
 AND (sqlc.narg(campaign_id)::uuid IS NULL OR d.campaign_id=sqlc.narg(campaign_id))
GROUP BY d.utc_day,d.region,d.placement,d.campaign_id,a.name
ORDER BY d.utc_day DESC,d.region,d.placement,d.campaign_id LIMIT 5001;


-- name: PromotedGameCard :one
SELECT (game_channel_card(g.id,g.public_id,g.slug,g.first_published_at,sqlc.arg(locale)::text,f.genres,f.systems,f.release_state,f.release,NULL)
 || jsonb_build_object('background',coalesce(game_public_image(g.id,sqlc.arg(locale)::text,'background'),game_public_image(g.id,sqlc.arg(locale)::text,'showcase_hero')),'free_distribution',game_free_distribution(g.id)))::jsonb AS card
FROM game_channel_public g
CROSS JOIN LATERAL game_channel_facts(g.id,g.intake_display_source,sqlc.arg(language)::text,sqlc.arg(country)::text,sqlc.arg(egress)::text)
 f(genres,systems,developers,release_state,release_day,release)
WHERE g.public_id=sqlc.arg(public_id) AND (NOT sqlc.arg(require_eligible)::boolean OR (SELECT showcase_eligible FROM games WHERE id=g.id));
