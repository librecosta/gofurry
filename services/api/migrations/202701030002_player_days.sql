-- +goose Up
-- Only compact days with one binding, at most one point per UTC hour and
-- correctly dated observations. Keep samples authoritative for all other cases.
ALTER TABLE game_player_daily ADD COLUMN hourly_summary jsonb;

-- +goose StatementBegin
CREATE FUNCTION summarize_player_day() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT jsonb_build_object('binding',min(binding),'n',count(*),'sum',sum(players),
   'peak',max(players),'quarters',count(DISTINCT hour_of_day/6),'last',max(observed))
 INTO NEW.hourly_summary
 FROM (
  SELECT value->>3 AS binding,(value->>0)::bigint AS players,
   (value->>1)::timestamptz AS observed,
   extract(hour FROM (value->>1)::timestamptz AT TIME ZONE 'UTC')::int AS hour_of_day
  FROM jsonb_each(NEW.samples) OFFSET 0
 ) points
 HAVING count(*)>0 AND count(*)=count(players) AND count(*)=count(DISTINCT hour_of_day)
  AND min(binding) IS NOT DISTINCT FROM max(binding) AND count(binding) IN (0,count(*))
  AND (min(observed) AT TIME ZONE 'UTC')::date=NEW.utc_day
  AND (max(observed) AT TIME ZONE 'UTC')::date=NEW.utc_day;
 RETURN NEW;
END
$$;
-- +goose StatementEnd
CREATE TRIGGER player_day_summary BEFORE INSERT OR UPDATE OF samples,utc_day,hourly_summary
 ON game_player_daily FOR EACH ROW EXECUTE FUNCTION summarize_player_day();
UPDATE game_player_daily SET hourly_summary=NULL;

-- +goose StatementBegin
CREATE FUNCTION player_observation_days(src uuid, first_day date, until_day date, cutoff timestamptz,
 region text, bindings text[], purpose text)
