-- name: RecentGameChannelCards :many
WITH eligible AS NOT MATERIALIZED (
 SELECT g.* FROM game_channel_public g
 WHERE g.first_published_at IS NULL OR g.first_published_at<=sqlc.arg(as_of)::timestamptz
), picked AS MATERIALIZED (
 SELECT g.* FROM eligible g WHERE (NOT sqlc.arg(has_after)::boolean OR
  (g.first_published_at IS NULL AND sqlc.arg(after_bucket)::integer=0)
  OR (g.first_published_at=sqlc.arg(after_time)::timestamptz AND g.public_id>sqlc.arg(after_id)::text)
  OR g.first_published_at<sqlc.arg(after_time)::timestamptz
  OR (g.first_published_at IS NULL AND sqlc.arg(after_bucket)=1 AND g.public_id>sqlc.arg(after_id)))
 ORDER BY g.first_published_at DESC NULLS LAST,g.public_id LIMIT sqlc.arg(take_rows)::integer
)
, total AS (SELECT count(*)::bigint AS n FROM eligible)
SELECT CASE WHEN g.id IS NULL THEN 'null'::jsonb ELSE game_channel_card(g.id,g.public_id,g.slug,g.first_published_at,
 CASE sqlc.arg(language)::text WHEN 'zh-cn' THEN 'zh' ELSE 'en' END,
 f.genres,f.systems,f.release_state,f.release,
 NULL) || jsonb_build_object('free_distribution',game_free_distribution(g.id)) END::jsonb AS card,
 (g.first_published_at IS NULL)::integer AS e_bucket,
 (-coalesce((extract(epoch FROM g.first_published_at)*1000000)::bigint,0))::bigint AS e_ordering,
 ''::text AS e_name_key,coalesce(g.public_id,'')::text AS public_id,total.n::bigint AS total,''::text AS snapshot
FROM total LEFT JOIN picked g ON true LEFT JOIN LATERAL game_channel_facts(g.id,g.intake_display_source,sqlc.arg(language),sqlc.arg(country),sqlc.arg(egress))
 f(genres,systems,developers,release_state,release_day,release) ON g.id IS NOT NULL
ORDER BY g.first_published_at DESC NULLS LAST,g.public_id;

-- name: DisableGameChannelJIT :exec
SELECT set_config('jit','off',true);

