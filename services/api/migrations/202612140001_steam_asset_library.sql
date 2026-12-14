-- +goose Up
-- Existing drafts, including intentionally empty ones, belong to their editors.
ALTER TABLE game_asset_presentations ADD COLUMN automatic boolean NOT NULL DEFAULT false;
ALTER TABLE game_asset_library DROP CONSTRAINT game_asset_library_selection_origin_check,
 ADD CONSTRAINT game_asset_library_selection_origin_check CHECK (selection_origin IN ('operator','media_v2','steam'));

-- Match immutable references by the same identity and resource comparison as manual adoption.
-- +goose StatementBegin
CREATE FUNCTION game_steam_library(work uuid) RETURNS TABLE(candidate uuid, retained uuid)
LANGUAGE sql STABLE AS $$
 SELECT a.id, (
  SELECT k.id FROM game_assets k
  WHERE k.game_id=a.game_id AND NOT k.source_candidate
   AND (k.game_source_id,k.source_family,k.locale,k.store_country,k.source_role,k.source_identity,k.name)
     = (a.game_source_id,a.source_family,a.locale,a.store_country,a.source_role,a.source_identity,a.name)
   AND k.highlight IS NOT DISTINCT FROM a.highlight AND game_same_asset_resources(a.id,k.id)
  ORDER BY k.id LIMIT 1
 )
 FROM game_assets a JOIN game_sources s ON s.id=a.game_source_id AND s.active
 JOIN collection_bindings b ON b.id=a.binding_id AND b.effective_until IS NULL
 WHERE a.game_id=work AND a.source_candidate AND a.platform_code='steam'
 AND EXISTS (SELECT FROM game_asset_variants v WHERE v.asset_id=a.id)
$$;
-- +goose StatementEnd

-- Only metadata and remote URLs are copied. Never fetch or upload media here.
-- +goose StatementBegin
CREATE FUNCTION retain_steam_assets(work uuid) RETURNS void LANGUAGE sql AS $$
 WITH targets AS MATERIALIZED (
  SELECT candidate,retained,coalesce(retained,uuidv7()) AS target FROM game_steam_library(work)
 ), copies AS (
  INSERT INTO game_assets (id,game_id,game_source_id,platform_code,external_key,kind,category,source_family,source_role,source_identity,
   binding_id,locale,store_country,name,original_order,highlight)
  SELECT t.target,a.game_id,a.game_source_id,a.platform_code,a.external_key,a.kind,a.category,a.source_family,a.source_role,a.source_identity,
   a.binding_id,a.locale,a.store_country,a.name,a.original_order,a.highlight
  FROM targets t JOIN game_assets a ON a.id=t.candidate WHERE t.retained IS NULL RETURNING id
 ), variants AS (
  INSERT INTO game_asset_variants (asset_id,variant_key,url,format,source_role,source_asset_id,source_slot,source_digest,source_family,source_order)
  SELECT c.id,v.variant_key,v.url,v.format,v.source_role,v.source_asset_id,v.source_slot,v.source_digest,v.source_family,v.source_order
  FROM copies c JOIN targets t ON t.target=c.id JOIN game_asset_variants v ON v.asset_id=t.candidate
 )
 INSERT INTO game_asset_library (game_id,asset_id,selection_origin)
 SELECT work,target,'steam' FROM targets ON CONFLICT DO NOTHING
$$;
-- +goose StatementEnd

-- Make previously collected media available without rewriting any presentation.
SELECT retain_steam_assets(game_id) FROM (SELECT DISTINCT game_id FROM game_assets WHERE source_candidate) games_with_media;

-- +goose Down
UPDATE game_asset_library SET selection_origin='media_v2' WHERE selection_origin='steam';
ALTER TABLE game_asset_library DROP CONSTRAINT game_asset_library_selection_origin_check,
 ADD CONSTRAINT game_asset_library_selection_origin_check CHECK (selection_origin IN ('operator','media_v2'));
DROP FUNCTION retain_steam_assets(uuid);
DROP FUNCTION game_steam_library(uuid);
ALTER TABLE game_asset_presentations DROP COLUMN automatic;
