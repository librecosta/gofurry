-- name: EnsureV2SteamSource :exec
INSERT INTO collection_sources (id,namespace,provider,resource_type,external_key)
SELECT uuidv7(),'harvest-v2','steam','app',sqlc.arg(source_key)::text
WHERE EXISTS (
 SELECT 1 FROM game_sources s JOIN games g ON g.id=s.game_id
 WHERE s.platform_code='steam' AND s.external_key=sqlc.arg(source_key) AND s.active AND g.status IN ('draft','published'))
ON CONFLICT (namespace,provider,resource_type,external_key) DO NOTHING;

-- name: EnsureV2SteamBindings :exec
INSERT INTO collection_bindings (id,source_id,resource_type,game_id,game_source_id,purpose,effective_from)
SELECT uuidv7(),src.id,'app',s.game_id,s.id,'steam',
 CASE WHEN EXISTS (SELECT FROM collection_bindings b WHERE b.game_source_id=s.id AND b.effective_until IS NOT NULL)
      THEN transaction_timestamp() ELSE uuid_extract_timestamp(s.id) END
FROM game_sources s JOIN games g ON g.id=s.game_id
JOIN collection_sources src ON src.external_key=s.external_key AND src.provider='steam' AND src.resource_type='app' AND src.namespace='harvest-v2'
WHERE s.platform_code='steam' AND s.external_key=$1 AND s.active AND g.status IN ('draft','published')
AND NOT EXISTS (
 SELECT 1 FROM collection_bindings b
 WHERE b.game_source_id=s.id AND b.source_id=src.id AND b.purpose='steam' AND b.effective_until IS NULL)
ON CONFLICT DO NOTHING;

-- name: V2SteamGameBindings :many
SELECT DISTINCT ON (s.id) s.id AS game_source_id, s.game_id, b.id AS binding_id,
 b.source_id AS collection_source_id, b.effective_from,b.steam_snapshot_applied,
 EXISTS (SELECT FROM collection_bindings prev WHERE prev.game_source_id=s.id AND prev.effective_until IS NOT NULL) AS rebound
FROM game_sources s JOIN games g ON g.id=s.game_id
JOIN collection_bindings b ON b.game_source_id=s.id AND b.game_id=s.game_id AND b.purpose='steam' AND b.effective_until IS NULL
JOIN collection_sources src ON src.id=b.source_id AND src.provider='steam' AND src.resource_type='app'
 AND src.external_key=s.external_key AND src.namespace='harvest-v2' AND src.target_id IS NULL
WHERE s.platform_code='steam' AND s.external_key=$1 AND s.active AND g.status IN ('draft','published')
ORDER BY s.id,b.effective_from DESC,b.id;

-- name: MarkSteamSnapshotApplied :exec
UPDATE collection_bindings SET steam_snapshot_applied=true
WHERE id=$1 AND effective_until IS NULL AND NOT steam_snapshot_applied;

-- name: PutV2SteamMetadata :exec
INSERT INTO game_source_metadata AS old (game_source_id,locale,store_country,egress_region,section,binding_id,scope_key,
 position,event_at,state,output_schema,ruleset,observation_id,content_hash,observed_at,confirmed_at,payload)
VALUES (sqlc.arg(game_source_id),sqlc.arg(locale),sqlc.arg(store_country),sqlc.arg(egress),sqlc.arg(section),sqlc.arg(binding_id),sqlc.arg(scope_key),
 sqlc.arg(position),sqlc.arg(received_at),'present',1,'gofurry-steam-1',sqlc.arg(observation_id),sqlc.arg(content_hash),
 sqlc.arg(observed_at),sqlc.arg(observed_at),sqlc.arg(payload))
ON CONFLICT (game_source_id,locale,store_country,egress_region,section) DO UPDATE SET
 binding_id=excluded.binding_id,scope_key=excluded.scope_key,epoch=NULL,position=excluded.position,event_at=excluded.event_at,state='present',
 output_schema=excluded.output_schema,ruleset=excluded.ruleset,
 observation_id=CASE WHEN old.binding_id=excluded.binding_id AND old.content_hash=excluded.content_hash AND old.epoch IS NULL THEN old.observation_id ELSE excluded.observation_id END,
 content_hash=excluded.content_hash,observed_at=CASE WHEN old.binding_id=excluded.binding_id AND old.content_hash=excluded.content_hash AND old.epoch IS NULL
  THEN old.observed_at ELSE excluded.observed_at END,
 confirmed_at=excluded.confirmed_at,payload=excluded.payload
WHERE excluded.confirmed_at>coalesce(old.confirmed_at,old.event_at)
 AND NOT (excluded.section='details' AND coalesce(old.payload->>'description','')<>'' AND coalesce(excluded.payload->>'description','')='');