-- name: GameChannelCards :many
WITH settings AS NOT MATERIALIZED (
 SELECT p.*,
  (p.price<>'' OR p.min_price>=0 OR p.max_price>=0 OR p.sort IN ('price_asc','price_desc','discount_desc')) AS price_required,
  (p.phase<>'' OR p.sort IN ('release_desc','upcoming_asc','timeline')
   OR p.released_from IS NOT NULL OR p.released_to IS NOT NULL OR p.playable_from IS NOT NULL OR p.playable_to IS NOT NULL
   OR p.planned_from IS NOT NULL OR p.planned_to IS NOT NULL) AS facts_required
 FROM (SELECT sqlc.arg(locale)::text AS locale,sqlc.arg(country)::text AS country,sqlc.arg(currency)::text AS currency,
 sqlc.arg(egress)::text AS egress,sqlc.arg(sort_key)::text AS sort,
 sqlc.arg(store_filters)::text[] AS stores,sqlc.arg(system_filters)::text[] AS systems,
 sqlc.arg(phase_filter)::text AS phase,sqlc.arg(price_filter)::text AS price,sqlc.arg(keyword)::text AS keyword,
 sqlc.arg(language_filters)::text[] AS languages,
 sqlc.arg(taxonomy_filters)::text[] AS terms,sqlc.arg(min_price)::bigint AS min_price,sqlc.arg(max_price)::bigint AS max_price,
 sqlc.narg(released_from)::date AS released_from,sqlc.narg(released_to)::date AS released_to,
 sqlc.narg(playable_from)::date AS playable_from,sqlc.narg(playable_to)::date AS playable_to,
 sqlc.narg(planned_from)::date AS planned_from,sqlc.narg(planned_to)::date AS planned_to) p
), taxonomy_groups AS (
 SELECT array_agg(t.code) AS codes FROM game_taxonomy_terms t CROSS JOIN settings p WHERE t.code=ANY(p.terms) GROUP BY t.domain
), keyword_matches AS (
 SELECT game_id,bool_or(direct) AS direct
 FROM (
  SELECT t.game_id,true AS direct FROM game_channel_locales t CROSS JOIN settings p WHERE p.keyword<>''
   AND (strpos(normalize(lower(t.name),NFKC),p.keyword)>0 OR strpos(normalize(lower(t.summary),NFKC),p.keyword)>0)
  UNION ALL
  SELECT s.game_id,true FROM game_sources s CROSS JOIN settings p WHERE p.keyword<>'' AND s.active
   AND (strpos(lower(s.source_url),p.keyword)>0 OR (s.platform_code='steam' AND s.external_key=p.keyword))
  UNION ALL
  -- Match possible developers cheaply, then verify the selected source below.
  SELECT m.game_id,false FROM game_channel_steam m CROSS JOIN settings p WHERE p.keyword<>'' AND m.section='details'
   AND EXISTS (SELECT 1 FROM unnest(m.developers) d WHERE strpos(normalize(lower(d),NFKC),p.keyword)>0)
 ) matches GROUP BY game_id
), prices AS MATERIALIZED (
 SELECT q.game_id,q.game_source_id,q.confirmed_at,q.price,
  CASE WHEN q.price->>'state'='free' THEN 0 ELSE q.final END AS final,q.discount FROM settings p
 CROSS JOIN LATERAL game_market_quotes(p.country,p.currency,p.egress,CASE p.locale WHEN 'zh' THEN 'zh-cn' ELSE 'en' END,sqlc.arg(as_of)::timestamptz)
 q(game_id,game_source_id,confirmed_at,price,final,discount)
 WHERE p.price_required
), filter_quotes AS (
 SELECT DISTINCT ON (q.game_id) q.game_id,q.price,q.final,q.discount
 FROM settings p CROSS JOIN prices q JOIN game_channel_public g ON g.id=q.game_id
 WHERE p.price_required
  AND (p.price<>'discount' OR game_quote_discounted(q.price))
  AND (p.price<>'free' OR q.price->>'state'='free')
  AND (p.min_price<0 OR q.final>=p.min_price) AND (p.max_price<0 OR q.final<=p.max_price)
  AND (p.sort NOT IN ('price_asc','price_desc') OR q.final IS NOT NULL)
 ORDER BY q.game_id,
  CASE WHEN (p.price='discount' OR p.sort='discount_desc') AND game_quote_discounted(q.price) THEN q.discount END DESC NULLS LAST,
  CASE WHEN p.price<>'discount' AND p.sort<>'discount_desc' THEN (q.price->>'state'='free') END DESC NULLS LAST,
  CASE WHEN p.sort='price_asc' THEN q.final END ASC NULLS LAST,
  CASE WHEN p.sort='price_desc' THEN q.final END DESC NULLS LAST,
  (q.game_source_id=g.intake_display_source) DESC NULLS LAST,q.confirmed_at DESC,q.game_source_id
), works AS (
 SELECT g.*,0 AS position FROM game_channel_public g WHERE sqlc.arg(view_kind)::text='directory'
 AND (sqlc.arg(rating)::text='' OR EXISTS (SELECT FROM games r WHERE r.id=g.id AND r.content_rating=sqlc.arg(rating)::text))
 UNION ALL
 SELECT g.*,coalesce(m.position,513)::integer AS position FROM game_collection_effective_members m JOIN game_channel_public g ON g.id=m.game_id
 WHERE m.collection_id=sqlc.narg(collection_id)::uuid AND sqlc.arg(view_kind)::text='members'
), eligible AS NOT MATERIALIZED (
 SELECT g.*,p.locale,p.country,p.egress,p.sort,p.phase,p.price,p.keyword,
  p.min_price,p.max_price,p.released_from,p.released_to,p.playable_from,p.playable_to,p.planned_from,p.planned_to,
  p.price_required,p.facts_required,(p.keyword='' OR matches.direct) AS direct_match
 FROM settings p CROSS JOIN works g LEFT JOIN keyword_matches matches ON matches.game_id=g.id
 WHERE (cardinality(p.stores)=0 OR EXISTS (SELECT 1 FROM game_sources s WHERE s.game_id=g.id AND s.platform_code=ANY(p.stores) AND s.active AND NOT game_steam_demo(s.id) AND NOT s.delisted))
 AND (cardinality(p.systems)=0 OR p.systems && game_runtime_platforms(g.id))
 AND (cardinality(p.languages)=0 OR (g.published_information->'supported_languages') ?| p.languages)
 AND (cardinality(sqlc.arg(tags_all)::text[])=0 OR game_taxonomy_codes(g.published_information) @> sqlc.arg(tags_all)::text[])
 AND (cardinality(sqlc.arg(tags_exclude)::text[])=0 OR NOT game_taxonomy_codes(g.published_information) && sqlc.arg(tags_exclude)::text[])
 AND NOT EXISTS (SELECT 1 FROM taxonomy_groups t WHERE NOT (game_taxonomy_codes(g.published_information) && t.codes))
 AND (p.keyword='' OR matches.game_id IS NOT NULL)
 AND (g.first_published_at IS NULL OR g.first_published_at<=sqlc.arg(as_of)::timestamptz)
), inspected AS (
 SELECT e.*,f.genres AS found_genres,f.systems,f.release_state,f.release_day,f.release,
  q.price AS quote,coalesce(CASE WHEN free.editorial AND e.price<>'discount' AND e.sort<>'discount_desc'
   AND e.min_price<=0 THEN 0 END,q.final) AS final,
  CASE WHEN game_quote_discounted(q.price) THEN q.discount END AS discount,h.score AS heat_score,
  free.editorial AND e.price<>'discount' AND e.sort<>'discount_desc' AND e.min_price<=0 OR q.price->>'state'='free' AS is_free,
  updates.latest_update
 FROM eligible e
 LEFT JOIN LATERAL (
  SELECT f.genres,f.systems,f.developers,f.release_state,f.release_day,f.release
  FROM game_channel_facts(e.id,e.intake_display_source,
   CASE e.locale WHEN 'zh' THEN 'zh-cn' ELSE 'en' END,e.country,e.egress) f(genres,systems,developers,release_state,release_day,release)
  WHERE (e.facts_required OR NOT e.direct_match)
  AND (e.sort='timeline' OR e.phase='' OR f.release_state=e.phase)
  AND (e.released_from IS NULL OR (f.release_state='released' AND f.release_day>=e.released_from))
  AND (e.released_to IS NULL OR (f.release_state='released' AND f.release_day<=e.released_to))
  AND (e.playable_from IS NULL OR (f.release->>'first_observed_available_on')::date>=e.playable_from)
  AND (e.playable_to IS NULL OR (f.release->>'first_observed_available_on')::date<=e.playable_to)
  AND ((e.planned_from IS NULL AND e.planned_to IS NULL) OR (f.release_state='upcoming'
   AND coalesce(f.release_day,(f.release->>'window_start')::date) IS NOT NULL
   AND (e.planned_from IS NULL OR coalesce(f.release_day,(f.release->>'window_end')::date)>=e.planned_from)
   AND (e.planned_to IS NULL OR coalesce(f.release_day,(f.release->>'window_start')::date)<=e.planned_to)))
  OFFSET 0
 ) f ON true
 LEFT JOIN game_current_heat h ON h.game_id=e.id AND e.sort='heat_7d'
 CROSS JOIN LATERAL (SELECT CASE WHEN e.price_required THEN game_free_distribution(e.id) END AS editorial) free
 LEFT JOIN LATERAL (
  -- Steam EProtoClanEventType small update (12) and major update (14).
  SELECT max(v.published_at) AS latest_update FROM game_sources s
  JOIN game_steam_events v ON v.game_source_id=s.id
  JOIN game_steam_event_versions body ON body.event_id=v.id AND body.body_hash=v.body_hash
  WHERE e.sort='updated_desc' AND s.game_id=e.id AND s.platform_code='steam' AND s.active AND NOT game_steam_demo(s.id)
   AND v.namespace='harvest-v2' AND v.eligible AND NOT v.hidden AND v.metadata->>'event_type' IN ('12','14')
   AND v.published_at<=sqlc.arg(as_of)::timestamptz
 ) updates ON true
 LEFT JOIN filter_quotes q ON q.game_id=e.id
 WHERE (NOT e.facts_required OR f.release_state IS NOT NULL)
 AND ((e.min_price<0 AND e.max_price<0) OR q.final IS NOT NULL OR (free.editorial AND e.price<>'discount' AND e.min_price<=0))
 AND (e.direct_match OR EXISTS (SELECT 1 FROM unnest(f.developers) d WHERE strpos(normalize(lower(d),NFKC),e.keyword)>0))
 AND (e.price='' OR (e.price='free' AND (q.price->>'state'='free' OR (free.editorial AND e.min_price<=0))) OR
  (e.price='discount' AND q.price IS NOT NULL))
), dated AS (
 SELECT i.*,CASE WHEN i.sort IN ('timeline','release_desc','upcoming_asc') AND i.release_state IN ('released','upcoming') THEN CASE i.release->>'precision'
  WHEN 'day' THEN i.release_day IS NOT NULL
  WHEN 'month' THEN true WHEN 'quarter' THEN true WHEN 'year' THEN true
  ELSE false END END AND coalesce(i.release_day,(i.release->>'window_start')::date)
  <=coalesce(i.release_day,(i.release->>'window_end')::date) AS has_window
 FROM inspected i
), chronology AS (
 SELECT i.*,
  CASE WHEN i.has_window THEN coalesce(i.release_day,(i.release->>'window_start')::date) END AS window_start,
  CASE WHEN i.has_window THEN coalesce(i.release_day,(i.release->>'window_end')::date) END AS window_end,
  CASE WHEN i.sort='timeline' THEN CASE i.release_state
   WHEN 'released' THEN CASE WHEN i.has_window THEN 'released' ELSE 'released_unknown' END
   WHEN 'upcoming' THEN CASE
    WHEN i.has_window AND coalesce(i.release_day,(i.release->>'window_end')::date)
     <(sqlc.arg(as_of)::timestamptz AT TIME ZONE 'UTC')::date THEN 'upcoming_overdue'
    WHEN i.has_window THEN 'upcoming' ELSE 'upcoming_tba' END
   ELSE 'unknown' END END AS timeline_phase,
  CASE WHEN i.has_window THEN CASE
   WHEN i.release_state='upcoming' THEN 'planned_release'
   WHEN i.release->>'early_access'='true' THEN 'early_access'
   ELSE 'release' END END AS timeline_source
 FROM dated i
), ranked AS MATERIALIZED (
 SELECT i.*,
  CASE i.sort WHEN 'added_desc' THEN (i.first_published_at IS NULL)::int
   WHEN 'release_desc' THEN (i.release_state<>'released' OR i.window_start IS NULL)::int
   WHEN 'upcoming_asc' THEN (i.release_state<>'upcoming' OR i.window_end IS NULL)::int
   WHEN 'heat_7d' THEN (i.heat_score IS NULL)::int
   WHEN 'updated_desc' THEN (i.latest_update IS NULL)::int
   WHEN 'discount_desc' THEN (i.discount IS NULL)::int
   WHEN 'price_asc' THEN (i.final IS NULL)::int
   WHEN 'price_desc' THEN (i.final IS NULL)::int
   WHEN 'timeline' THEN array_position(ARRAY['released','released_unknown','upcoming_overdue','upcoming','upcoming_tba','unknown'],i.timeline_phase)-1
   ELSE 0 END AS bucket,
  CASE i.sort WHEN 'added_desc' THEN -coalesce((extract(epoch FROM i.first_published_at)*1000000)::bigint,0)
   WHEN 'release_desc' THEN CASE WHEN i.release_state='released' THEN coalesce(game_release_order(i.release_day,i.release,true),0) ELSE 0 END
   WHEN 'upcoming_asc' THEN CASE WHEN i.release_state='upcoming' THEN coalesce(game_release_order(i.release_day,i.release,false),0) ELSE 0 END
   WHEN 'timeline' THEN CASE WHEN i.has_window THEN game_release_order(i.release_day,i.release,false) ELSE 0 END
   WHEN 'heat_7d' THEN coalesce(-i.heat_score,-(extract(epoch FROM i.first_published_at)*1000000)::bigint,0)
   WHEN 'updated_desc' THEN -coalesce((extract(epoch FROM i.latest_update)*1000000)::bigint,0)
   WHEN 'discount_desc' THEN -coalesce(i.discount,0)
   WHEN 'price_asc' THEN coalesce(i.final,0)
   WHEN 'price_desc' THEN -coalesce(i.final,0)
   WHEN 'editorial' THEN i.position ELSE 0 END::bigint AS ordering,
  CASE i.sort WHEN 'name_asc' THEN coalesce((SELECT normalize(lower(t.name),NFKC) FROM game_channel_locales t WHERE t.game_id=i.id
    ORDER BY (t.locale=i.locale) DESC,t.locale LIMIT 1),'')
   ELSE '' END COLLATE "C" AS name_key
 FROM chronology i
), picked AS MATERIALIZED (
 SELECT r.id,r.public_id,r.slug,r.first_published_at,r.intake_display_source,r.locale,r.country,r.egress,r.price_required,
  r.found_genres,r.systems,r.release_state,r.release,r.quote,r.heat_score,r.is_free,r.latest_update,r.bucket,r.ordering,r.name_key,
  r.timeline_phase,r.timeline_source,r.window_start,r.window_end FROM ranked r
 -- Select a timeline group only after resolving its date window. Totals and snapshots still cover all members.
 WHERE (r.sort<>'timeline' OR r.phase='' OR r.timeline_phase=r.phase)
 AND (NOT sqlc.arg(has_after)::boolean OR (r.bucket,r.ordering,r.name_key,r.public_id)>
  (sqlc.arg(after_bucket)::integer,sqlc.arg(after_ordering)::bigint,sqlc.arg(after_name)::text COLLATE "C",sqlc.arg(after_id)::text))
 ORDER BY r.bucket,r.ordering,r.name_key,r.public_id LIMIT sqlc.arg(take_rows)::integer
), total AS (
 SELECT count(*)::bigint AS n,coalesce(md5(jsonb_agg(jsonb_build_array(public_id,bucket,ordering,name_key,
  timeline_source,release->>'precision',release->>'app_id') ORDER BY public_id)
  FILTER (WHERE timeline_phase IS NOT NULL)::text),'')::text AS snapshot
 FROM ranked
)
SELECT CASE WHEN e.id IS NULL THEN 'null'::jsonb ELSE
 (game_channel_card(e.id,e.public_id,e.slug,e.first_published_at,e.locale,
  coalesce(e.found_genres,f.genres),coalesce(e.systems,f.systems),coalesce(e.release_state,f.release_state),coalesce(e.release,f.release),
  e.quote)
 || jsonb_build_object('heat_score',round(e.heat_score::numeric/64000000)::bigint,'free_distribution',
  coalesce(CASE WHEN e.price_required THEN e.is_free ELSE game_free_distribution(e.id) END,false),
  'last_update',e.latest_update)
 || CASE WHEN e.timeline_phase IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('timeline',
  jsonb_build_object('phase',e.timeline_phase) || CASE WHEN e.timeline_source IS NULL THEN '{}'::jsonb
  ELSE jsonb_build_object('chronology',jsonb_build_object('source',e.timeline_source,'precision',e.release->>'precision',
   'window_start',e.window_start,'window_end',e.window_end)) END) END) END::jsonb AS card,
 coalesce(e.bucket,0)::integer AS e_bucket,coalesce(e.ordering,0)::bigint AS e_ordering,
 coalesce(e.name_key,'')::text AS e_name_key,coalesce(e.public_id,'')::text AS public_id,total.n::bigint AS total,total.snapshot
