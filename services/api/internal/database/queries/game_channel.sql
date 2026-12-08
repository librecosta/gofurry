-- name: RecentGameChannelCards :many
WITH eligible AS NOT MATERIALIZED (
 SELECT g.* FROM game_channel_public g WHERE
 (sqlc.arg(store_filter)::text='' OR EXISTS (
  SELECT 1 FROM game_sources s WHERE s.game_id=g.id AND s.platform_code=sqlc.arg(store_filter) AND s.active))
 AND (sqlc.arg(tag_filter)::text='' OR game_taxonomy_codes(g.published_information) @> ARRAY[sqlc.arg(tag_filter)::text])
 AND (g.first_published_at IS NULL OR g.first_published_at<=sqlc.arg(as_of)::timestamptz)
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
 (SELECT q.price FROM game_market_quotes(sqlc.arg(country),sqlc.arg(currency)::text,sqlc.arg(egress),sqlc.arg(language)::text,sqlc.arg(as_of)::timestamptz) q(game_id,game_source_id,confirmed_at,price,final,discount)
  WHERE q.game_id=g.id ORDER BY (q.game_source_id=g.intake_display_source) DESC NULLS LAST,
   q.confirmed_at DESC,q.game_source_id LIMIT 1)) || jsonb_build_object('free_distribution',game_free_distribution(g.id)) END::jsonb AS card,
 (g.first_published_at IS NULL)::integer AS e_bucket,
 (-coalesce((extract(epoch FROM g.first_published_at)*1000000)::bigint,0))::bigint AS e_ordering,
 ''::text AS e_name_key,coalesce(g.public_id,'')::text AS public_id,total.n::bigint AS total
FROM total LEFT JOIN picked g ON true LEFT JOIN LATERAL game_channel_facts(g.id,g.intake_display_source,sqlc.arg(language),sqlc.arg(country),sqlc.arg(egress))
 f(genres,systems,developers,release_state,release_day,release) ON g.id IS NOT NULL
ORDER BY g.first_published_at DESC NULLS LAST,g.public_id;

-- name: DisableGameChannelJIT :exec
SELECT set_config('jit','off',true);

