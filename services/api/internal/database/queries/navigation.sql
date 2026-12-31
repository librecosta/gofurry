-- name: LockNavigationSite :one
SELECT * FROM sites WHERE public_id=$1 FOR UPDATE;

-- name: UpdateNavigationSite :one
UPDATE sites SET content_rating=$2,primary_category=$3,secondary_categories=$4,
 navigation_tags=$5,revision=revision+1,updated_at=transaction_timestamp()
WHERE id=$1 RETURNING *;

-- name: AddNavigationReview :exec
INSERT INTO site_navigation_reviews (id,site_id,site_revision,previous_rating,rating,actor,reason)
VALUES ($1,$2,$3,$4,$5,$6,$7);

-- name: ReadSiteNavigationEditorial :one
SELECT * FROM site_navigation_editorial WHERE singleton;

-- name: LockSiteNavigationEditorial :one
SELECT * FROM site_navigation_editorial WHERE singleton FOR UPDATE;

-- name: SaveSiteNavigationEditorial :one
UPDATE site_navigation_editorial SET featured_sites=$1,revision=revision+1 WHERE singleton RETURNING revision;

-- name: ManagedEditorialSites :many
SELECT s.public_id,s.slug,s.status,s.operating_status,s.content_rating,
 coalesce((SELECT jsonb_agg(jsonb_build_object('locale',l.locale,'name',l.name,'summary',l.summary) ORDER BY l.locale)
  FROM site_localizations l WHERE l.site_id=s.id),'[]'::jsonb)::jsonb AS localizations
FROM unnest(sqlc.arg(site_ids)::text[]) WITH ORDINALITY AS chosen(public_id,position)
JOIN sites s ON s.public_id=chosen.public_id
ORDER BY chosen.position;

-- name: NavigationHeatState :one
SELECT * FROM site_navigation_heat_state WHERE singleton;

-- name: LockNavigationHeat :one
SELECT pg_try_advisory_xact_lock(hashtextextended('gofurry/navigation/heat-v1',0));

-- name: RefreshNavigationHeat :one
WITH eligible_days AS (
 SELECT 'site' AS kind,d.site_id AS id,d.utc_day,d.detail_views,d.outbound_clicks
 FROM site_interaction_days d JOIN site_published_navigation s ON s.id=d.site_id AND s.discoverable
 WHERE d.utc_day BETWEEN sqlc.arg(window_end)::date-6 AND sqlc.arg(window_end)::date
 UNION ALL
 SELECT 'game',d.game_id,d.utc_day,d.detail_views,d.outbound_clicks
 FROM game_interaction_days d JOIN game_channel_published g ON g.id=d.game_id
 WHERE d.utc_day BETWEEN sqlc.arg(window_end)::date-6 AND sqlc.arg(window_end)::date
), weighted AS MATERIALIZED (
 SELECT d.kind,d.id,sum((d.detail_views::bigint+3*d.outbound_clicks::bigint) *
  (ARRAY[64000000,54400000,46240000,39304000,33408400,28397140,24137569])[1+(sqlc.arg(window_end)::date-d.utc_day)])::bigint AS score
 FROM eligible_days d GROUP BY d.kind,d.id
 HAVING count(*)>=2 AND sum(d.detail_views::bigint+d.outbound_clicks::bigint)>=10
), saved AS (
 INSERT INTO site_navigation_heat (site_id,score) SELECT id,score FROM weighted WHERE kind='site'
 ON CONFLICT (site_id) DO UPDATE SET score=excluded.score WHERE site_navigation_heat.score<>excluded.score
), removed AS (
 DELETE FROM site_navigation_heat h WHERE NOT EXISTS (SELECT 1 FROM weighted w WHERE w.kind='site' AND w.id=h.site_id)
), games_saved AS (
 INSERT INTO game_navigation_heat (game_id,score) SELECT id,score FROM weighted WHERE kind='game'
 ON CONFLICT (game_id) DO UPDATE SET score=excluded.score WHERE game_navigation_heat.score<>excluded.score
), games_removed AS (
 DELETE FROM game_navigation_heat h WHERE NOT EXISTS (SELECT 1 FROM weighted w WHERE w.kind='game' AND w.id=h.game_id)
), published AS (
 INSERT INTO site_navigation_heat_state (singleton,algorithm,window_end,computed_at,aggregate_cutoff)
 VALUES (true,1,sqlc.arg(window_end)::date,sqlc.arg(computed_at)::timestamptz,statement_timestamp())
 ON CONFLICT (singleton) DO UPDATE SET algorithm=excluded.algorithm,window_end=excluded.window_end,
  computed_at=excluded.computed_at,aggregate_cutoff=excluded.aggregate_cutoff
)
SELECT count(*)::bigint AS ranked FROM weighted WHERE kind='site';