FROM total LEFT JOIN picked e ON true
LEFT JOIN LATERAL (
 SELECT f.genres,f.systems,f.release_state,f.release
 FROM game_channel_facts(e.id,e.intake_display_source,
  CASE e.locale WHEN 'zh' THEN 'zh-cn' ELSE 'en' END,e.country,e.egress) f(genres,systems,developers,release_state,release_day,release)
 WHERE e.id IS NOT NULL AND e.release_state IS NULL
 OFFSET 0
) f ON true
ORDER BY e.bucket,e.ordering,e.name_key COLLATE "C",e.public_id;

-- name: GameChannelHome :many
WITH settings AS (
 SELECT sqlc.arg(locale)::text AS locale,sqlc.arg(country)::text AS country,sqlc.arg(currency)::text AS currency,
  sqlc.arg(egress)::text AS egress,sqlc.arg(homepage)::boolean AS homepage
), facts AS MATERIALIZED (
 SELECT g.id,g.public_id,g.first_published_at,f.genres,f.systems,f.release_state,f.release_day,f.release
 FROM game_channel_public g CROSS JOIN settings p
 CROSS JOIN LATERAL game_channel_facts(g.id,g.intake_display_source,CASE p.locale WHEN 'zh' THEN 'zh-cn' ELSE 'en' END,p.country,p.egress) f(genres,systems,developers,release_state,release_day,release)
), markets AS MATERIALIZED (
 SELECT q.game_id,q.game_source_id,q.price,q.discount,q.confirmed_at FROM settings p
 CROSS JOIN LATERAL game_market_quotes(sqlc.arg(store)::text,p.currency,p.egress,CASE p.locale WHEN 'zh' THEN 'zh-cn' ELSE 'en' END,statement_timestamp())
 q(game_id,game_source_id,confirmed_at,price,final,discount) JOIN game_channel_public g ON g.id=q.game_id
), discounts AS MATERIALIZED (
 SELECT DISTINCT ON (q.game_id) q.game_id,q.price,q.discount FROM markets q WHERE game_quote_discounted(q.price)
 ORDER BY q.game_id,q.discount DESC,q.confirmed_at DESC,q.game_source_id
), steam_free AS (
 SELECT DISTINCT ON (s.id) s.game_id,d.value
 FROM steam_display_facts d JOIN collection_bindings b ON b.id=d.binding_id
 JOIN game_sources s ON b.game_source_id=s.id AND b.game_id=s.game_id
 JOIN collection_sources c ON c.id=b.source_id AND c.provider='steam' AND c.resource_type='app' AND c.external_key=s.external_key
 WHERE s.active AND NOT s.delisted AND s.platform_code='steam'
  AND b.effective_until IS NULL AND b.purpose='steam' AND b.effective_from<=transaction_timestamp()
  AND d.market='us' AND d.locale='en' AND d.kind='free' AND NOT game_steam_demo(s.id)
 ORDER BY s.id,d.day DESC,d.observed_at DESC,d.observation_id DESC,d.binding_id DESC
), free_sources AS MATERIALIZED (
 SELECT s.game_id FROM game_sources s WHERE s.active AND NOT s.delisted AND s.free_distribution
 UNION
 SELECT game_id FROM steam_free WHERE value='true'::jsonb
), featured AS MATERIALIZED (
 SELECT g.id,w.position FROM unnest(sqlc.arg(featured_ids)::text[]) WITH ORDINALITY w(public_id,position)
 JOIN game_channel_public g ON g.public_id=w.public_id
 ORDER BY w.position LIMIT 16
), released AS MATERIALIZED (
 SELECT id,release_day,public_id FROM facts WHERE release_state='released'
 AND release_day<=(statement_timestamp() AT TIME ZONE 'UTC')::date
 AND (CASE WHEN sqlc.arg(homepage)::boolean THEN release_day>=(statement_timestamp() AT TIME ZONE 'UTC')::date-90 ELSE release->>'precision'='day' AND first_published_at<=statement_timestamp() END)
 AND id NOT IN (SELECT id FROM featured)
 ORDER BY release_day DESC,public_id LIMIT CASE WHEN sqlc.arg(homepage)::boolean THEN 4 ELSE 8 END
), offers AS MATERIALIZED (
 SELECT game_id,discount FROM discounts
 WHERE NOT sqlc.arg(homepage)::boolean OR (
  game_id NOT IN (SELECT id FROM featured UNION ALL SELECT id FROM released)
  AND game_id NOT IN (SELECT game_id FROM free_sources UNION ALL SELECT game_id FROM markets WHERE price->>'state'='free'))
 ORDER BY discount DESC,game_id LIMIT 8
), lanes(kind,slot,ranking,id) AS (
 SELECT 'featured'::text,''::text,position,id FROM featured
 UNION ALL
 SELECT 'recent','',row_number() OVER (ORDER BY x.first_published_at DESC,x.public_id),x.id FROM (
  SELECT id,first_published_at,public_id FROM game_channel_public WHERE NOT sqlc.arg(homepage)::boolean AND first_published_at IS NOT NULL
  ORDER BY first_published_at DESC,public_id LIMIT 8) x
 UNION ALL
 SELECT 'upcoming','',row_number() OVER (ORDER BY x.planned_day NULLS LAST,x.public_id),x.id FROM (
  SELECT id,game_release_order(release_day,release,false) AS planned_day,public_id
  FROM facts WHERE release_state='upcoming' AND coalesce(release_day,(release->>'window_end')::date,'infinity'::date)
   >=(statement_timestamp() AT TIME ZONE 'UTC')::date
  ORDER BY planned_day NULLS LAST,public_id LIMIT 6) x
 UNION ALL
 SELECT 'released','',row_number() OVER (ORDER BY release_day DESC,public_id),id FROM released
 UNION ALL
 SELECT 'offers','',row_number() OVER (ORDER BY discount DESC,game_id),game_id FROM offers
 UNION ALL
 SELECT 'free','',row_number() OVER (ORDER BY x.first_published_at DESC,x.public_id),x.id FROM (
  SELECT g.id,g.first_published_at,g.public_id FROM game_channel_public g
  WHERE (NOT sqlc.arg(homepage)::boolean OR g.id NOT IN (
   SELECT id FROM featured UNION ALL SELECT id FROM released UNION ALL SELECT game_id FROM offers)) AND
  (g.id IN (SELECT game_id FROM free_sources) OR EXISTS (SELECT 1 FROM markets q WHERE q.game_id=g.id AND q.price->>'state'='free'))
  ORDER BY first_published_at DESC NULLS LAST,public_id LIMIT CASE WHEN sqlc.arg(homepage)::boolean THEN 4 ELSE 8 END) x
 UNION ALL
 SELECT 'trending','',row_number() OVER (ORDER BY h.score DESC,g.public_id),g.id
 FROM (SELECT h.game_id,h.score FROM game_current_heat h JOIN game_channel_public g ON g.id=h.game_id
  WHERE NOT sqlc.arg(homepage)::boolean OR round(h.score::numeric/64000000)>0
  ORDER BY h.score DESC,g.public_id LIMIT 6) h JOIN game_channel_public g ON g.id=h.game_id
)
SELECT l.kind,l.slot::text AS slot,l.ranking,(game_channel_card(g.id,g.public_id,g.slug,g.first_published_at,
 p.locale,f.genres,f.systems,f.release_state,f.release,
 CASE l.kind WHEN 'offers' THEN d.price WHEN 'free' THEN free.price END)
 || jsonb_build_object('heat_score',round(h.score::numeric/64000000)::bigint,
  'free_distribution',g.id IN (SELECT game_id FROM free_sources) OR l.kind='free')
 || CASE WHEN p.homepage THEN '{}'::jsonb ELSE jsonb_build_object(
  'portrait',game_public_image(g.id,p.locale,'portrait'),'background',game_public_image(g.id,p.locale,'background')) END)::jsonb AS payload
