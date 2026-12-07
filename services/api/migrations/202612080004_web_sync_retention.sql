-- +goose Up
ALTER TABLE harvest_v2_result_sync ADD COLUMN last_success_at timestamptz;
UPDATE harvest_v2_result_sync SET last_success_at=updated_at WHERE cursor<>'';

ALTER TABLE harvest_v2_result_gaps DROP CONSTRAINT harvest_v2_result_gaps_reason_check;
ALTER TABLE harvest_v2_result_gaps ADD CHECK (reason IN
 ('history_expired','registration_changed','position_invalid','confirmed_content_missing'));

CREATE INDEX harvest_v2_web_history_expiry ON harvest_v2_result_history (received_at,id) WHERE provider='web';

-- Discard only partial domain projections still identifiable by their exact provider result.
-- Earlier bitmap days cannot establish whether their underlying results were complete.
DELETE FROM site_web_v2_current w USING harvest_v2_result_current r
 WHERE r.provider='web' AND r.partial AND w.observation_id=r.id;
DELETE FROM site_web_v2_changes w USING harvest_v2_result_current r
 WHERE r.provider='web' AND r.partial AND w.observation_id=r.id;
UPDATE site_web_v2_coverage w SET last_result=NULL
 FROM harvest_v2_result_current r
 WHERE r.provider='web' AND r.partial AND w.last_result->>'observation_id'=r.id::text;
