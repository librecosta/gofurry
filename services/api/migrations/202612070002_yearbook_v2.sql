-- +goose Up
CREATE TABLE site_address_periods (
 address_id uuid NOT NULL REFERENCES site_addresses(id),
 kind text NOT NULL CHECK (kind IN ('primary','alternate')),
 effective_from timestamptz NOT NULL,
 effective_until timestamptz CHECK (effective_until >= effective_from),
 PRIMARY KEY (address_id,effective_from)
);
CREATE UNIQUE INDEX site_address_periods_open ON site_address_periods(address_id) WHERE effective_until IS NULL;

-- The legacy origin binding records a role and its actual interval. An
-- inactive address without such history supplies no known retirement date.
INSERT INTO site_address_periods (address_id,kind,effective_from,effective_until)
SELECT DISTINCT ON (b.address_id,b.effective_from) b.address_id,b.purpose,b.effective_from,b.effective_until
FROM collection_bindings b JOIN site_addresses a ON a.id=b.address_id
WHERE b.resource_type='origin' AND b.purpose IN ('primary','alternate')
 AND (b.effective_until IS NOT NULL OR (a.active AND a.kind=b.purpose))
ORDER BY b.address_id,b.effective_from,b.effective_until DESC NULLS FIRST;

INSERT INTO site_address_periods (address_id,kind,effective_from)
SELECT a.id,a.kind,coalesce(
 (SELECT max(p.effective_until) FROM site_address_periods p WHERE p.address_id=a.id),
 uuid_extract_timestamp(a.id),s.created_at)
FROM site_addresses a JOIN sites s ON s.id=a.site_id
WHERE a.active AND NOT EXISTS (
 SELECT 1 FROM site_address_periods p WHERE p.address_id=a.id AND p.effective_until IS NULL
);

-- +goose StatementBegin
CREATE FUNCTION track_site_address_period() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE at_time timestamptz := transaction_timestamp();
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.active=NEW.active AND OLD.kind=NEW.kind THEN RETURN NEW; END IF;
  UPDATE site_address_periods SET effective_until=at_time
  WHERE address_id=NEW.id AND effective_until IS NULL;
 END IF;
 IF NEW.active THEN
  INSERT INTO site_address_periods (address_id,kind,effective_from)
  VALUES (NEW.id,NEW.kind,at_time)
  ON CONFLICT (address_id,effective_from) DO UPDATE SET kind=excluded.kind,effective_until=NULL;
 END IF;
 RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER site_address_period AFTER INSERT OR UPDATE OF active,kind ON site_addresses
FOR EACH ROW EXECUTE FUNCTION track_site_address_period();

ALTER TABLE site_web_v2_coverage ADD COLUMN last_result jsonb;
ALTER TABLE site_web_v2_changes DROP CONSTRAINT site_web_v2_changes_event_kind_check;
ALTER TABLE site_web_v2_changes ADD CHECK (event_kind IN ('baseline','change','withdrawn'));

