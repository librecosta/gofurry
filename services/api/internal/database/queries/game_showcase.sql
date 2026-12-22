-- name: SetGameShowcaseEligible :exec
UPDATE games SET showcase_eligible=$2 WHERE id=$1;

-- name: ShowcaseCandidates :many
WITH settings AS (
 SELECT sqlc.arg(pool)::text AS pool,sqlc.arg(locale)::text AS language,sqlc.arg(keyword)::text AS keyword,
  (transaction_timestamp() AT TIME ZONE 'UTC')::date AS today
), candidates AS MATERIALIZED (
 SELECT g.id,g.public_id,g.slug,g.first_published_at,g.intake_display_source,g.showcase_eligible,
   (p.id IS NOT NULL AND (NOT sqlc.arg(for_composition)::boolean OR catalog_public_rating(p.content_rating)))::boolean AS visible
 FROM games g LEFT JOIN game_channel_published p ON p.id=g.id CROSS JOIN settings x
 WHERE (NOT sqlc.arg(for_composition)::boolean OR (p.id IS NOT NULL AND catalog_public_rating(p.content_rating) AND g.showcase_eligible))
   AND (x.keyword='' OR EXISTS (SELECT 1 FROM game_localizations l WHERE l.game_id=g.id AND strpos(lower(l.name),x.keyword)>0)
    OR EXISTS (SELECT 1 FROM game_published_localizations l WHERE l.game_id=g.id AND strpos(lower(l.name),x.keyword)>0))
), steam_sources AS MATERIALIZED (
 SELECT DISTINCT ON (c.id) c.id AS work,s.id
 FROM candidates c JOIN game_sources s ON s.game_id=c.id AND s.platform_code='steam' AND s.active CROSS JOIN settings x
 WHERE x.pool='growth' AND c.visible
  AND NOT game_steam_demo(s.id)
 ORDER BY c.id,(s.id=c.intake_display_source) DESC NULLS LAST,s.external_key
), hourly AS (
 SELECT DISTINCT ON (s.work,sample_hour) s.work,d.utc_day,
  date_trunc('hour',(p.sample->>1)::timestamptz,'UTC') AS sample_hour,
  (p.sample->>0)::bigint AS players
 FROM steam_sources s JOIN game_player_daily d ON d.game_source_id=s.id CROSS JOIN settings x
 CROSS JOIN LATERAL game_player_sample_points(d.samples) p(slot,sample)
 LEFT JOIN collection_bindings b ON b.id::text=p.sample->>3 AND b.game_source_id=s.id
 LEFT JOIN collection_sources v2 ON v2.id=b.source_id AND v2.namespace='harvest-v2' AND v2.provider='steam'
 WHERE d.utc_day>=x.today-10 AND d.utc_day<x.today
  AND (p.sample->>1)::timestamptz < (x.today::timestamp AT TIME ZONE 'UTC')
  AND (d.egress_region=sqlc.arg(egress)::text OR v2.id IS NOT NULL)
 ORDER BY s.work,sample_hour,(p.sample->>1)::timestamptz DESC,d.egress_region
), growth AS (
 SELECT h.work,
   count(DISTINCT h.utc_day) FILTER (WHERE h.utc_day>=x.today-3)::int AS recent_days,
   count(DISTINCT h.utc_day) FILTER (WHERE h.utc_day<x.today-3)::int AS baseline_days,
   round(avg(h.players) FILTER (WHERE h.utc_day>=x.today-3),1)::double precision AS recent,
   round(avg(h.players) FILTER (WHERE h.utc_day<x.today-3),1)::double precision AS baseline,
   coalesce(avg(h.players) FILTER (WHERE h.utc_day>=x.today-3),0) AS recent_mean,
   coalesce(avg(h.players) FILTER (WHERE h.utc_day<x.today-3),0) AS baseline_mean
 FROM hourly h CROSS JOIN settings x GROUP BY h.work
), evidence AS MATERIALIZED (
 SELECT c.*,x.today,x.pool,
   f.release_state,f.release_day,f.release,
   CASE WHEN c.visible AND EXISTS (SELECT 1 FROM game_asset_presentations a WHERE a.game_id=c.id AND a.surface='published')
    THEN coalesce(game_public_image(c.id,x.language,'background'),game_public_image(c.id,x.language,'showcase_hero'),
    game_public_cover(c.id,x.language)) END::jsonb AS artwork,
   coalesce(gr.recent_days,0)::int AS recent_days,coalesce(gr.baseline_days,0)::int AS baseline_days,
   coalesce(gr.recent,0)::double precision AS recent,coalesce(gr.baseline,0)::double precision AS baseline,
   coalesce(gr.recent_mean,0) AS recent_mean,coalesce(gr.baseline_mean,0) AS baseline_mean
 FROM candidates c CROSS JOIN settings x LEFT JOIN growth gr ON gr.work=c.id
 LEFT JOIN LATERAL (
  SELECT f.release_state,f.release_day,f.release
  FROM game_channel_facts(c.id,c.intake_display_source,
   CASE x.language WHEN 'zh' THEN 'zh-cn' ELSE 'en' END,sqlc.arg(country)::text,sqlc.arg(egress)::text)
  f(genres,systems,developers,release_state,release_day,release)
  WHERE c.visible AND x.pool IN ('upcoming','released')
  OFFSET 0
 ) f ON true
), checked AS (
 SELECT e.*,CASE
  WHEN NOT e.visible THEN 'not_public'
  WHEN e.artwork IS NULL THEN 'missing_artwork'
  WHEN e.pool='upcoming' AND (e.release_state IS DISTINCT FROM 'upcoming' OR
   coalesce(e.release_day,(e.release->>'window_end')::date,(e.release->>'window_start')::date)<e.today OR
   coalesce(e.release_day,(e.release->>'window_start')::date) IS NULL) THEN 'no_release_evidence'
  WHEN e.pool='released' AND (e.release_state IS DISTINCT FROM 'released' OR
   (e.release->>'first_observed_available_on')::date<e.today-30 OR
   coalesce(e.release_day,(e.release->>'window_start')::date,'-infinity'::date)<e.today-30 OR
   coalesce(e.release_day,(e.release->>'window_end')::date,'infinity'::date)>e.today) THEN 'no_release_evidence'
  WHEN e.pool='growth' AND (e.recent_days<2 OR e.baseline_days<4) THEN 'insufficient_players'
  WHEN e.pool='growth' AND (e.baseline_mean<5 OR e.recent_mean<20 OR e.recent_mean-e.baseline_mean<10
   OR e.recent_mean<1.5*e.baseline_mean) THEN 'growth_below_threshold'
  WHEN NOT e.showcase_eligible THEN 'not_enabled'
  ELSE 'ready' END AS reason
 FROM evidence e
), selected AS (
 SELECT * FROM checked
 WHERE (NOT sqlc.arg(for_composition)::boolean OR reason='ready')
  AND CASE sqlc.arg(status)::text
    WHEN 'available' THEN reason='ready'
    WHEN 'pending' THEN reason='not_enabled'
    WHEN 'unqualified' THEN reason NOT IN ('ready','not_enabled') ELSE true END
 ORDER BY CASE reason WHEN 'ready' THEN 0 WHEN 'not_enabled' THEN 1 ELSE 2 END,
  CASE WHEN sqlc.arg(for_composition)::boolean THEN md5(public_id||today::text||pool) END,
  CASE WHEN pool='upcoming' THEN game_release_order(release_day,release,false) END ASC NULLS LAST,
  CASE WHEN pool='released' THEN game_release_order(release_day,release,true) END ASC NULLS LAST,
  CASE WHEN pool='growth' THEN recent_mean-baseline_mean END DESC NULLS LAST,public_id
 LIMIT sqlc.arg(take_rows)::integer OFFSET sqlc.arg(skip_rows)::integer
)
SELECT s.public_id,s.showcase_eligible,s.reason::text AS reason,
 coalesce(p.name,d.name,s.slug)::text AS name,coalesce(game_public_cover(s.id,x.language),s.artwork)::jsonb AS image,
 s.release::jsonb AS release,s.recent_days,s.baseline_days,s.recent,s.baseline