-- name: GameChannelCards :many
WITH settings AS NOT MATERIALIZED (
 SELECT sqlc.arg(locale)::text AS locale,sqlc.arg(country)::text AS country,sqlc.arg(currency)::text AS currency,
 sqlc.arg(egress)::text AS egress,sqlc.arg(sort_key)::text AS sort,
 sqlc.arg(genre_filters)::text[] AS genres,sqlc.arg(store_filter)::text AS store,sqlc.arg(system_filter)::text AS os,
 sqlc.arg(phase_filter)::text AS phase,sqlc.arg(price_filter)::text AS price,sqlc.arg(keyword)::text AS keyword,
 sqlc.arg(tag_filter)::text AS tag,sqlc.arg(language_filters)::text[] AS languages,
 sqlc.arg(taxonomy_filters)::text[] AS terms,sqlc.arg(min_price)::bigint AS min_price,sqlc.arg(max_price)::bigint AS max_price,
 sqlc.narg(released_from)::date AS released_from,sqlc.narg(released_to)::date AS released_to
), taxonomy_groups AS (
 SELECT array_agg(t.code) AS codes FROM game_taxonomy_terms t CROSS JOIN settings p WHERE t.code=ANY(p.terms) GROUP BY t.domain
), prices AS MATERIALIZED (
 SELECT q.game_id,q.game_source_id,q.confirmed_at,q.price,q.final,q.discount FROM settings p
 CROSS JOIN LATERAL game_market_quotes(p.country,p.currency,p.egress,CASE p.locale WHEN 'zh' THEN 'zh-cn' ELSE 'en' END,sqlc.arg(as_of)::timestamptz)
 q(game_id,game_source_id,confirmed_at,price,final,discount)
), works AS (
 SELECT g.*,0 AS position FROM game_channel_public g WHERE sqlc.arg(view_kind)::text='directory'
 UNION ALL
 SELECT g.*,coalesce(m.position,513)::integer AS position FROM game_collection_effective_members m JOIN game_channel_public g ON g.id=m.game_id
 WHERE m.collection_id=sqlc.narg(collection_id)::uuid AND sqlc.arg(view_kind)::text='members'
), eligible AS NOT MATERIALIZED (
 SELECT g.*,p.locale,p.country,p.currency,p.egress,p.sort,p.genres,p.os,p.phase,p.price,p.keyword,p.min_price,p.max_price,p.released_from,p.released_to
 FROM settings p CROSS JOIN works g
 WHERE (p.store='' OR EXISTS (SELECT 1 FROM game_sources s WHERE s.game_id=g.id AND s.platform_code=p.store AND s.active))
 AND (p.tag='' OR game_taxonomy_codes(g.published_information) @> ARRAY[p.tag])
 AND (cardinality(p.languages)=0 OR (g.published_information->'supported_languages') ?| p.languages)
 AND NOT EXISTS (SELECT 1 FROM taxonomy_groups t WHERE NOT (game_taxonomy_codes(g.published_information) && t.codes))
 AND (cardinality(p.genres)=0 OR game_taxonomy_genres(g.published_information) && p.genres)
 AND (g.first_published_at IS NULL OR g.first_published_at<=sqlc.arg(as_of)::timestamptz)
), inspected AS (
 SELECT e.*,f.genres AS found_genres,f.systems,f.release_state,f.release_day,f.release,
  q.price AS quote,q.final AS final,h.score AS heat_score
 FROM eligible e
 CROSS JOIN LATERAL game_channel_facts(e.id,e.intake_display_source,
  CASE e.locale WHEN 'zh' THEN 'zh-cn' ELSE 'en' END,e.country,e.egress) f(genres,systems,developers,release_state,release_day,release)
 LEFT JOIN game_current_heat h ON h.game_id=e.id AND e.sort='heat_7d'
 LEFT JOIN LATERAL (
  SELECT price,final FROM prices q WHERE q.game_id=e.id
   AND (e.price<>'discount' OR game_quote_discounted(q.price))
   AND (e.price<>'free' OR e.min_price>=0 OR e.max_price>=0 OR q.price->>'state'='free')
   AND (e.min_price<0 OR q.final>=e.min_price) AND (e.max_price<0 OR q.final<=e.max_price)
   AND (e.sort NOT IN ('price_asc','price_desc') OR q.final IS NOT NULL)
  ORDER BY CASE WHEN e.price='discount' THEN q.discount END DESC NULLS LAST,
   CASE WHEN e.sort='price_asc' THEN q.final END ASC NULLS LAST,
   CASE WHEN e.sort='price_desc' THEN q.final END DESC NULLS LAST,
   (q.game_source_id=e.intake_display_source) DESC NULLS LAST,q.confirmed_at DESC,q.game_source_id LIMIT 1
 ) q ON true
 WHERE (e.os='' OR e.os=ANY(f.systems))
 AND (e.phase='' OR f.release_state=e.phase)
 AND (e.released_from IS NULL OR (f.release_state='released' AND f.release_day>=e.released_from))
 AND (e.released_to IS NULL OR (f.release_state='released' AND f.release_day<=e.released_to))
 AND ((e.min_price<0 AND e.max_price<0) OR q.final IS NOT NULL)
 AND (e.keyword='' OR EXISTS (SELECT 1 FROM game_channel_locales t WHERE t.game_id=e.id
  AND (strpos(normalize(lower(t.name),NFKC),e.keyword)>0 OR strpos(normalize(lower(t.summary),NFKC),e.keyword)>0))
  OR EXISTS (SELECT 1 FROM unnest(f.developers) d WHERE strpos(normalize(lower(d),NFKC),e.keyword)>0)
  OR EXISTS (SELECT 1 FROM game_sources s WHERE s.game_id=e.id AND s.active
   AND (strpos(lower(s.source_url),e.keyword)>0 OR (s.platform_code='steam' AND s.external_key=e.keyword))))
 AND (e.price='' OR (e.price='free' AND (game_free_distribution(e.id) OR EXISTS (
  SELECT 1 FROM prices free WHERE free.game_id=e.id AND free.price->>'state'='free'))) OR
  (e.price='discount' AND q.price IS NOT NULL))
), ranked AS (
 SELECT i.*,
  CASE i.sort WHEN 'added_desc' THEN (i.first_published_at IS NULL)::int
   WHEN 'release_desc' THEN (i.release_state<>'released' OR i.release_day IS NULL)::int
   WHEN 'upcoming_asc' THEN (i.release_state<>'upcoming' OR coalesce(i.release_day,(i.release->>'window_start')::date) IS NULL)::int
   WHEN 'heat_7d' THEN (i.heat_score IS NULL)::int
   WHEN 'price_asc' THEN (i.final IS NULL)::int
   WHEN 'price_desc' THEN (i.final IS NULL)::int
   WHEN 'timeline' THEN CASE WHEN i.release_state='released' AND i.release_day IS NOT NULL THEN 0
    WHEN i.release_state='upcoming' AND i.release_day IS NOT NULL THEN 1 ELSE 2 END
   ELSE 0 END AS bucket,
  CASE i.sort WHEN 'added_desc' THEN -coalesce((extract(epoch FROM i.first_published_at)*1000000)::bigint,0)
   WHEN 'release_desc' THEN CASE WHEN i.release_state='released' THEN -coalesce(i.release_day-date '2000-01-01',0) ELSE 0 END
   WHEN 'upcoming_asc' THEN CASE WHEN i.release_state='upcoming' THEN coalesce(coalesce(i.release_day,(i.release->>'window_start')::date)-date '2000-01-01',0) ELSE 0 END
   WHEN 'timeline' THEN CASE WHEN i.release_state IN ('released','upcoming') AND i.release_day IS NOT NULL THEN i.release_day-date '2000-01-01' ELSE 0 END
   WHEN 'heat_7d' THEN coalesce(-i.heat_score,-(extract(epoch FROM i.first_published_at)*1000000)::bigint,0)
   WHEN 'price_asc' THEN coalesce(i.final,0)
   WHEN 'price_desc' THEN -coalesce(i.final,0)
   WHEN 'editorial' THEN i.position ELSE 0 END::bigint AS ordering,
  CASE i.sort WHEN 'name_asc' THEN coalesce((SELECT normalize(lower(t.name),NFKC) FROM game_channel_locales t WHERE t.game_id=i.id
    ORDER BY (t.locale=i.locale) DESC,t.locale LIMIT 1),'') ELSE '' END COLLATE "C" AS name_key
 FROM inspected i
), picked AS MATERIALIZED (
 SELECT r.id,r.public_id,r.slug,r.first_published_at,r.intake_display_source,r.locale,r.country,r.currency,r.egress,
  r.found_genres,r.systems,r.release_state,r.release,r.quote,r.heat_score,r.price,r.bucket,r.ordering,r.name_key FROM ranked r
 WHERE NOT sqlc.arg(has_after)::boolean OR (r.bucket,r.ordering,r.name_key,r.public_id)>
  (sqlc.arg(after_bucket)::integer,sqlc.arg(after_ordering)::bigint,sqlc.arg(after_name)::text COLLATE "C",sqlc.arg(after_id)::text)
 ORDER BY r.bucket,r.ordering,r.name_key,r.public_id LIMIT sqlc.arg(take_rows)::integer
), total AS (SELECT count(*)::bigint AS n FROM ranked)
SELECT CASE WHEN e.id IS NULL THEN 'null'::jsonb ELSE
 (game_channel_card(e.id,e.public_id,e.slug,e.first_published_at,e.locale,e.found_genres,e.systems,e.release_state,e.release,e.quote)
 || jsonb_build_object('heat_score',round(e.heat_score::numeric/64000000)::bigint,'free_distribution',(game_free_distribution(e.id) OR EXISTS (SELECT 1 FROM prices fm WHERE fm.game_id=e.id AND fm.price->>'state'='free')))) END::jsonb AS card,
 coalesce(e.bucket,0)::integer AS e_bucket,coalesce(e.ordering,0)::bigint AS e_ordering,
 coalesce(e.name_key,'')::text AS e_name_key,coalesce(e.public_id,'')::text AS public_id,total.n::bigint AS total
