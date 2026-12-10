-- +goose Up
-- These reads share the overview's eligibility with the detailed Games Yearbook sections.
-- +goose StatementBegin
CREATE FUNCTION game_yearbook_releases(exit_region text)
RETURNS TABLE(game_id uuid, day_start date, day_end date, date_precision text) LANGUAGE sql STABLE AS $$
 SELECT w.game_id,w.day_start,w.day_end,w.date_precision
 FROM (
  SELECT g.id AS game_id,coalesce(f.release_day,(f.release->>'window_start')::date) AS day_start,
   coalesce(f.release_day,(f.release->>'window_end')::date) AS day_end,f.release->>'precision' AS date_precision
  FROM game_channel_public g
  CROSS JOIN LATERAL game_channel_facts(g.id,g.intake_display_source,'en','us',exit_region) f
  WHERE f.release_state='released' AND (f.release->>'early_access') IS DISTINCT FROM 'true'
   AND (f.release->>'observed_at')::timestamptz<=transaction_timestamp()
 ) w
 WHERE w.day_start<=(transaction_timestamp() AT TIME ZONE 'UTC')::date
  AND w.day_end>=w.day_start AND extract(year FROM w.day_start)=extract(year FROM w.day_end)
  AND (w.date_precision IN ('quarter','year') OR w.date_precision IN ('day','month')
   AND date_trunc('month',w.day_start)=date_trunc('month',w.day_end))
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_yearbook_changes(exit_region text, from_day date, until_day date)
RETURNS TABLE(game_id uuid, id uuid, day date, code text, market text, currency text,
 observed_at timestamptz, previous_observed_at timestamptz, before_value jsonb, after_value jsonb)
LANGUAGE sql STABLE AS $$
 SELECT DISTINCT ON (g.id,e.binding_id,e.day,e.code,e.market,e.currency)
  g.id,e.id,e.day,e.code,e.market,e.currency,e.observed_at,e.previous_observed_at,e.before_value,e.after_value
 FROM steam_game_changes e JOIN collection_bindings b ON b.id=e.binding_id
 JOIN game_channel_public g ON g.id=b.game_id JOIN collection_sources s ON s.id=b.source_id
 WHERE e.day>=from_day AND e.day<until_day AND e.observed_at<=transaction_timestamp()
  AND (e.currency<>'' OR (e.market,e.locale)=('us','en'))
  AND (e.egress=exit_region OR (s.namespace,s.provider)=('harvest-v2','steam'))
 ORDER BY g.id,e.binding_id,e.day,e.code,e.market,e.currency,
  (e.previous_observed_at IS NOT NULL) DESC,e.observed_at DESC,e.id
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION game_yearbook_announcements(exit_region text)
RETURNS TABLE(game_id uuid, app_id text, gid text, article_id uuid, published_at timestamptz,
 language integer, observed_at timestamptz, title text, url text)
LANGUAGE sql STABLE AS $$
 SELECT g.id,s.external_key,e.announcement_gid,e.id,e.published_at,e.language,e.observed_at,e.headline,e.metadata->>'url'
 FROM game_channel_public g
 JOIN game_sources s ON s.game_id=g.id AND s.active AND s.platform_code='steam' AND NOT s.demo
 JOIN game_steam_events e ON e.game_source_id=s.id
 WHERE e.eligible AND NOT e.hidden AND e.language IN (0,6) AND e.published_at<=transaction_timestamp()
  AND coalesce(e.metadata->>'url','')<>'' AND (e.namespace='harvest-v2' OR e.egress_region=exit_region)
  AND EXISTS (SELECT 1 FROM game_steam_event_versions v WHERE (v.event_id,v.body_hash)=(e.id,e.body_hash))
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION game_yearbook_announcements(text);
DROP FUNCTION game_yearbook_changes(text,date,date);
DROP FUNCTION game_yearbook_releases(text);
