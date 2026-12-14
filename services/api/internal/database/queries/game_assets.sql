-- name: PutCurrentGameAssets :exec
INSERT INTO game_assets AS old (game_id,game_source_id,platform_code,external_key,kind,category,source_family,source_role,source_identity,
 source_candidate,binding_id,locale,store_country,confirmed_at,name,original_order,highlight)
SELECT s.game_id,s.id,s.platform_code,s.external_key,x.kind,x.category,sqlc.arg(source_family),x.role,x.identity,
 true,sqlc.arg(binding_id),sqlc.arg(locale),sqlc.arg(store_country),sqlc.arg(confirmed_at),x.name,x.original_order,x.highlight
FROM game_sources s CROSS JOIN jsonb_to_recordset(sqlc.arg(items)::jsonb)
 AS x(kind text,category text,role text,identity text,name text,original_order int,highlight bool)
WHERE s.id=sqlc.arg(game_source_id)
ON CONFLICT (game_source_id,source_family,locale,store_country,source_role,source_identity) WHERE source_candidate
DO UPDATE SET binding_id=excluded.binding_id,kind=excluded.kind,category=excluded.category,confirmed_at=excluded.confirmed_at,
 name=excluded.name,original_order=excluded.original_order,highlight=excluded.highlight
WHERE excluded.confirmed_at>=old.confirmed_at
 AND (excluded.binding_id,excluded.confirmed_at,excluded.kind,excluded.category,excluded.name,excluded.original_order,excluded.highlight)
  IS DISTINCT FROM (old.binding_id,old.confirmed_at,old.kind,old.category,old.name,old.original_order,old.highlight);

-- name: PutCurrentGameAssetVariants :exec
INSERT INTO game_asset_variants AS old (asset_id,variant_key,url,format,source_role,source_asset_id,source_slot,source_digest,source_family,source_order)
SELECT a.id,v.key,v.url,nullif(v.format,''),v.role,v.source_id,v.slot,v.digest,v.family,v.source_order
FROM jsonb_to_recordset(sqlc.arg(items)::jsonb) AS x(role text,identity text,variants jsonb)
JOIN game_assets a ON a.source_candidate AND a.game_source_id=sqlc.arg(game_source_id) AND a.locale=sqlc.arg(locale)
 AND a.source_family=sqlc.arg(source_family) AND a.store_country=sqlc.arg(store_country) AND a.confirmed_at=sqlc.arg(confirmed_at)
 AND a.source_role=x.role AND a.source_identity=x.identity
CROSS JOIN jsonb_to_recordset(x.variants)
 AS v(key text,url text,format text,role text,source_id text,slot text,digest text,family text,source_order int)
ON CONFLICT (asset_id,variant_key) DO UPDATE SET url=excluded.url,format=excluded.format,source_role=excluded.source_role,
 source_asset_id=excluded.source_asset_id,source_slot=excluded.source_slot,source_digest=excluded.source_digest,
 source_family=excluded.source_family,source_order=excluded.source_order
WHERE (old.url,old.format,old.source_role,old.source_asset_id,old.source_slot,old.source_digest,old.source_family,old.source_order)
 IS DISTINCT FROM (excluded.url,excluded.format,excluded.source_role,excluded.source_asset_id,excluded.source_slot,excluded.source_digest,excluded.source_family,excluded.source_order);

-- name: RemoveMissingCurrentGameAssetVariants :exec
DELETE FROM game_asset_variants t USING game_assets a, jsonb_to_recordset(sqlc.arg(items)::jsonb) AS x(role text,identity text,variants jsonb)
WHERE t.asset_id=a.id AND a.source_candidate AND a.game_source_id=sqlc.arg(game_source_id) AND a.locale=sqlc.arg(locale)
 AND a.source_family=sqlc.arg(source_family) AND a.store_country=sqlc.arg(store_country) AND a.confirmed_at=sqlc.arg(confirmed_at)
 AND a.source_role=x.role AND a.source_identity=x.identity
 AND NOT EXISTS (SELECT FROM jsonb_to_recordset(x.variants) AS v(key text) WHERE v.key=t.variant_key);