-- name: MatchesLastV2SteamMedia :one
SELECT coalesce((
 SELECT (m.content_hash=sqlc.arg(content_hash)::text AND m.egress_region<>sqlc.arg(egress)::text)
 FROM game_source_media m
 WHERE m.game_source_id=sqlc.arg(game_source_id) AND m.binding_id=sqlc.arg(binding_id)
  AND m.namespace='harvest-v2' AND m.capability=sqlc.arg(capability)
  AND m.output_schema=sqlc.arg(output_schema) AND m.locale=sqlc.arg(locale)
  AND m.store_country=sqlc.arg(store_country) AND m.ruleset=sqlc.arg(ruleset)
  AND m.state='present'
 ORDER BY m.confirmed_at DESC,m.id DESC LIMIT 1
),false)::boolean;

-- name: PutV2SteamMedia :one
INSERT INTO game_source_media AS old (game_source_id,collection_source_id,binding_id,namespace,capability,output_schema,
 locale,store_country,egress_region,requested_egress_region,scope_key,position,event_at,state,observation_id,content_hash,
 ruleset,observed_at,confirmed_at,payload)
VALUES (sqlc.arg(game_source_id),sqlc.arg(collection_source_id),sqlc.arg(binding_id),'harvest-v2',sqlc.arg(capability),sqlc.arg(output_schema),
 sqlc.arg(locale),sqlc.arg(store_country),sqlc.arg(egress),'',sqlc.arg(scope_key),sqlc.arg(position),sqlc.arg(received_at),
 sqlc.arg(state),sqlc.arg(observation_id),sqlc.arg(content_hash),sqlc.arg(ruleset),sqlc.arg(observed_at),sqlc.arg(confirmed_at),sqlc.arg(payload))
ON CONFLICT (game_source_id,namespace,capability,output_schema,scope_key,egress_region) DO UPDATE SET
 collection_source_id=excluded.collection_source_id,binding_id=excluded.binding_id,position=excluded.position,event_at=excluded.event_at,state=excluded.state,
 observation_id=CASE WHEN (old.content_hash,old.binding_id)=(excluded.content_hash,excluded.binding_id) THEN old.observation_id ELSE excluded.observation_id END,
 content_hash=excluded.content_hash,observed_at=CASE WHEN (old.content_hash,old.binding_id)=(excluded.content_hash,excluded.binding_id)
  THEN old.observed_at ELSE excluded.observed_at END,confirmed_at=excluded.confirmed_at,payload=excluded.payload
WHERE excluded.confirmed_at>old.confirmed_at
RETURNING old.*;

-- name: PutV2SteamPlayerHour :exec
INSERT INTO game_player_daily AS old (game_source_id,egress_region,utc_day,samples)
SELECT sqlc.arg(game_source_id),sqlc.arg(egress),(sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::date,
 jsonb_build_object((extract(hour FROM sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::int*2)::text,
 jsonb_build_array(sqlc.arg(players)::bigint,sqlc.arg(observed_at)::timestamptz,sqlc.arg(observation_id)::uuid,sqlc.arg(binding_id)::uuid))
WHERE NOT EXISTS (SELECT 1 FROM game_player_daily d
 WHERE d.game_source_id=sqlc.arg(game_source_id)
  AND d.utc_day=(sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::date
  AND d.samples->(extract(hour FROM sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::int*2)::text->>3=sqlc.arg(binding_id)::uuid::text)
ON CONFLICT (game_source_id,egress_region,utc_day) DO UPDATE SET samples=old.samples||excluded.samples
WHERE NOT EXISTS (SELECT FROM jsonb_each(excluded.samples) point
 WHERE (old.samples->point.key->>1)::timestamptz >= (point.value->>1)::timestamptz);

-- name: PutV2SteamPrice :exec
INSERT INTO game_price_observations (game_source_id,binding_id,observation_id,egress_region,store_country,currency,locale,utc_day,
 observed_at,state,original,final,discount,confirmed_at,output_schema)
SELECT sqlc.arg(game_source_id),sqlc.arg(binding_id),sqlc.arg(observation_id),sqlc.arg(egress),sqlc.arg(store_country),
 sqlc.arg(currency),sqlc.arg(locale),(sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::date,
 sqlc.arg(observed_at),sqlc.arg(state),sqlc.narg(original)::bigint,sqlc.narg(final)::bigint,sqlc.narg(discount)::integer,sqlc.arg(observed_at),3
WHERE NOT EXISTS (SELECT 1 FROM game_price_observations p WHERE p.game_source_id=sqlc.arg(game_source_id)
 AND p.egress_region=sqlc.arg(egress) AND p.store_country=sqlc.arg(store_country) AND p.currency=sqlc.arg(currency)
 AND p.locale=sqlc.arg(locale) AND p.utc_day=(sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::date
 AND p.observed_at=sqlc.arg(observed_at) AND p.state=sqlc.arg(state)
 AND (p.original,p.final,p.discount) IS NOT DISTINCT FROM (sqlc.narg(original)::bigint,sqlc.narg(final)::bigint,sqlc.narg(discount)::integer))
ON CONFLICT DO NOTHING;