-- name: CountNavigationInteraction :execrows
WITH visible AS (
 SELECT s.id FROM site_public_navigation s
 WHERE s.public_id=sqlc.arg(public_id) AND (sqlc.arg(outbound)::integer=0 OR s.visit_allowed) FOR SHARE OF s
)
INSERT INTO site_interaction_days (site_id,utc_day,detail_views,outbound_clicks)
SELECT id,sqlc.arg(utc_day)::date,sqlc.arg(detail)::integer,sqlc.arg(outbound)::integer FROM visible
ON CONFLICT (site_id,utc_day) DO UPDATE SET detail_views=site_interaction_days.detail_views+excluded.detail_views,
 outbound_clicks=site_interaction_days.outbound_clicks+excluded.outbound_clicks
WHERE site_interaction_days.detail_views<1000000000 AND site_interaction_days.outbound_clicks<1000000000;

-- name: NavigationStats :one
SELECT coalesce(sum(d.detail_views) FILTER (WHERE d.utc_day>=sqlc.arg(utc_day)::date-6),0)::bigint AS detail_views,
 coalesce(sum(d.outbound_clicks) FILTER (WHERE d.utc_day>=sqlc.arg(utc_day)::date-6),0)::bigint AS outbound_clicks,
 coalesce(sum(d.detail_views),0)::bigint AS total_detail_views,
 coalesce(sum(d.outbound_clicks),0)::bigint AS total_outbound_clicks,
 (count(d.utc_day)>0)::boolean AS has_history,
 (h.score IS NOT NULL)::boolean AS has_heat,
 coalesce(round(h.score::numeric / 64000000),0)::bigint AS heat_score
FROM (SELECT sqlc.arg(site_id)::uuid AS id) s LEFT JOIN site_interaction_days d ON d.site_id=s.id
 AND d.utc_day<=sqlc.arg(utc_day)::date
LEFT JOIN site_navigation_heat h ON h.site_id=s.id AND sqlc.arg(use_heat)::boolean
GROUP BY s.id,h.score;

-- name: NavigationDirectory :one
WITH scored AS MATERIALIZED (
 SELECT s.id,s.public_id,
  CASE sqlc.arg(order_by)::text WHEN 'heat_7d' THEN coalesce(h.score,0)
   WHEN 'published_desc' THEN coalesce((extract(epoch FROM s.first_published_at)*1000000)::bigint,-9223372036854775807)
   WHEN 'relevance' THEN coalesce(f.relevance,0)
   ELSE 0::bigint END AS metric,
  CASE WHEN sqlc.arg(order_by)::text='name_asc' THEN coalesce((
   SELECT lower(l.name) FROM site_localizations l WHERE l.site_id=s.id
   ORDER BY (l.locale=sqlc.arg(locale)::text) DESC,l.locale LIMIT 1
  ),'') ELSE '' END COLLATE "C" AS name_key
 FROM site_public_navigation s
 LEFT JOIN site_navigation_heat h ON sqlc.arg(use_heat)::boolean AND h.site_id=s.id AND s.discoverable
 LEFT JOIN site_keyword_matches(sqlc.arg(keyword)::text,sqlc.arg(search_tags)::text[],sqlc.arg(exact_urls)::text[],
  sqlc.arg(exact_origins)::text[],sqlc.arg(hostname)::text) f ON f.site_id=s.id
 WHERE (sqlc.arg(operating_status)::text='all' OR
  CASE WHEN sqlc.arg(operating_status)::text='available' THEN s.discoverable ELSE s.operating_status=sqlc.arg(operating_status) END)
 AND (cardinality(sqlc.arg(categories)::text[])=0 OR s.primary_category=ANY(sqlc.arg(categories)::text[])
  OR s.secondary_categories && sqlc.arg(categories)::text[])
 AND (sqlc.arg(rating)::text='' OR s.content_rating=sqlc.arg(rating)::text)
 AND s.navigation_tags @> sqlc.arg(tags_all)::text[]
 AND NOT s.navigation_tags && sqlc.arg(tags_exclude)::text[]
 AND (cardinality(sqlc.arg(tags)::text[])=0 OR s.navigation_tags && sqlc.arg(tags)::text[])
 AND (cardinality(sqlc.arg(languages)::text[])=0 OR EXISTS (
  SELECT 1 FROM sites i WHERE i.id=s.id
   AND i.supported_languages && sqlc.arg(languages)::text[]))
 AND (sqlc.arg(keyword)::text='' OR f.site_id IS NOT NULL)
), anchor AS MATERIALIZED (
 SELECT * FROM scored WHERE public_id=sqlc.arg(after_id)::text
), page AS (
 SELECT a.* FROM scored a LEFT JOIN anchor b ON true
 WHERE sqlc.arg(after_id)::text='' OR a.metric<b.metric OR (a.metric=b.metric AND (a.name_key,a.public_id)>(b.name_key,b.public_id))
 ORDER BY a.metric DESC,a.name_key,a.public_id LIMIT sqlc.arg(page_size)
)
SELECT (SELECT count(*) FROM scored)::bigint AS total, (sqlc.arg(after_id)::text='' OR EXISTS(SELECT 1 FROM anchor))::boolean AS cursor_valid,
 coalesce(jsonb_agg(jsonb_build_object(
  'public_id',s.public_id,'slug',s.slug,'primary_category',s.primary_category,'secondary_categories',s.secondary_categories,
   'heat_qualified',sqlc.arg(use_heat)::boolean AND p.metric>0,
   'heat_score',CASE WHEN sqlc.arg(use_heat)::boolean AND p.metric>0 THEN round(p.metric::numeric / 64000000)::bigint END,
   'tags',s.navigation_tags,'first_published_at',s.first_published_at,
   'logo_asset_key',s.logo_asset_key,'visit_url',a.url,'operating_status',s.operating_status,
   'localizations',coalesce((SELECT jsonb_agg(jsonb_build_object('locale',l.locale,'name',l.name,'summary',l.summary) ORDER BY l.locale)
    FROM site_localizations l WHERE l.site_id=s.id),'[]'::jsonb)) ORDER BY p.metric DESC,p.name_key,p.public_id),'[]'::jsonb)::jsonb AS items