FROM lanes l JOIN game_channel_public g ON g.id=l.id CROSS JOIN settings p
JOIN facts f ON f.id=g.id
LEFT JOIN discounts d ON d.game_id=g.id AND l.kind='offers'
LEFT JOIN game_current_heat h ON h.game_id=g.id
LEFT JOIN LATERAL (
 SELECT price FROM markets f WHERE f.game_id=g.id AND f.price->>'state'='free' ORDER BY f.confirmed_at DESC,f.game_source_id LIMIT 1
) free ON l.kind='free'
ORDER BY 1,3,2,4;

-- name: GameChannelNews :many
WITH events AS (
 SELECT DISTINCT ON (g.public_id,s.external_key,e.announcement_gid)
  g.id AS game_id,g.public_id,g.slug,s.external_key,e.announcement_gid AS gid,e.published_at,e.observation_id,e.id AS article_id,
  e.headline AS title,e.metadata->>'url' AS url,
  coalesce(e.metadata->>'author','') AS author,coalesce(e.metadata->>'cover_url','') AS cover_url,
  e.hidden OR NOT e.eligible AS suppressed
 FROM game_channel_public g JOIN game_sources s ON s.game_id=g.id AND s.platform_code='steam' AND s.active
 JOIN game_steam_events e ON e.game_source_id=s.id
 JOIN game_steam_event_versions v ON v.event_id=e.id AND v.body_hash=e.body_hash
 WHERE e.namespace='harvest-v2' AND e.language IN (0,6)
  AND e.published_at BETWEEN statement_timestamp()-interval '90 days' AND statement_timestamp()
 ORDER BY g.public_id,s.external_key,e.announcement_gid,
  (e.language=CASE sqlc.arg(locale)::text WHEN 'zh' THEN 6 ELSE 0 END) DESC,e.observed_at DESC,e.id
), recent AS (
 SELECT * FROM events WHERE NOT suppressed AND url<>''
), diversified AS (
 SELECT *,row_number() OVER (PARTITION BY game_id ORDER BY published_at DESC,gid DESC) AS per_game FROM recent
), picked AS (
 SELECT * FROM diversified ORDER BY per_game,published_at DESC,gid DESC,public_id LIMIT 6
)
SELECT public_id,slug,external_key,gid,published_at,observation_id,article_id,title,url::text,author::text,cover_url::text,
 game_published_text(game_id) AS localizations,game_public_cover(game_id,sqlc.arg(locale)::text) AS game_cover