-- name: RemoveMissingCurrentGameAssets :exec
DELETE FROM game_assets a WHERE a.source_candidate AND a.game_source_id=sqlc.arg(game_source_id)
 AND a.locale=sqlc.arg(locale) AND a.source_family=sqlc.arg(source_family) AND a.store_country=sqlc.arg(store_country)
 AND a.confirmed_at<=sqlc.arg(confirmed_at)
 AND NOT EXISTS (SELECT FROM jsonb_to_recordset(sqlc.arg(items)::jsonb) AS x(role text,identity text)
 WHERE x.role=a.source_role AND x.identity=a.source_identity);

-- name: GameAssetSteamBinding :one
SELECT gs.game_id,gs.external_key FROM game_sources gs
JOIN collection_bindings b ON b.game_id=gs.game_id AND b.game_source_id=gs.id AND b.purpose='steam'
JOIN collection_sources cs ON cs.id=b.source_id AND cs.external_key=gs.external_key AND cs.resource_type='app' AND cs.provider='steam'
WHERE gs.id=sqlc.arg(game_source_id) AND gs.platform_code='steam' AND b.id=sqlc.arg(binding_id)
 AND cs.id=sqlc.arg(collection_source_id)
 AND ((sqlc.narg(target_id)::uuid IS NULL AND sqlc.arg(namespace)::text='harvest-v2'
  AND cs.namespace='harvest-v2' AND cs.target_id IS NULL)
  OR (cs.target_id=sqlc.narg(target_id)::uuid AND cs.namespace=sqlc.arg(namespace)::text));

-- name: ListGameAssets :many
WITH page AS MATERIALIZED (
 SELECT a.*
 FROM game_assets a LEFT JOIN game_asset_library l ON l.asset_id=a.id AND l.game_id=a.game_id
 LEFT JOIN game_sources s ON s.id=a.game_source_id
 LEFT JOIN collection_bindings b ON b.id=a.binding_id
 WHERE a.game_id=sqlc.arg(game_id) AND a.id>sqlc.arg(after_id)::uuid
 AND CASE WHEN sqlc.arg(library_only)::boolean THEN l.asset_id IS NOT NULL ELSE a.source_candidate AND s.active AND b.effective_until IS NULL END
 AND (sqlc.arg(platform)::text='' OR a.platform_code=sqlc.arg(platform))
 AND (sqlc.arg(kind)::text='' OR a.kind=sqlc.arg(kind))
 AND (sqlc.arg(category)::text='' OR a.category=sqlc.arg(category))
 AND (sqlc.arg(locale)::text='' OR a.locale=sqlc.arg(locale))
 AND (sqlc.arg(source_role)::text='' OR a.source_role=sqlc.arg(source_role) OR EXISTS (
   SELECT FROM game_asset_variants t WHERE t.asset_id=a.id AND t.source_role=sqlc.arg(source_role)))
 ORDER BY a.id LIMIT sqlc.arg(take_rows)
)
SELECT sqlc.embed(a),coalesce(l.selected_at,retained.selected_at)::timestamptz AS selected_at,
 coalesce((SELECT coalesce(t.object_key,t.url) FROM game_asset_variants t WHERE t.asset_id=a.id
  AND t.variant_key IN ('standard','2x','thumbnail','full','poster')
  ORDER BY CASE t.variant_key WHEN 'standard' THEN 0 WHEN 'thumbnail' THEN 1 WHEN 'poster' THEN 2 ELSE 3 END,t.variant_key LIMIT 1),'')::text AS preview_url
FROM game_assets a JOIN page p ON p.id=a.id
LEFT JOIN game_asset_library l ON l.game_id=a.game_id AND l.asset_id=a.id
LEFT JOIN LATERAL (
 SELECT l.selected_at FROM game_assets kept JOIN game_asset_library l ON l.game_id=kept.game_id AND l.asset_id=kept.id
 WHERE a.source_candidate AND kept.game_id=a.game_id AND NOT kept.source_candidate
 AND (kept.game_source_id,kept.source_family,kept.locale,kept.store_country,kept.source_role,kept.source_identity,kept.name)
   = (a.game_source_id,a.source_family,a.locale,a.store_country,a.source_role,a.source_identity,a.name)
 AND kept.highlight IS NOT DISTINCT FROM a.highlight AND game_same_asset_resources(a.id,kept.id)
 ORDER BY l.selected_at DESC LIMIT 1
) retained ON true
ORDER BY a.id;