FROM selected s CROSS JOIN settings x
LEFT JOIN LATERAL (SELECT l.name FROM game_published_localizations l WHERE l.game_id=s.id
 ORDER BY (l.locale=x.language) DESC,l.locale LIMIT 1) p ON true
LEFT JOIN LATERAL (SELECT l.name FROM game_localizations l WHERE l.game_id=s.id
 ORDER BY (l.locale=x.language) DESC,l.locale LIMIT 1) d ON p.name IS NULL
ORDER BY CASE s.reason WHEN 'ready' THEN 0 WHEN 'not_enabled' THEN 1 ELSE 2 END,
 CASE WHEN sqlc.arg(for_composition)::boolean THEN md5(s.public_id||s.today::text||s.pool) END,
 CASE WHEN s.pool='upcoming' THEN game_release_order(s.release_day,s.release,false) END ASC NULLS LAST,
 CASE WHEN s.pool='released' THEN game_release_order(s.release_day,s.release,true) END ASC NULLS LAST,
 CASE WHEN s.pool='growth' THEN s.recent_mean-s.baseline_mean END DESC NULLS LAST,s.public_id;

-- name: ShowcaseRecommendations :many
SELECT g.public_id,r.position,r.starts_at,r.ends_at,r.enabled,r.revision,
 coalesce(p.name,d.name,g.slug)::text AS name,g.showcase_eligible