FROM picked ORDER BY per_game,published_at DESC,gid DESC,public_id;

-- name: ListGameCollections :many
WITH collections AS MATERIALIZED (
 SELECT id,public_id,slug,localizations,first_published_at FROM game_collections
 WHERE status='published' AND (first_published_at IS NULL OR first_published_at<=sqlc.arg(as_of)::timestamptz)
), visible AS MATERIALIZED (
 -- Use the same publication authority as detail members and game profiles.
 SELECT m.collection_id,m.game_id,m.position,g.public_id
 FROM collections c JOIN game_collection_effective_members m ON m.collection_id=c.id
 JOIN game_channel_public g ON g.id=m.game_id
 WHERE g.first_published_at IS NULL OR g.first_published_at<=sqlc.arg(as_of)::timestamptz
), counts AS (
 SELECT collection_id,count(*) AS member_count FROM visible GROUP BY collection_id
), matched AS MATERIALIZED (
 SELECT c.*,coalesce(n.member_count,0)::bigint AS member_count,
 CASE WHEN sqlc.arg(sort_key)::text IN ('name_asc','name_desc') THEN coalesce((
  SELECT normalize(lower(t.copy->>'name'),NFKC) FROM jsonb_array_elements(c.localizations) WITH ORDINALITY t(copy,position)
  ORDER BY (t.copy->>'locale'=sqlc.arg(locale)::text) DESC,t.position LIMIT 1
 ),'') ELSE '' END COLLATE "C" AS name_key
 FROM collections c LEFT JOIN counts n ON n.collection_id=c.id
 WHERE sqlc.arg(keyword)::text='' OR EXISTS (SELECT 1 FROM jsonb_array_elements(c.localizations) t
  WHERE strpos(normalize(lower(t->>'name'),NFKC),sqlc.arg(keyword))>0 OR strpos(normalize(lower(t->>'summary'),NFKC),sqlc.arg(keyword))>0)
 OR EXISTS (SELECT 1 FROM visible m JOIN game_channel_locales t ON t.game_id=m.game_id
  WHERE m.collection_id=c.id AND strpos(normalize(lower(t.name),NFKC),sqlc.arg(keyword))>0)
), ranked AS (
 SELECT m.*,(sqlc.arg(sort_key)::text='published_desc' AND m.first_published_at IS NULL)::integer AS bucket,
 CASE sqlc.arg(sort_key)::text WHEN 'published_desc' THEN -coalesce((extract(epoch FROM m.first_published_at)*1000000)::bigint,0)
  WHEN 'members_desc' THEN -m.member_count WHEN 'members_asc' THEN m.member_count ELSE 0 END::bigint AS ordering
 FROM matched m
), picked AS MATERIALIZED (
 SELECT r.*,extract(epoch FROM date_trunc('week',sqlc.arg(as_of)::timestamptz,'UTC'))::bigint AS week_seed
 FROM ranked r
 WHERE NOT sqlc.arg(has_after)::boolean OR (r.bucket,r.ordering)>(sqlc.arg(after_bucket)::integer,sqlc.arg(after_ordering)::bigint)
 OR ((r.bucket,r.ordering)=(sqlc.arg(after_bucket),sqlc.arg(after_ordering)) AND (
  (sqlc.arg(sort_key)::text='name_desc' AND r.name_key<sqlc.arg(after_name)::text COLLATE "C")
  OR (sqlc.arg(sort_key)::text<>'name_desc' AND r.name_key>sqlc.arg(after_name)::text COLLATE "C")
  OR (r.name_key=sqlc.arg(after_name)::text COLLATE "C" AND r.public_id>sqlc.arg(after_id)::text)))
 ORDER BY r.bucket,r.ordering,CASE WHEN sqlc.arg(sort_key)::text='name_desc' THEN r.name_key END DESC,r.name_key,r.public_id
 LIMIT sqlc.arg(take_rows)::integer
), artwork_slots AS (
 -- Narrow the projection to games with an assigned published asset in
 -- either preview slot. The public image functions still decide eligibility.
 SELECT i.game_id,bool_or(i.slot='cover') AS has_cover,bool_or(i.slot='portrait') AS has_portrait
 FROM game_asset_presentation_items i
 JOIN (SELECT DISTINCT m.game_id FROM picked p JOIN visible m ON m.collection_id=p.id) g ON g.game_id=i.game_id
 WHERE i.surface='published' AND i.slot IN ('cover','portrait')
 GROUP BY i.game_id
), artwork AS MATERIALIZED (
 SELECT game_id,
  CASE WHEN has_cover THEN game_public_cover(game_id,sqlc.arg(locale)::text) END AS cover,
  CASE WHEN has_portrait THEN game_public_image(game_id,sqlc.arg(locale)::text,'portrait') END AS portrait
 FROM artwork_slots
), previews AS (
 SELECT m.collection_id,m.public_id,a.cover,a.portrait,
 -- Pinned positions come first. Shuffle automatic picks per collection and UTC week.
 row_number() OVER (PARTITION BY m.collection_id ORDER BY m.position NULLS LAST,
  (a.portrait IS NOT NULL) DESC,
  CASE WHEN m.position IS NULL THEN hashtextextended(p.public_id || ':' || m.public_id,p.week_seed) END,
  m.public_id) AS priority
 FROM picked p JOIN visible m ON m.collection_id=p.id JOIN artwork a ON a.game_id=m.game_id
 WHERE a.cover IS NOT NULL OR a.portrait IS NOT NULL
), distinct_previews AS (
 SELECT DISTINCT ON (collection_id,coalesce(portrait->>'full_url',cover->>'full_url')) *
 FROM previews WHERE coalesce(portrait->>'full_url',cover->>'full_url') IS NOT NULL
 ORDER BY collection_id,coalesce(portrait->>'full_url',cover->>'full_url'),priority
), numbered_previews AS (
 SELECT *,row_number() OVER (PARTITION BY collection_id ORDER BY priority) AS tile FROM distinct_previews
), collection_art AS (
 SELECT collection_id,jsonb_agg(jsonb_build_object('public_id',public_id,'cover',cover,'portrait',portrait) ORDER BY tile) AS items
 FROM numbered_previews WHERE tile<=3 GROUP BY collection_id
), total AS (SELECT count(*)::bigint AS n FROM matched)
SELECT coalesce(p.public_id,'')::text AS public_id,coalesce(p.slug,'')::text AS slug,
 p.localizations,p.first_published_at,coalesce(p.member_count,0)::bigint AS member_count,
 coalesce(a.items,'[]'::jsonb)::jsonb AS preview_games,total.n::bigint AS total,
 coalesce(p.bucket,0)::integer AS cursor_bucket,coalesce(p.ordering,0)::bigint AS cursor_ordering,coalesce(p.name_key,'')::text AS cursor_name