-- name: ReadGameAsset :one
SELECT sqlc.embed(a),l.selected_at
FROM game_assets a LEFT JOIN game_asset_library l ON l.game_id=a.game_id AND l.asset_id=a.id
WHERE a.game_id=sqlc.arg(game_id) AND a.id=sqlc.arg(asset_id)
 AND (NOT a.source_candidate OR EXISTS (
  SELECT FROM game_sources s JOIN collection_bindings b ON b.id=a.binding_id
  WHERE s.id=a.game_source_id AND s.active AND b.effective_until IS NULL));

-- name: ListGameAssetVariants :many
SELECT * FROM game_asset_variants WHERE asset_id=$1 ORDER BY variant_key;

-- name: LockSelectableGameAsset :one
SELECT a.* FROM game_assets a
WHERE a.id=sqlc.arg(asset_id) AND a.game_id=sqlc.arg(game_id)
 AND (NOT a.source_candidate OR EXISTS (
  SELECT FROM game_sources s JOIN collection_bindings b ON b.id=a.binding_id
  WHERE s.id=a.game_source_id AND s.active AND b.effective_until IS NULL))
FOR UPDATE;

-- name: FindAdoptedGameAsset :one
SELECT kept.id FROM game_assets a JOIN game_assets kept ON kept.game_id=a.game_id AND NOT kept.source_candidate
 AND (kept.game_source_id,kept.source_family,kept.locale,kept.store_country,kept.source_role,kept.source_identity,kept.name)
  = (a.game_source_id,a.source_family,a.locale,a.store_country,a.source_role,a.source_identity,a.name)
 AND kept.highlight IS NOT DISTINCT FROM a.highlight
WHERE a.id=$1 AND game_same_asset_resources(a.id,kept.id)
ORDER BY kept.id LIMIT 1;

-- name: CopyGameAsset :one
INSERT INTO game_assets (game_id,game_source_id,platform_code,external_key,kind,category,source_family,source_role,source_identity,
 binding_id,locale,store_country,name,original_order,highlight)
SELECT game_id,game_source_id,platform_code,external_key,kind,category,source_family,source_role,source_identity,
 binding_id,locale,store_country,name,original_order,highlight FROM game_assets a WHERE a.id=$1
RETURNING id;

-- name: CopyGameAssetVariants :exec
INSERT INTO game_asset_variants (asset_id,variant_key,url,object_key,format,source_role,source_asset_id,source_slot,source_digest,source_family,source_order,width,height)
SELECT sqlc.arg(new_asset),variant_key,url,object_key,format,source_role,source_asset_id,source_slot,source_digest,source_family,source_order,width,height
FROM game_asset_variants v WHERE v.asset_id=sqlc.arg(source_asset);

-- name: AddGameAssetLibrary :execrows
INSERT INTO game_asset_library (game_id,asset_id,selected_by,selection_origin)
SELECT a.game_id,a.id,sqlc.narg(selected_by),sqlc.arg(selection_origin)
FROM game_assets a WHERE a.id=sqlc.arg(asset_id) AND a.game_id=sqlc.arg(game_id) AND NOT a.source_candidate
ON CONFLICT DO NOTHING;

-- name: RemoveGameAssetLibrary :execrows
DELETE FROM game_asset_library WHERE game_id=$1 AND asset_id=$2;

-- name: RemoveUnusedGameAsset :exec
DELETE FROM game_assets a WHERE a.id=$1 AND NOT a.source_candidate
 AND NOT EXISTS (SELECT FROM game_asset_library l WHERE l.asset_id=a.id AND l.game_id=a.game_id)
 AND NOT EXISTS (SELECT FROM game_asset_presentation_items i WHERE i.asset_id=a.id AND i.game_id=a.game_id);

-- name: ReadGameAssetPresentation :one
SELECT * FROM game_asset_presentations WHERE game_id=$1 AND locale=$2 AND surface=$3;

