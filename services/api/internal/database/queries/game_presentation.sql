-- name: ReadGamePresentation :one
WITH work AS MATERIALIZED (
 SELECT p.* FROM game_channel_published p WHERE p.public_id=sqlc.arg(public_id)
 AND (catalog_public_rating(p.content_rating) OR (sqlc.arg(detail)::boolean AND p.content_rating='nsfw'))
), sources AS MATERIALIZED (
 SELECT s.* FROM game_sources s JOIN work g ON s.game_id=g.id
 ORDER BY s.active DESC,s.platform_code,s.external_key LIMIT 16
)
SELECT g.public_id,g.slug,g.content_rating,(NOT catalog_public_rating(g.content_rating))::boolean AS restricted,preferred.id AS preferred_source,game_published_text(g.id)::jsonb AS localizations,
 (SELECT published_information FROM games WHERE id=g.id)::jsonb AS information,
 coalesce((SELECT jsonb_agg(jsonb_build_object('locale',p.locale,'description',p.description) ORDER BY p.locale)
  FROM game_published_localizations p WHERE p.game_id=g.id),'[]')::jsonb AS presentation,
 coalesce((SELECT jsonb_agg(jsonb_build_object(
  'id',s.id,'platform_code',s.platform_code,'external_key',s.external_key,'source_url',nullif(s.source_url,''),'active',s.active,
  'channel_name',nullif(s.channel_name,''),'delisted',s.delisted,'free_distribution',s.free_distribution,
  'metadata',(SELECT coalesce(jsonb_agg(jsonb_build_object('locale',m.locale,'store_country',m.store_country,'egress_region',m.egress_region,
    'section',m.section,'state',CASE WHEN m.state='present' AND s.active AND b.effective_until IS NULL AND b.id IS NOT NULL
     AND m.epoch IS NULL AND EXISTS (SELECT 1 FROM harvest_v2_result_current r
       WHERE r.provider='steam' AND r.source_key=s.external_key AND r.section=m.section
        AND lower(r.egress_region)=m.egress_region AND r.content_hash=m.content_hash
        AND m.scope_key=encode(sha256(convert_to(r.condition_key,'UTF8')),'hex'))
     THEN 'observed' ELSE 'historical' END,
    'genre_codes',d.genres,'scope_key',m.scope_key,'output_schema',m.output_schema,'ruleset',m.ruleset,'observation_id',m.observation_id,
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
   WHERE m.game_source_id=s.id),
  'prices',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.locale,p.store_country),'[]') FROM (
   SELECT DISTINCT ON (r.locale,r.store_country) r.locale,r.store_country,r.egress_region,encode(sha256(convert_to(r.condition_key,'UTF8')),'hex') AS scope_key,
    'gofurry-steam-rich-3' AS ruleset,3 AS output_schema,r.id AS observation_id,r.content_hash,r.observed_at,
    r.observed_at AS confirmed_at,r.data->>'state' AS state,r.data->'amounts' AS amounts
   FROM harvest_v2_steam_prices r
   WHERE s.active AND s.platform_code='steam' AND NOT game_steam_demo(s.id) AND r.source_key=s.external_key
    AND r.locale IN ('en','zh-cn')
    AND r.observed_at BETWEEN statement_timestamp()-interval '48 hours' AND statement_timestamp()
    AND ((r.data->>'state'='free' AND steam_store_currency(r.store_country) IS NOT NULL)
     OR r.data#>>'{amounts,currency}'=steam_store_currency(r.store_country))
   ORDER BY r.locale,r.store_country,r.observed_at DESC,r.id
  ) p),
  'news',(SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY n.published_at DESC,n.gid DESC),'[]') FROM (
   SELECT item.* FROM (
   SELECT DISTINCT ON (e.gid) e.gid,e.published_at,e.observed_at,e.observation_id,e.scope_key,e.value
   FROM collection_sources src JOIN game_evidence_news e ON e.source_id=src.id
   WHERE NOT sqlc.arg(omit_news)::boolean AND s.platform_code='steam' AND src.provider='steam' AND src.external_key=s.external_key
    AND EXISTS (SELECT 1 FROM collection_bindings b WHERE b.game_source_id=s.id AND b.game_id=g.id AND b.source_id=src.id
     AND e.observed_at>=b.effective_from AND (b.effective_until IS NULL OR e.observed_at<b.effective_until))
    AND (src.namespace='harvest-v2' OR e.scope_key=game_insight_scope_hash(src.namespace,sqlc.arg(egress_region)::text,'news'))
   ORDER BY e.gid,e.observed_at DESC,src.id
   ) item ORDER BY item.published_at DESC,item.gid DESC LIMIT 20
  ) n),
  'players',(SELECT to_jsonb(p) FROM (
   SELECT (r.data->>'player_count')::bigint AS players,r.observed_at,r.id AS observation_id,
    encode(sha256(convert_to(r.condition_key,'UTF8')),'hex') AS scope_key,'gofurry-evidence-1' AS ruleset,
    1 AS output_schema,r.content_hash,r.observed_at AS confirmed_at,lower(r.egress_region) AS egress_region
   FROM harvest_v2_result_current r
   WHERE s.active AND s.platform_code='steam' AND r.provider='steam' AND r.source_key=s.external_key AND r.section='players'
    AND r.data->>'app_id'=s.external_key AND r.data->>'tier'='official_api'
    AND r.observed_at BETWEEN statement_timestamp()-interval '2 hours' AND statement_timestamp()
   ORDER BY observed_at DESC,observation_id LIMIT 1
  ) p))
 ORDER BY s.active DESC,s.platform_code,s.external_key) FROM sources s),'[]')::jsonb AS sources
FROM work g LEFT JOIN game_sources preferred ON preferred.id=g.intake_display_source AND NOT game_steam_demo(preferred.id);