FROM total LEFT JOIN picked p ON true LEFT JOIN collection_art a ON a.collection_id=p.id
ORDER BY p.bucket,p.ordering,CASE WHEN sqlc.arg(sort_key)::text='name_desc' THEN p.name_key END DESC,p.name_key,p.public_id;

-- name: FeaturedGameCollections :many
SELECT c.public_id,c.slug,c.localizations,c.first_published_at,
 EXISTS (SELECT 1 FROM game_collection_effective_members m JOIN game_channel_public g ON g.id=m.game_id
  WHERE m.collection_id=c.id)::boolean AS has_members
FROM game_channel_features f
JOIN game_collections c ON c.id=f.entity_id AND c.status='published'
ORDER BY f.slot;

-- name: PublicGameCollection :one
SELECT * FROM game_collections WHERE public_id=$1 AND status='published';

-- name: ReadGameCollection :one
SELECT * FROM game_collections WHERE public_id=$1;

-- name: CreateGameCollection :one
INSERT INTO game_collections (id,public_id,slug,localizations) VALUES ($1,$2,$3,$4)
ON CONFLICT (public_id) DO NOTHING RETURNING *;

-- name: LockGameCollection :one
SELECT * FROM game_collections WHERE public_id=$1 FOR UPDATE;

-- name: EditGameCollection :one
UPDATE game_collections SET localizations=$2,revision=revision+1,updated_at=statement_timestamp() WHERE id=$1 RETURNING *;