FROM total LEFT JOIN picked e ON true ORDER BY e.bucket,e.ordering,e.name_key COLLATE "C",e.public_id;

-- name: GameChannelHome :many
WITH settings AS (
 SELECT sqlc.arg(locale)::text AS locale,sqlc.arg(country)::text AS country,sqlc.arg(currency)::text AS currency,sqlc.arg(egress)::text AS egress
), facts AS MATERIALIZED (
 SELECT g.id,g.public_id,f.genres,f.systems,f.release_state,f.release_day,f.release
 FROM game_channel_public g CROSS JOIN settings p
 CROSS JOIN LATERAL game_channel_facts(g.id,g.intake_display_source,CASE p.locale WHEN 'zh' THEN 'zh-cn' ELSE 'en' END,p.country,p.egress) f(genres,systems,developers,release_state,release_day,release)
), markets AS MATERIALIZED (
 SELECT q.game_id,q.game_source_id,q.price,q.discount,q.confirmed_at FROM settings p
 CROSS JOIN LATERAL game_market_quotes(p.country,p.currency,p.egress,CASE p.locale WHEN 'zh' THEN 'zh-cn' ELSE 'en' END,statement_timestamp())
 q(game_id,game_source_id,confirmed_at,price,final,discount) JOIN game_channel_public g ON g.id=q.game_id
), quotes AS (
 SELECT DISTINCT ON (q.game_id) q.game_id,q.price FROM markets q JOIN game_channel_public g ON g.id=q.game_id
 ORDER BY q.game_id,(q.game_source_id=g.intake_display_source) DESC NULLS LAST,q.confirmed_at DESC,q.game_source_id
), discounts AS MATERIALIZED (
 SELECT DISTINCT ON (q.game_id) q.game_id,q.price,q.discount FROM markets q WHERE game_quote_discounted(q.price)
 ORDER BY q.game_id,q.discount DESC,q.confirmed_at DESC,q.game_source_id
), showcase AS MATERIALIZED (
 SELECT f.id,f.public_id,f.release_state,f.release_day,f.release,h.score,
  coalesce(game_public_image(f.id,p.locale,'background'),game_public_image(f.id,p.locale,'showcase_hero'),game_public_cover(f.id,p.locale)) AS image
 FROM facts f JOIN games g ON g.id=f.id CROSS JOIN settings p
 LEFT JOIN game_current_heat h ON h.game_id=f.id
 WHERE g.published_information->>'showcase_eligible'='true'
), automatic AS (
 SELECT 'released'::text AS source,s.* FROM showcase s WHERE release_state='released'
 AND release_day BETWEEN (statement_timestamp() AT TIME ZONE 'UTC')::date-90 AND (statement_timestamp() AT TIME ZONE 'UTC')::date
 UNION ALL SELECT 'upcoming',s.* FROM showcase s WHERE release_state='upcoming'
 AND coalesce(release_day,(release->>'window_end')::date,'infinity'::date)>=(statement_timestamp() AT TIME ZONE 'UTC')::date
 UNION ALL SELECT 'trending',s.* FROM showcase s WHERE score IS NOT NULL
), selected_auto AS (
 SELECT source,id,row_number() OVER (PARTITION BY source ORDER BY
  md5(public_id || (statement_timestamp() AT TIME ZONE 'UTC')::date::text),public_id) AS ranking
 FROM automatic WHERE image IS NOT NULL
), lanes AS (
 SELECT 'featured'::text AS kind,coalesce(NULLIF(s.position,0)::text,'') AS slot,row_number() OVER (ORDER BY s.slot) AS ranking,a.id
 FROM game_channel_features s JOIN showcase a ON a.id=s.entity_id
 WHERE s.slot IN ('showcase_1','showcase_2','showcase_3') AND a.image IS NOT NULL
 AND (s.starts_at IS NULL OR s.starts_at<=statement_timestamp()) AND (s.ends_at IS NULL OR s.ends_at>statement_timestamp())
 UNION ALL
 SELECT 'automatic',source,ranking,id FROM selected_auto WHERE ranking<=4
 UNION ALL
 SELECT 'recent','',row_number() OVER (ORDER BY x.first_published_at DESC,x.public_id),x.id FROM (
  SELECT id,first_published_at,public_id FROM game_channel_public WHERE first_published_at IS NOT NULL
  ORDER BY first_published_at DESC,public_id LIMIT 8) x
 UNION ALL
 SELECT 'upcoming','',row_number() OVER (ORDER BY x.planned_day NULLS LAST,x.public_id),x.id FROM (
  SELECT id,coalesce(release_day,(release->>'window_start')::date) AS planned_day,public_id
  FROM facts WHERE release_state='upcoming' AND coalesce(release_day,(release->>'window_end')::date,'infinity'::date)
   >=(statement_timestamp() AT TIME ZONE 'UTC')::date
  ORDER BY planned_day NULLS LAST,public_id LIMIT 6) x
 UNION ALL
 SELECT 'released','',row_number() OVER (ORDER BY x.release_day DESC,x.public_id),x.id FROM (
  SELECT id,release_day,public_id FROM facts WHERE release_state='released'
  AND release_day BETWEEN (statement_timestamp() AT TIME ZONE 'UTC')::date-90 AND (statement_timestamp() AT TIME ZONE 'UTC')::date
  ORDER BY release_day DESC,public_id LIMIT 4) x
 UNION ALL
 SELECT 'offers','',row_number() OVER (ORDER BY x.discount DESC,x.game_id),x.game_id FROM (
  SELECT game_id,discount FROM discounts ORDER BY discount DESC,game_id LIMIT 8) x
 UNION ALL
 SELECT 'free','',row_number() OVER (ORDER BY x.first_published_at DESC,x.public_id),x.id FROM (
  SELECT g.id,g.first_published_at,g.public_id FROM game_channel_public g WHERE
  game_free_distribution(g.id) OR EXISTS (SELECT 1 FROM markets q WHERE q.game_id=g.id AND q.price->>'state'='free')
  ORDER BY first_published_at DESC NULLS LAST,public_id LIMIT 4) x
 UNION ALL
 SELECT 'trending','',row_number() OVER (ORDER BY h.score DESC,g.public_id),g.id
 FROM (SELECT h.game_id,h.score FROM game_current_heat h JOIN game_channel_public g ON g.id=h.game_id
  ORDER BY h.score DESC,g.public_id LIMIT 6) h JOIN game_channel_public g ON g.id=h.game_id
), genre_counts AS (
 SELECT genre,count(*) AS total FROM facts CROSS JOIN LATERAL unnest(genres) genre GROUP BY genre
), visible_genres AS (
 SELECT t.code,t.position,t.zh,t.en,genre_counts.total
 FROM game_taxonomy_terms t JOIN genre_counts ON genre_counts.genre=t.code
 WHERE t.domain='genre' ORDER BY t.position,t.code LIMIT 8
)
SELECT l.kind,l.slot::text AS slot,l.ranking,(game_channel_card(g.id,g.public_id,g.slug,g.first_published_at,
 p.locale,f.genres,f.systems,f.release_state,f.release,
 CASE l.kind WHEN 'offers' THEN d.price WHEN 'free' THEN free.price ELSE q.price END)
 || jsonb_build_object('heat_score',round(h.score::numeric/64000000)::bigint,'free_distribution',game_free_distribution(g.id) OR EXISTS (SELECT 1 FROM markets fm WHERE fm.game_id=g.id AND fm.price->>'state'='free'),
  'portrait',game_public_image(g.id,p.locale,'portrait'),'background',coalesce(game_public_image(g.id,p.locale,'background'),
  CASE WHEN l.kind IN ('featured','automatic') THEN game_public_image(g.id,p.locale,'showcase_hero') END)))::jsonb AS payload
