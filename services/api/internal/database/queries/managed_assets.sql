-- name: CreateEditorialGameAsset :one
INSERT INTO game_assets (game_id,platform_code,external_key,kind,category,source_family,source_role,source_identity,name)
VALUES ($1,'editorial','editorial',$2,$2,'editorial',$2,$3,$4)
ON CONFLICT (game_id,kind,source_identity) WHERE game_source_id IS NULL
DO UPDATE SET source_identity=excluded.source_identity RETURNING id;

-- name: CreateEditorialAssetVariant :exec
INSERT INTO game_asset_variants (asset_id,variant_key,url,object_key,format,source_role,source_asset_id,source_slot,source_digest,source_family,width,height)
VALUES ($1,$2,$3,sqlc.narg(object_key),sqlc.narg(format),'editorial',$4,'editorial','','editorial',sqlc.narg(width),sqlc.narg(height))
ON CONFLICT DO NOTHING;

-- name: ReserveGameImage :one
INSERT INTO managed_game_images (object_key,width,height) VALUES ($1,$2,$3)
ON CONFLICT (object_key) DO UPDATE SET object_key=excluded.object_key RETURNING owner_token;

-- name: LockGameImage :one
SELECT * FROM managed_game_images WHERE object_key=$1 FOR UPDATE;

-- name: MarkGameImageForDeletion :exec
UPDATE managed_game_images SET deletion_pending=true WHERE object_key=$1;

-- name: ForgetGameImage :exec
DELETE FROM managed_game_images WHERE object_key=$1;

-- name: AssetReferences :many
WITH requested AS (SELECT unnest(sqlc.arg(keys)::text[]) AS key)
SELECT r.key::text AS key,'wallpaper'::text AS kind,w.id::text AS target,w.title::text AS label
 FROM requested r JOIN start_wallpapers w ON r.key IN (w.image_key,w.preview_key)
UNION ALL
SELECT r.key,'site',s.public_id,s.slug FROM requested r JOIN sites s ON r.key IN (s.logo_asset_key,s.featured_cover_asset_key)
UNION ALL
SELECT DISTINCT r.key,'game_asset',g.public_id,g.slug FROM requested r
 JOIN game_asset_variants v ON v.object_key=r.key JOIN game_assets a ON a.id=v.asset_id JOIN games g ON g.id=a.game_id
UNION ALL
SELECT DISTINCT r.key,CASE WHEN p.kind='notice' THEN 'notice' ELSE 'publication' END,p.id,p.id
 FROM requested r JOIN publications p ON (p.draft->'assets') ? r.key OR (p.live->'assets') ? r.key
UNION ALL
SELECT DISTINCT r.key,'game_draft_content',g.public_id,g.slug FROM requested r
 JOIN game_localizations l ON left(r.key,13)='games/images/' AND strpos(l.description,r.key)>0 JOIN games g ON g.id=l.game_id
UNION ALL
SELECT DISTINCT r.key,'game_published_content',g.public_id,g.slug FROM requested r
 JOIN game_published_localizations l ON left(r.key,13)='games/images/' AND strpos(l.description,r.key)>0 JOIN games g ON g.id=l.game_id
UNION ALL
SELECT DISTINCT r.key,'game_description_history',g.public_id,g.slug FROM requested r
 JOIN game_description_history h ON strpos(h.details::text,r.key)>0 JOIN games g ON g.id=h.game_id
UNION ALL
SELECT DISTINCT r.key,'advertising',c.id::text,c.name FROM requested r
 JOIN advertising_creatives v ON v.object_key=r.key JOIN advertising_campaigns c ON c.id=v.campaign_id
UNION ALL
SELECT r.key,'promotion_preview',p.object_key,p.object_key FROM requested r JOIN promotion_images p ON p.still_key=r.key
UNION ALL
SELECT r.key,'game_event',e.public_id,e.public_id FROM requested r JOIN game_events e ON e.cover_key=r.key;

-- name: AssetDimensions :many
WITH requested AS (SELECT unnest(sqlc.arg(keys)::text[]) AS key)
SELECT r.key::text AS key,w.width,w.height FROM requested r JOIN start_wallpapers w ON r.key=w.image_key
UNION
SELECT r.key,w.preview_width,w.preview_height FROM requested r JOIN start_wallpapers w ON r.key=w.preview_key
UNION
SELECT r.key,g.width,g.height FROM requested r JOIN managed_game_images g ON r.key=g.object_key
UNION
SELECT r.key,p.width,p.height FROM requested r JOIN promotion_images p ON r.key=p.object_key;
-- name: ReadGameImage :one
SELECT * FROM managed_game_images WHERE object_key=$1;

-- name: MarkGameImageReady :exec
UPDATE managed_game_images SET ready=true WHERE object_key=$1 AND NOT ready;
