-- +goose Up
CREATE TABLE site_web_v2_current (
 site_id uuid NOT NULL,
 address_id uuid NOT NULL,
 source_key text NOT NULL,
 section text NOT NULL,
 condition_key text NOT NULL,
 position bigint NOT NULL CHECK (position > 0),
 observation_id uuid NOT NULL,
 observed_at timestamptz NOT NULL,
 ruleset text NOT NULL,
 facts jsonb NOT NULL CHECK (jsonb_typeof(facts)='object'),
 PRIMARY KEY (address_id,source_key,section,condition_key)
);
CREATE INDEX site_web_v2_current_site ON site_web_v2_current(site_id,section,observed_at DESC);

CREATE TABLE site_web_v2_coverage (
 site_id uuid NOT NULL,
 address_id uuid NOT NULL,
 source_key text NOT NULL,
 capability text NOT NULL,
 scope_key text NOT NULL,
 month date NOT NULL,
 day_mask bigint NOT NULL CHECK (day_mask > 0),
 first_confirmed_at timestamptz NOT NULL,
 last_confirmed_at timestamptz NOT NULL,
 PRIMARY KEY (site_id,address_id,source_key,capability,scope_key,month)
);
CREATE INDEX site_web_v2_coverage_year ON site_web_v2_coverage(site_id,month);

CREATE TABLE site_web_v2_changes (
 id uuid PRIMARY KEY,
 site_id uuid NOT NULL,
 address_id uuid NOT NULL,
 address_from timestamptz NOT NULL,
 purpose text NOT NULL,
 source_key text NOT NULL,
 capability text NOT NULL,
 scope_key text NOT NULL,
 scope jsonb NOT NULL,
 fact_key text NOT NULL,
 event_kind text NOT NULL CHECK (event_kind IN ('baseline','change')),
 prior_value jsonb,
 value jsonb NOT NULL,
 ruleset text NOT NULL,
 prior_ruleset text NOT NULL,
 observation_id uuid NOT NULL,
 position bigint NOT NULL CHECK (position > 0),
 content_hash text NOT NULL CHECK (length(content_hash)=64),
 observed_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL,
 UNIQUE (address_id,source_key,capability,scope_key,fact_key,position)
);
CREATE INDEX site_web_v2_changes_time ON site_web_v2_changes(site_id,observed_at,id);

-- +goose Down
DROP TABLE site_web_v2_changes;
DROP TABLE site_web_v2_coverage;
DROP TABLE site_web_v2_current;
