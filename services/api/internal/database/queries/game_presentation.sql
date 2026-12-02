-- name: ReadGamePresentation :one
WITH work AS MATERIALIZED (
 SELECT * FROM game_channel_public WHERE public_id=sqlc.arg(public_id)
), sources AS MATERIALIZED (
 SELECT s.* FROM game_sources s JOIN work g ON s.game_id=g.id
 ORDER BY s.active DESC,s.platform_code,s.external_key LIMIT 16
)
SELECT g.public_id,g.slug,g.intake_display_source AS preferred_source,game_published_text(g.id)::jsonb AS localizations,
 coalesce((SELECT jsonb_agg(jsonb_build_object('locale',p.locale,'source_id',p.media_source_id,'media',p.media,
  'observed_at',p.media_observed_at,'store_country',p.media_store_country,'cover_url',p.cover_url,'media_v2',p.media_v2,'rich_details',p.rich_details-'origin') ORDER BY p.locale)
  FROM game_published_localizations p WHERE p.game_id=g.id),'[]')::jsonb AS presentation,
 coalesce((SELECT jsonb_agg(jsonb_build_object(
  'id',s.id,'platform_code',s.platform_code,'external_key',s.external_key,'source_url',nullif(s.source_url,''),'active',s.active,
  'metadata',(SELECT coalesce(jsonb_agg(jsonb_build_object('locale',m.locale,'store_country',m.store_country,'egress_region',m.egress_region,
    'section',m.section,'state',CASE WHEN m.state='present' AND s.active AND b.effective_until IS NULL AND b.id IS NOT NULL
     AND ((m.epoch IS NULL AND EXISTS (SELECT 1 FROM harvest_v2_result_current r
       WHERE r.provider='steam' AND r.source_key=s.external_key AND r.section=m.section
        AND lower(r.egress_region)=m.egress_region AND r.content_hash=m.content_hash
        AND m.scope_key=encode(sha256(convert_to(r.condition_key,'UTF8')),'hex')))
      OR (m.epoch=cn.epoch AND EXISTS (
      SELECT 1 FROM collection_current c WHERE c.generation=cn.generation AND c.source_id=src.id AND c.capability='steam.details'
       AND c.output_schema=m.output_schema AND c.scope_key=m.scope_key AND c.position=m.position AND c.state='present')
     AND NOT EXISTS (SELECT 1 FROM collection_gaps gap WHERE gap.namespace=src.namespace AND gap.prior_generation=cn.generation)))
     THEN 'observed' ELSE 'historical' END,
    'genre_codes',d.genres,'release_precision',d.precision,'release_day',d.release_day,'scope_key',m.scope_key,'output_schema',m.output_schema,'ruleset',m.ruleset,'observation_id',m.observation_id,
    'content_hash',m.content_hash,'observed_at',m.observed_at,'confirmed_at',m.confirmed_at,
    'binding_id',m.binding_id,'target_id',CASE WHEN m.epoch IS NOT NULL THEN src.target_id END,
    'namespace',CASE WHEN m.epoch IS NULL THEN 'harvest-v2' ELSE src.namespace END,
    'verified_chinese',coalesce(m.payload->>'localized'='true',false),
    'details',CASE WHEN m.section='details' THEN m.payload-'localized' END,
    'media',CASE WHEN m.section='media' THEN m.payload END)
    ORDER BY m.locale,m.store_country,m.section),'[]')
   FROM (
    SELECT DISTINCT ON (m.locale,m.store_country,m.section) m.*
    FROM game_source_metadata m
    WHERE m.game_source_id=s.id AND (m.epoch IS NULL OR m.egress_region=sqlc.arg(egress_region)::text) AND m.payload IS NOT NULL
    ORDER BY m.locale,m.store_country,m.section,
      (m.epoch IS NULL) DESC, coalesce(m.confirmed_at,m.event_at) DESC,m.egress_region
   ) m
   LEFT JOIN game_channel_steam d ON d.game_source_id=m.game_source_id AND d.locale=m.locale AND d.store_country=m.store_country AND d.egress_region=m.egress_region AND d.section=m.section
   LEFT JOIN collection_bindings b ON b.id=m.binding_id AND b.game_source_id=s.id AND b.game_id=g.id
   LEFT JOIN collection_sources src ON src.id=b.source_id
   LEFT JOIN collection_consumer cn ON cn.namespace=src.namespace
   WHERE m.game_source_id=s.id),
  'prices',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.locale,p.store_country),'[]') FROM (
   (SELECT DISTINCT ON (c.scope->>'locale',c.scope->>'region') c.scope->>'locale' AS locale,c.scope->>'region' AS store_country,
    c.scope->>'egress_region' AS egress_region,c.scope_key,c.ruleset,c.output_schema,c.observation_id,c.content_hash,c.observed_at,c.confirmed_at,
    c.data->>'state' AS state,c.data->'amounts' AS amounts
   FROM collection_bindings b
   JOIN collection_sources src ON src.id=b.source_id AND src.provider='steam' AND src.resource_type='app' AND src.external_key=s.external_key
   JOIN collection_consumer cn ON cn.namespace=src.namespace
   JOIN collection_current c ON c.source_id=src.id AND c.generation=cn.generation
   WHERE s.active AND s.platform_code='steam' AND b.game_source_id=s.id AND b.game_id=g.id AND b.effective_until IS NULL AND b.purpose='steam'
    AND c.capability='steam.details' AND c.state='present' AND c.observation_id IS NOT NULL
    AND c.scope#>>'{dimensions,section}'='price' AND c.scope->>'egress_region'=sqlc.arg(egress_region)::text
    AND c.scope->>'locale' IN ('en','zh-cn') AND c.scope->>'region' IN ('cn','us','hk')
    AND c.scope->>'namespace'=src.namespace AND c.data->>'app_id'=s.external_key
    AND c.data->>'tier'='observed_storefront' AND c.data->>'source_url'='https://store.steampowered.com/api/appdetails'
    AND c.confirmed_at BETWEEN greatest(b.effective_from,statement_timestamp()-interval '48 hours') AND statement_timestamp()
    AND NOT EXISTS (SELECT 1 FROM harvest_v2_steam_prices r
     WHERE r.source_key=s.external_key
      AND r.locale=c.scope->>'locale' AND r.store_country=c.scope->>'region'
      AND r.observed_at BETWEEN statement_timestamp()-interval '48 hours' AND statement_timestamp()
      AND (r.data->>'state'='free' OR r.data#>>'{amounts,currency}'=
       CASE r.store_country WHEN 'cn' THEN 'CNY' WHEN 'us' THEN 'USD' WHEN 'hk' THEN 'HKD' END))
    AND NOT EXISTS (SELECT 1 FROM collection_gaps gap WHERE gap.namespace=src.namespace AND gap.prior_generation=cn.generation)
    AND EXISTS (SELECT 1 FROM collection_plan_bindings m JOIN collection_plans p ON p.id=m.plan_id AND p.source_id=m.source_id
     WHERE m.binding_id=b.id AND m.source_id=src.id AND p.capability=c.capability AND p.output_schema=c.output_schema
      AND p.scope=c.scope-'namespace'-'dimensions' AND m.attached_at<=c.confirmed_at)
    ORDER BY c.scope->>'locale',c.scope->>'region',c.confirmed_at DESC,c.output_schema DESC,src.id,c.observation_id)
   UNION ALL
   SELECT r.locale,r.store_country,r.egress_region,encode(sha256(convert_to(r.condition_key,'UTF8')),'hex'),
    'gofurry-steam-rich-3',3,r.id,r.content_hash,r.observed_at,r.observed_at,r.data->>'state',r.data->'amounts'
   FROM harvest_v2_steam_prices r
   WHERE s.active AND s.platform_code='steam' AND r.source_key=s.external_key
    AND r.locale IN ('en','zh-cn') AND r.store_country IN ('cn','us','hk')
    AND r.observed_at BETWEEN statement_timestamp()-interval '48 hours' AND statement_timestamp()
    AND (r.data->>'state'='free' OR r.data#>>'{amounts,currency}'=
     CASE r.store_country WHEN 'cn' THEN 'CNY' WHEN 'us' THEN 'USD' WHEN 'hk' THEN 'HKD' END)
   ORDER BY locale,store_country,confirmed_at DESC,output_schema DESC,observation_id LIMIT 6
  ) p),
  'news',(SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY n.published_at DESC,n.gid DESC),'[]') FROM (
   SELECT item.* FROM (
   SELECT DISTINCT ON (e.gid) e.gid,e.published_at,e.observed_at,e.observation_id,e.scope_key,e.value
   FROM collection_sources src JOIN game_evidence_news e ON e.source_id=src.id
   WHERE NOT sqlc.arg(omit_news)::boolean AND s.platform_code='steam' AND src.provider='steam' AND src.external_key=s.external_key
    AND (EXISTS (SELECT 1 FROM collection_bindings b WHERE b.game_source_id=s.id AND b.game_id=g.id AND b.source_id=src.id
     AND e.observed_at>=b.effective_from AND (b.effective_until IS NULL OR e.observed_at<b.effective_until)
     AND src.namespace='harvest-v2')
    OR EXISTS (SELECT 1 FROM collection_bindings b
     JOIN collection_plan_bindings m ON m.binding_id=b.id AND m.source_id=b.source_id
     JOIN collection_plans p ON p.id=m.plan_id AND p.source_id=m.source_id AND p.capability='steam.news'
     WHERE b.game_source_id=s.id AND b.game_id=g.id AND b.source_id=src.id
      AND e.observed_at>=greatest(b.effective_from,m.attached_at) AND (b.effective_until IS NULL OR e.observed_at<b.effective_until)
      AND p.scope->>'egress_region'=sqlc.arg(egress_region)::text
      -- The historical news table retains the canonical scope hash.
      AND e.scope_key=encode(sha256(convert_to('{"namespace":'||to_json(src.namespace)::text||',"egress_region":'||
       to_json(p.scope->>'egress_region')::text||',"dimensions":{"section":"news"}}','UTF8')),'hex')))
   ORDER BY e.gid,e.observed_at DESC,src.id
   ) item ORDER BY item.published_at DESC,item.gid DESC LIMIT 20
  ) n),
  'players',(SELECT to_jsonb(p) FROM (
   SELECT e.players,e.observed_at,e.observation_id,e.scope_key,c.ruleset,c.output_schema,c.content_hash,c.confirmed_at,
    c.scope->>'egress_region' AS egress_region
   FROM collection_bindings b
   JOIN collection_sources src ON src.id=b.source_id AND src.provider='steam' AND src.resource_type='app' AND src.external_key=s.external_key
   JOIN collection_consumer cn ON cn.namespace=src.namespace
   JOIN collection_current c ON c.source_id=src.id AND c.generation=cn.generation AND c.capability='steam.players' AND c.state='present'
   JOIN game_evidence_players e ON e.source_id=c.source_id AND e.scope_key=c.scope_key AND e.observation_id=c.observation_id
    AND e.bucket=date_bin('30 minutes',c.observed_at,'2000-01-01 UTC')
   WHERE s.active AND s.platform_code='steam' AND b.game_source_id=s.id AND b.game_id=g.id AND b.effective_until IS NULL AND b.purpose='steam'
    AND c.scope->>'egress_region'=sqlc.arg(egress_region)::text AND c.scope->>'namespace'=src.namespace
    AND c.output_schema=1 AND c.data->>'app_id'=s.external_key AND c.data->>'tier'='official_api'
    AND c.observed_at BETWEEN greatest(b.effective_from,statement_timestamp()-interval '2 hours') AND statement_timestamp()
    AND NOT EXISTS (SELECT 1 FROM collection_gaps gap WHERE gap.namespace=src.namespace AND gap.prior_generation=cn.generation)
    AND EXISTS (SELECT 1 FROM collection_plan_bindings m JOIN collection_plans p ON p.id=m.plan_id AND p.source_id=m.source_id
     WHERE m.binding_id=b.id AND m.source_id=src.id AND p.capability=c.capability AND p.output_schema=c.output_schema
      AND p.scope=c.scope-'namespace'-'dimensions' AND m.attached_at<=c.observed_at)
   UNION ALL
   SELECT (r.data->>'player_count')::bigint,r.observed_at,r.id,encode(sha256(convert_to(r.condition_key,'UTF8')),'hex'),
    'gofurry-evidence-1',1,r.content_hash,r.observed_at,lower(r.egress_region)
   FROM harvest_v2_result_current r
   WHERE s.active AND s.platform_code='steam' AND r.provider='steam' AND r.source_key=s.external_key AND r.section='players'
    AND r.data->>'app_id'=s.external_key AND r.data->>'tier'='official_api'
    AND r.observed_at BETWEEN statement_timestamp()-interval '2 hours' AND statement_timestamp()
   ORDER BY observed_at DESC,observation_id LIMIT 1
  ) p))
 ORDER BY s.active DESC,s.platform_code,s.external_key) FROM sources s),'[]')::jsonb AS sources
FROM work g;