FROM game_showcase_recommendations r JOIN games g ON g.id=r.game_id
LEFT JOIN LATERAL (SELECT l.name FROM game_published_localizations l WHERE l.game_id=g.id
 ORDER BY (l.locale=sqlc.arg(locale)::text) DESC,l.locale LIMIT 1) p ON true
LEFT JOIN LATERAL (SELECT l.name FROM game_localizations l WHERE l.game_id=g.id
 ORDER BY (l.locale=sqlc.arg(locale)::text) DESC,l.locale LIMIT 1) d ON p.name IS NULL
WHERE NOT sqlc.arg(only_live)::boolean OR (
 r.enabled AND g.showcase_eligible AND EXISTS (SELECT 1 FROM game_channel_public p WHERE p.id=g.id)
 AND coalesce(game_public_image(g.id,sqlc.arg(locale)::text,'background'),
  game_public_image(g.id,sqlc.arg(locale)::text,'showcase_hero'),game_public_cover(g.id,sqlc.arg(locale)::text)) IS NOT NULL
 AND (r.starts_at IS NULL OR r.starts_at<=transaction_timestamp())
 AND (r.ends_at IS NULL OR r.ends_at>transaction_timestamp()))
ORDER BY (r.position=0),r.position,g.public_id
LIMIT sqlc.arg(take_rows)::integer OFFSET sqlc.arg(skip_rows)::integer;

-- name: LockShowcaseRecommendations :exec
SELECT pg_advisory_xact_lock(hashtextextended('games.showcase.recommendations',0));

-- name: ConflictingShowcasePosition :one
SELECT EXISTS (SELECT 1 FROM game_showcase_recommendations r
 WHERE r.game_id<>sqlc.arg(game_id) AND r.enabled AND r.position=sqlc.arg(position)
   AND tstzrange(r.starts_at,r.ends_at) && tstzrange(sqlc.narg(starts_at)::timestamptz,sqlc.narg(ends_at)::timestamptz))::boolean;

-- name: CreateShowcaseRecommendation :one
INSERT INTO game_showcase_recommendations (game_id,position,starts_at,ends_at,enabled) VALUES ($1,$2,$3,$4,$5)
ON CONFLICT DO NOTHING RETURNING revision;

-- name: UpdateShowcaseRecommendation :one
UPDATE game_showcase_recommendations SET position=$2,starts_at=$3,ends_at=$4,enabled=$5,revision=revision+1
WHERE game_id=$1 AND revision=sqlc.arg(expected_revision)::bigint RETURNING revision;

-- name: RemoveShowcaseRecommendation :one
DELETE FROM game_showcase_recommendations WHERE game_id=$1 AND revision=$2 RETURNING revision;
