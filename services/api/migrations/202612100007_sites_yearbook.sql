-- +goose Up
-- The channel overview and detailed chapters read the same attributed evidence.
-- +goose StatementBegin
CREATE FUNCTION site_channel_yearbook_coverage(from_day date, until_day date)
RETURNS TABLE(site_id uuid,address_id uuid,address_from timestamptz,source_key text,capability text,
 scope_key text,month date,mask bigint,last_confirmed_at timestamptz,last_result jsonb)
LANGUAGE sql STABLE AS $$
 SELECT c.site_id,c.address_id,c.address_from,c.source_key,c.capability,c.scope_key,c.month,
  c.day_mask & ((1::bigint << (d.last_day-c.month+1))-1) & ~((1::bigint << (d.first_day-c.month))-1),
  c.last_confirmed_at,c.last_result
 FROM site_web_v2_coverage c JOIN site_public_navigation s ON s.id=c.site_id
 JOIN site_addresses a ON (a.id,a.site_id)=(c.address_id,c.site_id)
 LEFT JOIN site_address_periods p ON (p.address_id,p.effective_from)=(c.address_id,c.address_from)
 CROSS JOIN LATERAL (
  SELECT greatest(c.month,from_day,(p.effective_from AT TIME ZONE 'UTC')::date),
   least((c.month+interval '1 month')::date-1,until_day-1,(transaction_timestamp() AT TIME ZONE 'UTC')::date,
    ((p.effective_until-interval '1 microsecond') AT TIME ZONE 'UTC')::date)
 ) d(first_day,last_day)
 WHERE c.month>=date_trunc('month',from_day::timestamp)::date AND c.month<until_day
  AND (c.address_from IS NULL OR p.address_id IS NOT NULL)
  AND c.first_confirmed_at<=transaction_timestamp() AND d.first_day<=d.last_day
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION site_channel_yearbook_events(from_day date,until_day date)
RETURNS TABLE(site_id uuid,id uuid,event_at timestamptz,category text,kind text,
 before_value jsonb,after_value jsonb,effective_on date,confirmed_at timestamptz,egress text,detail text)
LANGUAGE sql STABLE AS $$
 WITH bounds AS (
  SELECT from_day::timestamp AT TIME ZONE 'UTC' AS first_at,until_day::timestamp AT TIME ZONE 'UTC' AS until_at,
   (transaction_timestamp() AT TIME ZONE 'UTC')::date AS today
 ), visible AS MATERIALIZED (SELECT s.id FROM site_public_navigation s), addresses AS (
  SELECT a.site_id,a.id,a.url,p.effective_from,
   lag(a.url) OVER (PARTITION BY a.site_id ORDER BY p.effective_from,a.id) AS prior_url
  FROM visible v JOIN site_addresses a ON a.site_id=v.id
  JOIN site_address_periods p ON p.address_id=a.id AND p.kind='primary' CROSS JOIN bounds b
  WHERE p.effective_from<b.until_at AND p.effective_from<=transaction_timestamp()
   AND (p.effective_until IS NULL OR p.effective_until>p.effective_from)
 )
 SELECT h.site_id,h.id,coalesce(h.effective_on::timestamp AT TIME ZONE 'UTC',h.confirmed_at),
  'operating',h.operating_status,to_jsonb(h.previous_status),to_jsonb(h.operating_status),h.effective_on,h.confirmed_at,NULL,NULL
 FROM site_operating_history h JOIN visible v ON v.id=h.site_id CROSS JOIN bounds b
 WHERE h.confirmed_at<=transaction_timestamp()
  AND coalesce(h.effective_on,(h.confirmed_at AT TIME ZONE 'UTC')::date)>=from_day
  AND coalesce(h.effective_on,(h.confirmed_at AT TIME ZONE 'UTC')::date)<until_day
  AND coalesce(h.effective_on,b.today)<=b.today
 UNION ALL
 SELECT a.site_id,a.id,a.effective_from,'address','primary',to_jsonb(a.prior_url),to_jsonb(a.url),NULL,NULL,NULL,NULL
 FROM addresses a,bounds b WHERE a.effective_from>=b.first_at AND a.url<>a.prior_url
 UNION ALL
 SELECT c.site_id,c.id,c.observed_at,'technical',c.fact_key,c.prior_value,c.value,NULL,NULL,
  nullif(c.scope->>'egress_region',''),nullif(c.scope#>>'{dimensions,rrtype}','')
 FROM site_web_v2_changes c JOIN visible v ON v.id=c.site_id
 JOIN site_addresses a ON (a.id,a.site_id)=(c.address_id,c.site_id)
 JOIN site_address_periods p ON (p.address_id,p.effective_from)=(c.address_id,c.address_from)
 CROSS JOIN bounds b
 WHERE c.event_kind='change' AND c.prior_value<>c.value
  AND c.observed_at>=b.first_at AND c.observed_at<b.until_at AND c.observed_at<=transaction_timestamp()
  AND c.observed_at>=p.effective_from AND (p.effective_until IS NULL OR c.observed_at<p.effective_until)
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION site_channel_yearbook_editions(last_year integer)
RETURNS TABLE(site_id uuid,year integer,edition text,released_at timestamptz)
LANGUAGE sql STABLE AS $$
 SELECT e.site_id,e.year,e.edition,coalesce(e.published_at,e.updated_at)
 FROM site_yearbook_editions e JOIN site_public_navigation s ON (s.id,s.public_id)=(e.site_id,e.public_id)
 WHERE e.year BETWEEN 2000 AND least(9998,extract(year FROM transaction_timestamp() AT TIME ZONE 'UTC')::integer)
  AND (e.edition='current' OR e.year<=last_year)
  AND coalesce(e.published_at,e.updated_at)<=transaction_timestamp()
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION site_channel_yearbook_editions(integer);
DROP FUNCTION site_channel_yearbook_events(date,date);
DROP FUNCTION site_channel_yearbook_coverage(date,date);