-- name: ReadPublicGameAssetPresentation :one
SELECT p.game_id,p.locale,p.revision,game_public_cover(g.id,sqlc.arg(locale)::text)::jsonb AS cover
FROM games g CROSS JOIN LATERAL game_public_presentation(g.id,sqlc.arg(locale)::text) p
WHERE g.public_id=sqlc.arg(public_id);

-- name: ListGameAssetPresentation :many
SELECT i.slot,i.position,i.asset_id,i.variant_key,a.platform_code,a.kind,a.category,a.source_role,
 a.source_identity,a.name,a.highlight,
 CASE WHEN sqlc.arg(include_preview)::boolean THEN coalesce((SELECT jsonb_object_agg(t.variant_key,coalesce(t.object_key,t.url)) FROM game_asset_variants t WHERE t.asset_id=a.id
  AND t.variant_key IN ('standard','2x','thumbnail','full','poster','mp4_max','mp4_480','webm_max','webm_480','hls_h264','dash_h264','dash_av1','watch')), '{}'::jsonb) ELSE '{}'::jsonb END AS urls
FROM game_asset_presentation_items i JOIN game_assets a ON a.id=i.asset_id
WHERE i.game_id=sqlc.arg(game_id) AND i.surface=sqlc.arg(surface)
 AND (i.locale=sqlc.arg(locale) OR (sqlc.arg(shared_fallback)::boolean AND i.locale='und' AND NOT EXISTS (
   SELECT 1 FROM game_asset_presentation_items exact
   WHERE exact.game_id=i.game_id AND exact.surface=i.surface AND exact.slot=i.slot AND exact.locale=sqlc.arg(locale))))
 AND (i.slot=sqlc.arg(slot) OR (sqlc.arg(include_fixed_images)::boolean AND i.slot IN ('portrait','background')))
 AND i.position>sqlc.arg(after_position)::bigint
ORDER BY (i.slot<>sqlc.arg(slot)) DESC,i.position LIMIT sqlc.arg(take_rows);

-- name: EnsureGameAssetPresentation :exec
INSERT INTO game_asset_presentations (game_id,locale,surface,revision) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING;

-- name: ReviseGameAssetPresentation :exec
UPDATE game_asset_presentations SET revision=$4,automatic=false WHERE game_id=$1 AND locale=$2 AND surface=$3;

-- name: SetGameAssetPresentationItem :execrows
INSERT INTO game_asset_presentation_items (game_id,locale,surface,slot,position,asset_id,variant_key)
VALUES ($1,$2,$3,$4,$5,$6,$7)
ON CONFLICT (game_id,locale,surface,slot,position) DO UPDATE
SET asset_id=excluded.asset_id,variant_key=excluded.variant_key
WHERE (game_asset_presentation_items.asset_id,game_asset_presentation_items.variant_key)
 IS DISTINCT FROM (excluded.asset_id,excluded.variant_key);

-- name: RemoveGameAssetPresentationItem :execrows
DELETE FROM game_asset_presentation_items WHERE game_id=$1 AND locale=$2 AND surface=$3 AND slot=$4 AND position=$5;

-- name: GameAssetPresentationPick :one
SELECT a.kind, EXISTS (SELECT 1 FROM game_asset_library l WHERE l.game_id=a.game_id AND l.asset_id=a.id)::boolean AS selected,
 (sqlc.narg(variant_key)::text IS NULL OR EXISTS (
  SELECT 1 FROM game_asset_variants t WHERE t.asset_id=a.id AND t.variant_key=sqlc.narg(variant_key)))::boolean AS variant_valid
FROM game_assets a WHERE a.id=sqlc.arg(asset_id) AND a.game_id=sqlc.arg(game_id) AND NOT a.source_candidate;

-- name: GameAssetPresentationChanged :one
WITH drafts AS (
 SELECT p.locale,i.slot,i.position,i.asset_id,i.variant_key
 FROM game_asset_presentations p LEFT JOIN game_asset_presentation_items i USING(game_id,locale,surface)
 WHERE p.game_id=$1 AND p.surface='draft'
), published AS (
 SELECT p.locale,i.slot,i.position,i.asset_id,i.variant_key
 FROM game_asset_presentations p LEFT JOIN game_asset_presentation_items i USING(game_id,locale,surface)
 WHERE p.game_id=$1 AND p.surface='published'
)
SELECT EXISTS ((SELECT * FROM drafts EXCEPT SELECT * FROM published)
 UNION ALL (SELECT * FROM published EXCEPT SELECT * FROM drafts));