FROM lanes l JOIN game_channel_public g ON g.id=l.id CROSS JOIN settings p
JOIN facts f ON f.id=g.id LEFT JOIN quotes q ON q.game_id=g.id
LEFT JOIN discounts d ON d.game_id=g.id AND l.kind='offers'
LEFT JOIN game_current_heat h ON h.game_id=g.id
LEFT JOIN LATERAL (
 SELECT price FROM markets f WHERE f.game_id=g.id AND f.price->>'state'='free' ORDER BY f.confirmed_at DESC,f.game_source_id LIMIT 1
) free ON l.kind='free'
UNION ALL SELECT 'genre','',t.position,jsonb_build_object('code',t.code,
 'name',CASE WHEN p.locale='zh' THEN t.zh ELSE t.en END,'count',t.total)
FROM visible_genres t CROSS JOIN settings p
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
 ORDER BY published_at DESC,gid DESC,public_id
), diversified AS (
 SELECT *,row_number() OVER (PARTITION BY game_id ORDER BY published_at DESC,gid DESC) AS per_game FROM recent
), picked AS (
 SELECT * FROM diversified ORDER BY per_game,published_at DESC,gid DESC,public_id LIMIT 6
)
SELECT public_id,slug,external_key,gid,published_at,observation_id,article_id,title,url::text,author::text,cover_url::text,
 game_published_text(game_id) AS localizations,game_public_cover(game_id,sqlc.arg(locale)::text) AS game_cover
