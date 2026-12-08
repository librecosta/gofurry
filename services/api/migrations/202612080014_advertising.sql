-- +goose Up
CREATE TABLE promotion_images (
 object_key text PRIMARY KEY CHECK (object_key ~ '^promotions/images/[a-f0-9]{64}[.](webp|png|jpg|avif|gif)$'),
 owner_token uuid NOT NULL DEFAULT uuidv7(),
 width integer NOT NULL CHECK (width > 0),
 height integer NOT NULL CHECK (height > 0),
 still_key text REFERENCES promotion_images (object_key),
 ready boolean NOT NULL DEFAULT false
);

CREATE TABLE advertising_campaigns (
 id uuid PRIMARY KEY,
 revision bigint NOT NULL DEFAULT 1,
 name text NOT NULL,
 enabled boolean NOT NULL,
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
 regions text[] NOT NULL CHECK (cardinality(regions) BETWEEN 1 AND 2 AND regions <@ ARRAY['CN','INTL']),
 placements text[] NOT NULL CHECK (cardinality(placements) > 0),
 game_id uuid REFERENCES games(id),
 updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE advertising_creatives (
 id uuid PRIMARY KEY,
 campaign_id uuid NOT NULL REFERENCES advertising_campaigns(id),
 campaign_revision bigint NOT NULL,
 locale text NOT NULL CHECK (locale IN ('en','zh','und')),
 format text NOT NULL CHECK (format IN ('portrait','compact','wide','content')),
 object_key text REFERENCES promotion_images(object_key),
 title text NOT NULL,
 summary text NOT NULL,
 target text NOT NULL,
 UNIQUE (campaign_id,campaign_revision,locale,format),
 UNIQUE (id,campaign_id),
 CHECK (object_key IS NOT NULL OR format='content')
);

CREATE TABLE advertising_days (
 campaign_id uuid NOT NULL,
 creative_id uuid NOT NULL,
 placement text NOT NULL,
 region text NOT NULL CHECK (region IN ('CN','INTL')),
 utc_day date NOT NULL,
 impressions bigint NOT NULL CHECK (impressions >= 0),
 clicks bigint NOT NULL CHECK (clicks >= 0),
 PRIMARY KEY (campaign_id,creative_id,placement,region,utc_day),
 FOREIGN KEY (creative_id,campaign_id) REFERENCES advertising_creatives(id,campaign_id)
);

CREATE INDEX advertising_days_range ON advertising_days (utc_day);
CREATE INDEX advertising_creatives_assets ON advertising_creatives (object_key) WHERE object_key IS NOT NULL;

CREATE VIEW advertising_live AS
SELECT c.campaign_id,c.id AS creative_id,c.locale,c.format,c.title,c.summary,c.target,
 c.object_key,p.still_key,a.placements,a.regions,g.public_id AS game_public_id,
 (a.game_id IS NOT NULL) AS game_linked,
 (g.id IS NOT NULL AND g.published_information->>'showcase_eligible'='true') AS game_eligible
FROM advertising_campaigns a JOIN advertising_creatives c ON c.campaign_id=a.id AND c.campaign_revision=a.revision
LEFT JOIN promotion_images p ON p.object_key=c.object_key
LEFT JOIN game_channel_public g ON g.id=a.game_id
WHERE a.enabled AND statement_timestamp() >= a.starts_at AND statement_timestamp() < a.ends_at
 AND (a.game_id IS NULL OR g.id IS NOT NULL);

-- +goose Down
DROP VIEW advertising_live;
DROP TABLE advertising_days,advertising_creatives,advertising_campaigns,promotion_images;