RETURNS TABLE (day date, n bigint, total numeric, peak bigint, quarters bigint)
LANGUAGE sql STABLE AS $$
 WITH days AS MATERIALIZED (
  SELECT d.utc_day,d.egress_region,d.samples,d.hourly_summary AS stats,
   count(*) OVER (PARTITION BY d.utc_day) AS routes,
   bool_and(d.hourly_summary IS NOT NULL) OVER () AS aligned
  FROM game_player_daily d
  WHERE d.game_source_id=src AND d.utc_day>=first_day AND d.utc_day<until_day
 ), classified AS MATERIALIZED (
  SELECT *, (aligned AND routes=1 AND (stats->>'last')::timestamptz<=cutoff
   AND (purpose<>'players' OR utc_day<>((cutoff-interval '24 hours') AT TIME ZONE 'UTC')::date)) AS compact
  FROM days
 ), points AS (
  SELECT d.utc_day,d.egress_region,p.key::int AS ordinal,(p.value->>0)::bigint AS players,
   (p.value->>1)::timestamptz AS observed,p.value->>3=ANY(bindings) AS hourly
  FROM classified d CROSS JOIN LATERAL jsonb_each(d.samples) p
  WHERE NOT d.compact OFFSET 0
 ), dedup AS (
  SELECT DISTINCT ON (slot) utc_day,players,observed,
   date_bin(CASE WHEN purpose IN ('rising','showcase') OR hourly THEN interval '1 hour'
     ELSE interval '30 minutes' END,observed,'2000-01-01 UTC') AS slot
  FROM points
  WHERE observed<=cutoff AND (egress_region=region OR hourly)
   AND (purpose NOT IN ('players','rising') OR (observed AT TIME ZONE 'UTC')::date=utc_day)
  ORDER BY slot,observed DESC,egress_region,CASE WHEN purpose IN ('players','rising') THEN ordinal END DESC
 )
 SELECT utc_day,(stats->>'n')::bigint,(stats->>'sum')::numeric,
   CASE WHEN purpose<>'players' OR (stats->>'last')::timestamptz>cutoff-interval '24 hours'
     THEN (stats->>'peak')::bigint END,(stats->>'quarters')::bigint
 FROM classified WHERE compact AND (egress_region=region OR stats->>'binding'=ANY(bindings))
 UNION ALL
 SELECT utc_day,count(*),sum(players),max(players) FILTER (WHERE purpose<>'players' OR observed>cutoff-interval '24 hours'),
   count(DISTINCT (extract(hour FROM slot AT TIME ZONE 'UTC')::int/6))
 FROM dedup GROUP BY utc_day
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION player_chart(kind text, cutoff timestamptz, region text)
RETURNS TABLE (public_id text, ordinal bigint, metrics jsonb) LANGUAGE sql STABLE AS $$
 WITH settings AS (
  SELECT (cutoff AT TIME ZONE 'UTC')::date AS today,ARRAY(
   SELECT b.id::text FROM collection_bindings b JOIN collection_sources c ON c.id=b.source_id
   WHERE c.namespace='harvest-v2' AND c.provider='steam') AS bindings
 ), sources AS MATERIALIZED (
  SELECT g.public_id AS work,s.id AS source_id,s.external_key,s.id=g.intake_display_source AS preferred
  FROM game_channel_public g JOIN game_sources s ON s.game_id=g.id AND s.active AND s.platform_code='steam'
  WHERE g.first_published_at<=cutoff AND NOT game_steam_demo(s.id)
 ), observed AS MATERIALIZED (
  SELECT s.source_id,d.* FROM sources s CROSS JOIN settings f
  CROSS JOIN LATERAL player_observation_days(s.source_id,f.today-CASE kind WHEN 'rising' THEN 14 ELSE 29 END,
    f.today+CASE kind WHEN 'rising' THEN 0 ELSE 1 END,cutoff,region,f.bindings,kind)
    d(utc_day,n,total,peak,quarters)
 ), peaks AS (
  SELECT source_id,max(peak) AS peak,round(sum(total)/sum(n),2) AS mean
  FROM observed WHERE kind='players' GROUP BY source_id
 ), daily AS MATERIALIZED (
  SELECT source_id,utc_day,total/n AS mean FROM observed
  WHERE kind='rising' AND n>=12 AND quarters=4
 ), paired AS (
 -- In a 14-day window each weekday occurs exactly twice. Only the later day can have a prior.
 SELECT source_id,mean,lag(mean) OVER (PARTITION BY source_id,extract(isodow FROM utc_day) ORDER BY utc_day) AS prior
 FROM daily
), pairs AS (
 SELECT source_id,avg(mean) AS recent,avg(prior) AS previous
 FROM paired WHERE prior IS NOT NULL GROUP BY source_id HAVING count(*)>=5
), growth AS MATERIALIZED (
 SELECT p.source_id,p.recent,p.previous,(p.recent-p.previous)/p.previous AS rate
 FROM pairs p WHERE p.previous>=5 AND p.recent>=10 AND p.recent-p.previous>=5
), measured AS (
 SELECT DISTINCT ON (s.work) s.work AS id,coalesce(g.rate,h.peak) AS score,g.recent-g.previous AS gain,
  CASE WHEN h.peak IS NOT NULL THEN jsonb_build_object('peak',h.peak,'average',h.mean)
   ELSE jsonb_build_object('previous',g.previous,'recent',g.recent,'growth',g.rate*100) END AS metrics,
  g.source_id AS trend_source
 FROM sources s LEFT JOIN peaks h ON h.source_id=s.source_id LEFT JOIN growth g ON g.source_id=s.source_id
 WHERE h.peak IS NOT NULL OR g.source_id IS NOT NULL
 ORDER BY s.work,s.preferred DESC NULLS LAST,s.external_key,s.source_id
), ranked AS (
 SELECT m.id,row_number() OVER (ORDER BY m.score DESC,m.gain DESC,m.id) AS position,
  m.metrics || CASE WHEN m.trend_source IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('trend',(
   SELECT jsonb_agg(d.mean ORDER BY i.n) FROM generate_series(1,7) i(n)
   LEFT JOIN daily d ON d.source_id=m.trend_source AND d.utc_day=f.today-8+i.n
  )) END AS metrics
 FROM measured m CROSS JOIN settings f
)
SELECT r.id,r.position,r.metrics FROM ranked r
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION player_chart(text,timestamptz,text);
DROP FUNCTION player_observation_days(uuid,date,date,timestamptz,text,text[],text);
DROP TRIGGER player_day_summary ON game_player_daily;
DROP FUNCTION summarize_player_day();
ALTER TABLE game_player_daily DROP COLUMN hourly_summary;