FROM picked ORDER BY per_game,published_at DESC,gid DESC,public_id;

-- name: ListGameCollections :many
SELECT public_id,slug,localizations,first_published_at FROM game_collections c
WHERE status='published' AND c.first_published_at<=sqlc.arg(as_of)::timestamptz
AND (NOT sqlc.arg(has_after)::boolean OR c.first_published_at<sqlc.arg(after_time)::timestamptz
 OR (c.first_published_at=sqlc.arg(after_time) AND c.public_id>sqlc.arg(after_id)::text))
AND (sqlc.arg(keyword)::text='' OR EXISTS (SELECT 1 FROM jsonb_array_elements(c.localizations) t
 WHERE strpos(normalize(lower(t->>'name'),NFKC),sqlc.arg(keyword))>0 OR strpos(normalize(lower(t->>'summary'),NFKC),sqlc.arg(keyword))>0))
ORDER BY first_published_at DESC,public_id LIMIT sqlc.arg(take_rows)::integer;

-- name: FeaturedGameCollections :many
SELECT c.public_id,c.slug,c.localizations,c.first_published_at FROM game_channel_features f
JOIN game_collections c ON c.id=f.entity_id AND c.status='published' WHERE f.slot IN ('collection_1','collection_2','collection_3') ORDER BY f.slot;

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
SELECT count(*) FROM game_collection_effective_members m JOIN game_channel_public g ON g.id=m.game_id WHERE m.collection_id=$1;

