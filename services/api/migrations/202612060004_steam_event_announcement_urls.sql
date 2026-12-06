-- +goose Up
-- Replace only the known synthetic URL. Preserve event identity, editorial state,
-- body versions, and any upstream links already stored by the collector.
UPDATE game_steam_events e
SET metadata = jsonb_set(e.metadata, '{url}', to_jsonb(
 CASE WHEN e.event_gid='0' THEN
  'https://steamcommunity.com/games/'||s.external_key||'/announcements/detail/'||e.announcement_gid
 ELSE 'https://store.steampowered.com/news/app/'||s.external_key||'/view/'||e.event_gid END
))
FROM game_sources s
WHERE s.id=e.game_source_id AND s.platform_code='steam'
 AND e.metadata->>'url'='https://store.steampowered.com/news/app/'||s.external_key||'/view/'||e.announcement_gid;