-- HTTP and HTML can share a condition. Track their confirmations independently.
UPDATE site_web_v2_changes
SET scope_key=encode(sha256(convert_to(scope_key || ':' || (scope#>>'{dimensions,section}'),'UTF8')),'hex')
WHERE scope#>>'{dimensions,section}' IN ('http','html','dns','tls','rdap');

-- Preserve historical coverage and explicit fact observations with their
-- original binding and provenance. Coverage-only confirmations carry no
-- payload and cannot advance a fact's last-confirmed timestamp.
WITH legacy AS (
 SELECT d.site_id,b.address_id,s.external_key,d.capability,d.scope_key,b.id AS binding_id,
  date_trunc('month',d.utc_day::timestamp)::date AS month,
  1::bigint<<(extract(day FROM d.utc_day)::integer-1) AS day_mask,
  d.confirmed_at AS first_confirmed_at,d.confirmed_at AS last_confirmed_at
 FROM site_daily_coverage d
 JOIN collection_bindings b ON b.id=d.binding_id AND b.site_id=d.site_id AND b.source_id=d.source_id
 JOIN collection_sources s ON s.id=b.source_id AND s.provider='web'
 WHERE d.output_schema=1 AND s.target_id IS NOT NULL AND d.confirmed_at>=b.effective_from
  AND (b.effective_until IS NULL OR d.confirmed_at<b.effective_until)
 UNION ALL
 SELECT m.site_id,b.address_id,m.source_key,m.capability,m.scope_key,b.id,m.month,m.day_mask,
  m.first_confirmed_at,m.last_confirmed_at
 FROM site_monthly_coverage m JOIN collection_bindings b ON b.id=m.binding_id AND b.site_id=m.site_id
 WHERE m.output_schema=1
)
INSERT INTO site_web_v2_coverage (site_id,address_id,source_key,capability,scope_key,month,day_mask,first_confirmed_at,last_confirmed_at)
SELECT site_id,address_id,external_key,capability,
 encode(sha256(convert_to(binding_id::text || scope_key,'UTF8')),'hex'),month,
 bit_or(day_mask),min(first_confirmed_at),max(last_confirmed_at)
FROM legacy WHERE capability IN ('web.http','web.dns','web.tls','web.rdap')
GROUP BY site_id,address_id,external_key,capability,binding_id,scope_key,month
ON CONFLICT DO NOTHING;

INSERT INTO site_web_v2_changes
(id,site_id,address_id,address_from,purpose,source_key,capability,scope_key,scope,fact_key,event_kind,
 prior_value,value,ruleset,prior_ruleset,observation_id,position,content_hash,observed_at,received_at)
SELECT e.id,e.site_id,b.address_id,
 coalesce((SELECT p.effective_from FROM site_address_periods p WHERE p.address_id=b.address_id
  AND p.effective_from<=e.source_observed_at AND (p.effective_until IS NULL OR e.source_observed_at<p.effective_until)
  ORDER BY p.effective_from DESC LIMIT 1),b.effective_from),
 CASE WHEN b.purpose='domain' THEN a.kind ELSE b.purpose END,s.external_key,e.capability,
 encode(sha256(convert_to(b.id::text || e.scope_key,'UTF8')),'hex'),e.scope,e.fact_key,e.event_kind,
 e.prior_value,coalesce(e.value,'null'::jsonb),coalesce(e.ruleset,''),coalesce(e.prior_ruleset,''),
 coalesce(e.source_observation_id,e.id),greatest(e.position,1),coalesce(nullif(e.content_hash,''),repeat('0',64)),
 e.source_observed_at,e.received_at
FROM site_evidence_changes e
JOIN collection_bindings b ON b.id=e.binding_id AND b.site_id=e.site_id
JOIN site_addresses a ON a.id=b.address_id
JOIN collection_sources s ON s.id=b.source_id AND s.provider='web'
WHERE e.output_schema=1 AND s.target_id=e.target_id AND e.source_observed_at>=b.effective_from
 AND (b.effective_until IS NULL OR e.source_observed_at<b.effective_until)
 AND e.capability IN ('web.http','web.dns','web.tls','web.rdap')
ON CONFLICT DO NOTHING;

-- The cached V2 body and its matching normalized Current row are exact
-- confirmations. Earlier bitmap days alone cannot recover their payload.
INSERT INTO site_web_v2_coverage
(site_id,address_id,source_key,capability,scope_key,month,day_mask,first_confirmed_at,last_confirmed_at,last_result)
SELECT w.site_id,w.address_id,w.source_key,CASE WHEN w.section='html' THEN 'web.http' ELSE 'web.' || w.section END,
 encode(sha256(convert_to(encode(sha256(convert_to(w.address_id::text,'UTF8') || decode('00','hex')
  || convert_to(w.condition_key,'UTF8')),'hex') || ':' || w.section,'UTF8')),'hex'),
 date_trunc('month',w.observed_at AT TIME ZONE 'UTC')::date,
 1::bigint<<(extract(day FROM w.observed_at AT TIME ZONE 'UTC')::integer-1),w.observed_at,w.observed_at,
 jsonb_build_object(
 'observed_at',w.observed_at,'received_at',r.received_at,'position',w.position,
 'scope',jsonb_build_object('egress_region',r.egress_region,'dimensions',w.condition_key::jsonb || jsonb_build_object('section',w.section)),
 'ruleset',w.ruleset,'content_hash',r.content_hash,'observation_id',w.observation_id,'facts',w.facts)
FROM site_web_v2_current w JOIN harvest_v2_result_current r ON r.provider='web'
 AND (r.source_key,r.section,r.condition_key,r.position,r.observed_at)=(w.source_key,w.section,w.condition_key,w.position,w.observed_at)
WHERE EXISTS (
 SELECT 1 FROM site_address_periods p WHERE p.address_id=w.address_id AND w.observed_at>=p.effective_from
  AND (p.effective_until IS NULL OR w.observed_at<p.effective_until)
)
ON CONFLICT DO NOTHING;

-- +goose Down
DELETE FROM site_web_v2_changes WHERE id IN (SELECT id FROM site_evidence_changes) OR event_kind='withdrawn';
DELETE FROM site_web_v2_coverage c WHERE EXISTS (
 SELECT 1 FROM collection_bindings b JOIN (
  SELECT binding_id,scope_key FROM site_daily_coverage UNION SELECT binding_id,scope_key FROM site_monthly_coverage
 ) l ON l.binding_id=b.id
 WHERE c.address_id=b.address_id AND c.scope_key=encode(sha256(convert_to(b.id::text || l.scope_key,'UTF8')),'hex')
);
ALTER TABLE site_web_v2_changes DROP CONSTRAINT site_web_v2_changes_event_kind_check;
ALTER TABLE site_web_v2_changes ADD CHECK (event_kind IN ('baseline','change'));
ALTER TABLE site_web_v2_coverage DROP COLUMN last_result;
DROP TRIGGER site_address_period ON site_addresses;
DROP FUNCTION track_site_address_period();
DROP TABLE site_address_periods;
