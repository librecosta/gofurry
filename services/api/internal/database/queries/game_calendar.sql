-- name: GameCalendarReleases :many
WITH selected AS MATERIALIZED (
 SELECT g.id,g.public_id,g.slug,f.release_state,f.release,
  coalesce(f.release_day,(f.release->>'window_start')::date) AS window_start,
  coalesce(f.release_day,(f.release->>'window_end')::date) AS window_end
 FROM game_channel_public g
 CROSS JOIN LATERAL game_channel_facts(g.id,g.intake_display_source,
  CASE sqlc.arg(locale)::text WHEN 'zh' THEN 'zh-cn' ELSE 'en' END,sqlc.arg(country)::text,sqlc.arg(egress)::text)
  AS f(genres,systems,developers,release_state,release_day,release)
 WHERE f.release_state IN ('released','upcoming')
  AND (g.first_published_at IS NULL OR g.first_published_at <= transaction_timestamp())
  AND (NOT sqlc.arg(tba)::boolean OR g.public_id>sqlc.arg(after_id)::text)
), dated AS (
 SELECT *, coalesce(window_start<=window_end AND
  (release->>'precision' IN ('month','quarter','year') OR release->>'precision'='day' AND window_start=window_end), false) AS has_window
 FROM selected
), picked AS MATERIALIZED (
 SELECT * FROM dated
 WHERE CASE WHEN sqlc.arg(tba)::boolean THEN release_state='upcoming' AND NOT has_window
 ELSE has_window AND window_start<sqlc.arg(until_date)::date AND window_end>=sqlc.arg(from_date)::date END
 ORDER BY CASE WHEN NOT sqlc.arg(tba) THEN window_start END,public_id
 LIMIT CASE WHEN sqlc.arg(tba) THEN 31 ELSE NULL END
)
SELECT public_id,slug,release_state::text AS release_state,release::jsonb AS release,
 game_published_text(id) AS localizations,
 CASE WHEN NOT sqlc.arg(overview)::boolean OR release->>'precision'<>'day' THEN game_public_cover(id,sqlc.arg(locale)) END::jsonb AS cover
FROM picked ORDER BY CASE WHEN NOT sqlc.arg(tba) THEN window_start END,public_id;
