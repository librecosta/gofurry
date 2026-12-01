-- +goose Up
-- Preserve IDs and selections while moving any already materialized V2
-- evidence onto its product-local source links. Legacy evidence keeps its links.
INSERT INTO collection_sources (id,namespace,provider,resource_type,external_key)
SELECT DISTINCT ON (s.external_key) uuidv7(),'harvest-v2','steam','app',s.external_key
FROM game_sources s
WHERE s.platform_code='steam' AND (
 EXISTS (SELECT 1 FROM game_source_media m WHERE m.game_source_id=s.id AND m.namespace='harvest-v2')
 OR EXISTS (SELECT 1 FROM game_source_metadata m WHERE m.game_source_id=s.id AND m.epoch IS NULL))
ORDER BY s.external_key
ON CONFLICT (namespace,provider,resource_type,external_key) DO NOTHING;

INSERT INTO collection_bindings (id,source_id,resource_type,game_id,game_source_id,purpose,effective_from)
SELECT uuidv7(),src.id,'app',s.game_id,s.id,'steam',
 coalesce(uuid_extract_timestamp(s.id),g.created_at)
FROM game_sources s JOIN games g ON g.id=s.game_id
JOIN collection_sources src ON src.namespace='harvest-v2' AND src.provider='steam' AND src.resource_type='app'
 AND src.target_id IS NULL AND src.external_key=s.external_key
WHERE s.platform_code='steam' AND (
 EXISTS (SELECT 1 FROM game_source_media m WHERE m.game_source_id=s.id AND m.namespace='harvest-v2')
 OR EXISTS (SELECT 1 FROM game_source_metadata m WHERE m.game_source_id=s.id AND m.epoch IS NULL))
ON CONFLICT DO NOTHING;

UPDATE game_source_media m SET binding_id=b.id,collection_source_id=b.source_id
FROM collection_bindings b JOIN collection_sources src ON src.id=b.source_id
WHERE b.game_source_id=m.game_source_id AND b.effective_until IS NULL
 AND src.namespace='harvest-v2' AND src.provider='steam' AND src.target_id IS NULL
 AND m.namespace='harvest-v2' AND m.binding_id<>b.id;

UPDATE game_source_metadata m SET binding_id=b.id
FROM collection_bindings b JOIN collection_sources src ON src.id=b.source_id
WHERE b.game_source_id=m.game_source_id AND b.effective_until IS NULL
 AND src.namespace='harvest-v2' AND src.provider='steam' AND src.target_id IS NULL
 AND m.epoch IS NULL AND m.binding_id<>b.id;

UPDATE game_asset_versions v SET binding_id=b.id,
 origin=v.origin||jsonb_build_object('binding_id',b.id,'collection_source_id',b.source_id)
FROM game_assets a JOIN collection_bindings b ON b.game_source_id=a.game_source_id AND b.effective_until IS NULL
JOIN collection_sources src ON src.id=b.source_id AND src.namespace='harvest-v2' AND src.provider='steam' AND src.target_id IS NULL
WHERE v.asset_id=a.id AND v.origin->>'namespace'='harvest-v2' AND v.binding_id<>b.id
 AND NOT EXISTS (SELECT 1 FROM game_asset_versions newer WHERE newer.asset_id=v.asset_id AND newer.binding_id=b.id
  AND newer.observation_id=v.observation_id AND newer.scope_key=v.scope_key AND newer.egress_region=v.egress_region);

-- +goose Down
DO $$ BEGIN RAISE EXCEPTION 'Harvest V2 local lineage requires a forward repair or a verified restore'; END $$;
