-- +goose Up
LOCK TABLE advertising_campaigns, advertising_days IN ACCESS EXCLUSIVE MODE;

-- +goose StatementBegin
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM advertising_campaigns WHERE NOT 'INTL'=ANY(regions)) OR
    EXISTS (SELECT 1 FROM advertising_days WHERE region<>'INTL') THEN
  RAISE EXCEPTION 'Review domestic-only campaigns and non-international statistics before removing advertising targeting';
 END IF;
END
$$;
-- +goose StatementEnd

-- Retain the original targeting and attributed totals for reconciliation.
CREATE TABLE advertising_campaign_region_history AS
 SELECT id AS campaign_id, revision, regions FROM advertising_campaigns;
ALTER TABLE advertising_campaign_region_history ADD PRIMARY KEY (campaign_id);

CREATE TABLE advertising_day_region_history AS
 SELECT campaign_id, creative_id, placement, region, utc_day, impressions, clicks FROM advertising_days;
ALTER TABLE advertising_day_region_history ADD PRIMARY KEY (campaign_id,creative_id,placement,region,utc_day);

DROP VIEW advertising_live;
ALTER TABLE advertising_days DROP CONSTRAINT advertising_days_pkey, DROP COLUMN region;
ALTER TABLE advertising_days ADD PRIMARY KEY (campaign_id,creative_id,placement,utc_day);
ALTER TABLE advertising_campaigns DROP COLUMN regions;

CREATE VIEW advertising_live AS
SELECT c.campaign_id,c.id AS creative_id,c.locale,c.format,c.title,c.summary,c.target,
 c.object_key,p.still_key,a.placements,g.public_id AS game_public_id,
 (a.game_id IS NOT NULL) AS game_linked,
 coalesce((SELECT showcase_eligible FROM games WHERE id=g.id),false) AS game_eligible
FROM advertising_campaigns a JOIN advertising_creatives c ON c.campaign_id=a.id AND c.campaign_revision=a.revision
LEFT JOIN promotion_images p ON p.object_key=c.object_key
LEFT JOIN game_channel_public g ON g.id=a.game_id
WHERE a.enabled AND statement_timestamp()>=a.starts_at AND statement_timestamp()<a.ends_at
 AND (a.game_id IS NULL OR g.id IS NOT NULL);

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Restore a verified backup to reverse the advertising data migration'; END $$;
-- +goose StatementEnd