-- name: UpdateGameCollectionStatus :one
UPDATE game_collections SET status=sqlc.arg(new_status),
 first_published_at=CASE WHEN sqlc.arg(new_status)::text='published' THEN coalesce(first_published_at,transaction_timestamp()) ELSE first_published_at END,
 revision=revision+1,updated_at=statement_timestamp() WHERE id=sqlc.arg(id) RETURNING *;

-- name: ClearGameCollectionMembers :exec
DELETE FROM game_collection_members WHERE collection_id=$1;

-- name: SaveGameCollectionMembers :execrows
INSERT INTO game_collection_members (collection_id,game_id,position)
SELECT sqlc.arg(collection_id)::uuid,g.id,m.position::integer
FROM unnest(sqlc.arg(public_ids)::text[]) WITH ORDINALITY m(public_id,position) JOIN games g ON g.public_id=m.public_id;

-- name: TouchGameCollection :one
UPDATE game_collections SET revision=revision+1,updated_at=statement_timestamp() WHERE id=$1 RETURNING *;

-- name: PrivateGameCollectionMembers :many
SELECT g.public_id FROM game_collection_members m JOIN games g ON g.id=m.game_id WHERE m.collection_id=$1 ORDER BY m.position;

-- name: EffectivePublishedGameCollectionMembers :one
SELECT count(*) FROM game_collection_effective_members m JOIN game_channel_published g ON g.id=m.game_id WHERE m.collection_id=$1;

