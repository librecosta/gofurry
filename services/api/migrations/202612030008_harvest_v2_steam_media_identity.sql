-- +goose Up
-- Existing V2 media keys are referenced by durable Steam asset versions.
-- Distinguish rich details without changing those media identities.
UPDATE game_source_media
SET scope_key=encode(sha256(convert_to('rich_details:'||scope_key,'UTF8')),'hex'),
    ruleset='gofurry-steam-rich-3'
WHERE namespace='harvest-v2' AND capability='steam.details' AND output_schema=3
 AND payload->>'tier'='observed_storefront' AND payload ? 'source_url';

UPDATE game_source_media SET ruleset='gofurry-steam-media-2'
WHERE namespace='harvest-v2' AND capability='steam.details' AND output_schema=3
 AND payload ? 'images' AND payload ? 'screenshots' AND payload ? 'movies' AND payload ? 'truncated';

ALTER TABLE game_source_media ADD CONSTRAINT game_steam_v2_details_projection_type CHECK (
 namespace<>'harvest-v2' OR capability<>'steam.details' OR payload IS NULL
 OR (ruleset='gofurry-steam-media-2' AND payload ? 'images' AND payload ? 'screenshots'
  AND payload ? 'movies' AND payload ? 'truncated')
 OR (ruleset='gofurry-steam-rich-3' AND payload ? 'source_url'
  AND coalesce(payload->>'tier','')='observed_storefront'));

-- A colliding row could retain just one payload. Reload authoritative
-- current Steam results at their observed times to materialize both sections.
DELETE FROM harvest_v2_result_stage WHERE provider='steam';
UPDATE harvest_v2_result_sync
SET cursor='',snapshot_page='',snapshot_cursor='',snapshot_position=0,snapshot_members=0
WHERE provider='steam';

-- +goose Down
DO $$ BEGIN RAISE EXCEPTION 'Harvest V2 media identities require a forward repair or a verified restore'; END $$;