-- name: ClearPublishedGameAssetPresentation :exec
DELETE FROM game_asset_presentations WHERE game_id=$1 AND surface='published';

-- name: SnapshotGameAssetPresentation :exec
INSERT INTO game_asset_presentations (game_id,locale,surface,revision)
SELECT p.game_id,p.locale,'published',sqlc.arg(revision) FROM game_asset_presentations p WHERE p.game_id=sqlc.arg(game_id) AND p.surface='draft';

-- name: SnapshotGameAssetPresentationItems :exec
INSERT INTO game_asset_presentation_items (game_id,locale,surface,slot,position,asset_id,variant_key)
SELECT i.game_id,i.locale,'published',i.slot,i.position,i.asset_id,i.variant_key
FROM game_asset_presentation_items i WHERE i.game_id=$1 AND surface='draft';

-- name: RetainSteamAssets :exec
SELECT retain_steam_assets(sqlc.arg(game_id)::uuid);

-- name: SteamDraftLocales :many
SELECT l.locale FROM game_localizations l
WHERE l.game_id=$1 AND NOT EXISTS (
 SELECT FROM game_asset_presentations p WHERE p.game_id=l.game_id
 AND (p.surface='published' OR (p.locale IN (l.locale,'und') AND NOT p.automatic)))
ORDER BY l.locale;

-- name: SteamDraftAssets :many
SELECT a.id,a.locale,a.store_country,a.source_role,a.source_identity,
 (SELECT jsonb_object_agg(v.variant_key,v.url) FROM game_asset_variants v WHERE v.asset_id=a.id)::jsonb AS urls
FROM game_steam_library(sqlc.arg(game_id)::uuid) m JOIN game_assets a ON a.id=m.retained JOIN game_assets c ON c.id=m.candidate
ORDER BY c.original_order NULLS LAST,c.id;

-- name: SeedGamePresentation :execrows
WITH proposed AS MATERIALIZED (
 SELECT x.value->>'slot' AS slot,(x.value->>'position')::bigint AS position,(x.value->>'asset_id')::uuid AS asset_id FROM jsonb_array_elements(sqlc.arg(items)::jsonb) AS x(value)
), previous AS MATERIALIZED (
 SELECT slot,position,asset_id FROM game_asset_presentation_items
 WHERE game_id=sqlc.arg(game_id) AND locale=sqlc.arg(locale) AND surface='draft'
)
INSERT INTO game_asset_presentations (game_id,locale,surface,revision,automatic)
SELECT sqlc.arg(game_id),sqlc.arg(locale),'draft',sqlc.arg(revision),true
WHERE EXISTS ((SELECT * FROM proposed EXCEPT SELECT * FROM previous)
 UNION ALL (SELECT * FROM previous EXCEPT SELECT * FROM proposed))
ON CONFLICT (game_id,locale,surface) DO UPDATE SET revision=excluded.revision
WHERE game_asset_presentations.automatic;

-- name: ClearAutomaticItems :exec
DELETE FROM game_asset_presentation_items WHERE game_id=$1 AND locale=$2 AND surface='draft';

-- name: InsertAutomaticItems :exec
INSERT INTO game_asset_presentation_items (game_id,locale,surface,slot,position,asset_id)
SELECT sqlc.arg(game_id),sqlc.arg(locale),'draft',x.slot,x.position,x.asset_id
FROM jsonb_to_recordset(sqlc.arg(items)::jsonb) AS x(slot text,position bigint,asset_id uuid);

-- name: PruneSteamAssets :exec
WITH unused AS (
 DELETE FROM game_asset_library l WHERE l.game_id=$1 AND l.selection_origin='steam'
 AND NOT EXISTS (SELECT FROM game_steam_library($1::uuid) m WHERE m.retained=l.asset_id)
 AND NOT EXISTS (SELECT FROM game_asset_presentation_items i WHERE i.game_id=l.game_id AND i.asset_id=l.asset_id)
 RETURNING l.asset_id
)
DELETE FROM game_assets a USING unused WHERE a.id=unused.asset_id;