-- name: ReadGameChannelFeatures :many
SELECT f.slot,f.revision,coalesce(c.public_id,'')::text AS public_id FROM game_channel_features f
LEFT JOIN game_collections c ON c.id=f.entity_id
ORDER BY f.slot;

-- name: SetGameChannelFeature :one
UPDATE game_channel_features SET entity_id=sqlc.narg(entity_id)::uuid,revision=revision+1
WHERE slot=sqlc.arg(slot) AND revision=sqlc.arg(expected_revision) RETURNING revision;

-- name: GameProfileSummaryFacts :one
SELECT f.release_state::text AS release_state,f.release::jsonb AS release,game_free_distribution(g.id)::boolean AS free_distribution,
 g.first_published_at,f.systems::text[] AS systems,
 game_taxonomy_labels(g.published_information,sqlc.arg(locale)::text)::jsonb AS taxonomy,
 stats.*
FROM game_channel_published g
CROSS JOIN LATERAL game_channel_facts(g.id,g.intake_display_source,sqlc.arg(language),sqlc.arg(country),sqlc.arg(egress))
 f(genres,systems,developers,release_state,release_day,release)
CROSS JOIN LATERAL (
 SELECT coalesce(sum(d.detail_views) FILTER (WHERE d.utc_day>=today.day-6),0)::bigint AS detail_views,
 coalesce(sum(d.outbound_clicks) FILTER (WHERE d.utc_day>=today.day-6),0)::bigint AS outbound_clicks,
 coalesce(sum(d.detail_views),0)::bigint AS total_detail_views,
 coalesce(sum(d.outbound_clicks),0)::bigint AS total_outbound_clicks,
 (count(d.utc_day)>0)::boolean AS has_history,
 (h.score IS NOT NULL)::boolean AS has_heat,
 coalesce(round(h.score::numeric/64000000),0)::bigint AS heat_score,
 (today.day-6)::text AS window_start,today.day::text AS window_end
 FROM (SELECT (transaction_timestamp() AT TIME ZONE 'UTC')::date AS day) today
 LEFT JOIN game_interaction_days d ON d.game_id=g.id AND d.utc_day<=today.day
 LEFT JOIN game_current_heat h ON h.game_id=g.id
 GROUP BY today.day,h.score
) stats
WHERE g.content_rating IN ('sfw','nsfw') AND g.public_id=sqlc.arg(public_id);

-- name: ReferenceGamePrices :many
-- Rank markets before sources. Comparisons always use their own single-market queries.
WITH markets AS (
 SELECT m.country,m.priority,steam_store_currency(m.country) AS currency
 FROM unnest(sqlc.arg(countries)::text[]) WITH ORDINALITY m(country,priority)
)
SELECT DISTINCT ON (g.public_id) g.public_id,q.price::jsonb AS price
FROM markets m
CROSS JOIN LATERAL game_market_quotes(m.country,m.currency,sqlc.arg(egress)::text,sqlc.arg(language)::text,sqlc.arg(as_of)::timestamptz)
 q(game_id,game_source_id,confirmed_at,price,final,discount)
JOIN game_channel_public g ON g.id=q.game_id
WHERE g.public_id=ANY(sqlc.arg(public_ids)::text[])
ORDER BY g.public_id,m.priority,(q.price->>'state'='free') DESC,
 (q.game_source_id=g.intake_display_source) DESC NULLS LAST,q.confirmed_at DESC,q.game_source_id;