-- name: ReadGameChannelFeatures :many
SELECT f.slot,f.revision,coalesce(g.public_id,c.public_id,'')::text AS public_id,f.position,f.starts_at,f.ends_at FROM game_channel_features f
LEFT JOIN games g ON g.id=f.entity_id AND f.slot IN ('showcase_1','showcase_2','showcase_3')
LEFT JOIN game_collections c ON c.id=f.entity_id AND f.slot IN ('collection_1','collection_2','collection_3')
ORDER BY f.slot;

-- name: SetGameChannelFeature :one
UPDATE game_channel_features SET entity_id=sqlc.narg(entity_id)::uuid,revision=revision+1,position=sqlc.arg(position),
 starts_at=sqlc.narg(starts_at)::timestamptz,ends_at=sqlc.narg(ends_at)::timestamptz
WHERE slot=sqlc.arg(slot) AND revision=sqlc.arg(expected_revision) RETURNING revision;

-- name: GameProfileRelease :one
SELECT f.release_state::text AS release_state,f.release::jsonb AS release,game_free_distribution(g.id)::boolean AS free_distribution
FROM game_channel_public g CROSS JOIN LATERAL
 game_channel_facts(g.id,g.intake_display_source,sqlc.arg(language),sqlc.arg(country),sqlc.arg(egress)) f(genres,systems,developers,release_state,release_day,release)
WHERE g.public_id=sqlc.arg(public_id);