FROM page p JOIN site_public_navigation s ON s.id=p.id
LEFT JOIN site_addresses a ON a.site_id=s.id AND a.active AND a.kind='primary' AND s.visit_allowed;

-- name: NavigationSearch :many
WITH page AS (
 SELECT s.id,s.public_id,s.slug,s.primary_category,s.logo_asset_key,s.operating_status,f.relevance::bigint AS relevance
 FROM site_keyword_matches(sqlc.arg(keyword)::text,sqlc.arg(search_tags)::text[],sqlc.arg(exact_urls)::text[],
  sqlc.arg(exact_origins)::text[],sqlc.arg(hostname)::text) f
 JOIN site_public_navigation s ON s.id=f.site_id
 ORDER BY relevance DESC,s.public_id LIMIT sqlc.arg(page_size)
)
SELECT p.public_id,p.slug,p.primary_category,p.logo_asset_key,p.operating_status,l.name,l.locale
FROM page p
CROSS JOIN LATERAL (
 SELECT l.name,l.locale FROM site_localizations l WHERE l.site_id=p.id
 ORDER BY (l.locale=sqlc.arg(locale)::text) DESC,l.locale LIMIT 1
) l
ORDER BY p.relevance DESC,p.public_id;

-- name: NavigationHome :many
WITH featured AS (
 SELECT s.id,chosen.position::integer AS rank
 FROM site_navigation_editorial e
 CROSS JOIN LATERAL unnest(e.featured_sites) WITH ORDINALITY AS chosen(public_id,position)
 JOIN site_public_navigation s ON s.public_id=chosen.public_id AND s.discoverable
 WHERE NOT sqlc.arg(homepage)::boolean ORDER BY chosen.position LIMIT 4
), trending AS (
 SELECT s.id,row_number() OVER (ORDER BY h.score DESC,s.public_id)::integer AS rank,
  round(h.score::numeric / 64000000)::bigint AS heat_score
 FROM site_navigation_heat h JOIN site_public_navigation s ON s.id=h.site_id
 WHERE sqlc.arg(use_heat)::boolean AND s.discoverable AND (NOT sqlc.arg(homepage)::boolean OR round(h.score::numeric/64000000)>0)
 ORDER BY h.score DESC,s.public_id LIMIT CASE WHEN sqlc.arg(homepage)::boolean THEN 5 ELSE 6 END
), recent AS (
 SELECT s.id,row_number() OVER (ORDER BY s.first_published_at DESC NULLS LAST,s.public_id)::integer AS rank
 FROM site_public_navigation s WHERE NOT sqlc.arg(homepage)::boolean AND s.first_published_at IS NOT NULL AND s.discoverable
 ORDER BY s.first_published_at DESC NULLS LAST,s.public_id LIMIT 8
), sections AS (
 SELECT 'featured'::text AS section,rank,id,NULL::bigint AS heat_score FROM featured
 UNION ALL SELECT 'trending',rank,id,heat_score FROM trending
 UNION ALL SELECT 'recent',rank,id,NULL::bigint FROM recent
)
SELECT x.section,jsonb_build_object('public_id',s.public_id,'slug',s.slug,'primary_category',s.primary_category,
 'secondary_categories',s.secondary_categories,'tags',s.navigation_tags,'first_published_at',s.first_published_at,
 'logo_asset_key',s.logo_asset_key,'visit_url',a.url,'operating_status',s.operating_status,'rank',CASE WHEN x.section='trending' THEN x.rank END,'heat_score',x.heat_score,
 'localizations',coalesce((SELECT jsonb_agg(jsonb_build_object('locale',l.locale,'name',l.name,'summary',l.summary) ORDER BY l.locale)
 FROM site_localizations l WHERE l.site_id=s.id),'[]'::jsonb))::jsonb AS item
FROM sections x JOIN sites s ON s.id=x.id
LEFT JOIN site_addresses a ON a.site_id=s.id AND a.active AND a.kind='primary'
ORDER BY x.section,x.rank;

-- name: NavigationRandom :many
WITH candidates AS MATERIALIZED (
 SELECT v.id,row_number() OVER (ORDER BY v.public_id=ANY(sqlc.arg(previous_ids)::text[]),
  v.public_id=ANY(sqlc.arg(avoid_ids)::text[]),random(),v.public_id) AS position
 FROM site_public_navigation v WHERE v.discoverable ORDER BY position LIMIT 3
)
SELECT jsonb_build_object('public_id',s.public_id,'slug',s.slug,'primary_category',s.primary_category,
 'secondary_categories',s.secondary_categories,'tags',s.navigation_tags,'first_published_at',s.first_published_at,
 'logo_asset_key',s.logo_asset_key,'visit_url',a.url,'operating_status',s.operating_status,
 'localizations',coalesce((SELECT jsonb_agg(jsonb_build_object('locale',l.locale,'name',l.name,'summary',l.summary) ORDER BY l.locale)
 FROM site_localizations l WHERE l.site_id=s.id),'[]'::jsonb))::jsonb AS item
FROM candidates c JOIN sites s ON s.id=c.id
LEFT JOIN site_addresses a ON a.site_id=s.id AND a.active AND a.kind='primary'
ORDER BY c.position;

-- name: NavigationCategoryCounts :many
SELECT c.code::text AS code,count(*)::bigint AS count FROM site_public_navigation s
CROSS JOIN LATERAL unnest(ARRAY[s.primary_category]||s.secondary_categories) AS c(code)
WHERE s.discoverable AND c.code IS NOT NULL GROUP BY c.code;

-- name: NavigationRelated :one
WITH subject AS MATERIALIZED (
 SELECT sqlc.arg(site_id)::uuid AS id, nullif(sqlc.arg(primary_category)::text,'') AS primary_category,
  sqlc.arg(secondary_categories)::text[] AS secondary_categories,sqlc.arg(navigation_tags)::text[] AS navigation_tags
), scored AS (
 SELECT n.id,n.public_id,
  CASE WHEN n.primary_category=s.primary_category THEN 3
   WHEN n.primary_category=ANY(s.secondary_categories) OR s.primary_category=ANY(n.secondary_categories) THEN 2
   WHEN n.secondary_categories&&s.secondary_categories THEN 1 ELSE 0 END AS category_score,
  (SELECT count(*) FROM unnest(n.navigation_tags) t(code) WHERE t.code=ANY(s.navigation_tags)) AS tags_score,
  coalesce(h.score,0) AS heat_score
 FROM subject s JOIN site_public_navigation n ON n.id<>s.id AND n.discoverable
 LEFT JOIN site_navigation_heat h ON sqlc.arg(use_heat)::boolean AND h.site_id=n.id
 WHERE n.primary_category=ANY(ARRAY[s.primary_category]||s.secondary_categories)
  OR n.secondary_categories&&(ARRAY[s.primary_category]||s.secondary_categories)
  OR n.navigation_tags&&s.navigation_tags
), picks AS MATERIALIZED (
 SELECT id,row_number() OVER (ORDER BY category_score DESC,tags_score DESC,heat_score DESC,public_id COLLATE "C") AS ordinal
 FROM scored WHERE category_score>0 OR tags_score>=2
 ORDER BY ordinal LIMIT 6
)
SELECT coalesce((SELECT jsonb_agg(jsonb_build_object(
 'public_id',s.public_id,'slug',s.slug,'primary_category',s.primary_category,'secondary_categories',s.secondary_categories,
 'tags',s.navigation_tags,'first_published_at',s.first_published_at,
 'logo_asset_key',s.logo_asset_key,'operating_status',s.operating_status,
 'localizations',coalesce((SELECT jsonb_agg(jsonb_build_object('locale',l.locale,'name',l.name) ORDER BY l.locale)
  FROM site_localizations l WHERE l.site_id=s.id),'[]'::jsonb)) ORDER BY p.ordinal)
 FROM picks p JOIN sites s ON s.id=p.id),'[]'::jsonb)::jsonb AS items
FROM subject;
