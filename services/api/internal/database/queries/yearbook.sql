-- name: YearbookCoverage :many
SELECT c.address_id,c.source_key,c.capability,c.scope_key,c.month,c.day_mask,
 coalesce(c.last_result#>>'{scope,egress_region}','')::text AS egress_region
FROM site_web_v2_coverage c
WHERE c.site_id=sqlc.arg(site_id) AND c.month>=sqlc.arg(from_day)::date AND c.month<sqlc.arg(until_day)::date
ORDER BY c.month,c.address_id,c.source_key,c.capability,c.scope_key LIMIT 4097;

-- name: YearbookFacts :many
WITH observed AS (
 SELECT e.*,p.effective_from,p.effective_until,
  min(e.observed_at) FILTER (WHERE e.event_kind<>'withdrawn') OVER
    (PARTITION BY e.address_id,p.effective_from,e.source_key,e.capability,e.scope_key,e.fact_key)::timestamptz AS first_seen,
  row_number() OVER (
    PARTITION BY e.address_id,p.effective_from,e.source_key,e.capability,e.scope_key,e.fact_key,e.observed_at<sqlc.arg(from_time)
    ORDER BY e.observed_at DESC,e.position DESC,e.id DESC
  ) AS recency
 FROM site_web_v2_changes e
 JOIN site_address_periods p ON p.address_id=e.address_id AND e.observed_at>=p.effective_from
  AND (p.effective_until IS NULL OR e.observed_at<p.effective_until)
 WHERE e.site_id=sqlc.arg(site_id) AND e.observed_at<sqlc.arg(until_time)
  AND e.received_at<=sqlc.arg(input_as_of)
  AND (e.observed_at>=sqlc.arg(from_time) OR p.effective_until IS NULL OR p.effective_until>=sqlc.arg(until_time))
)
SELECT id,address_id,source_key,capability,scope_key,scope,fact_key,event_kind,prior_value,value,ruleset,prior_ruleset,
 observation_id,position,content_hash,observed_at,first_seen,effective_from,effective_until
FROM observed WHERE observed_at>=sqlc.arg(from_time) OR recency=1
ORDER BY observed_at,position,id LIMIT 4097;

-- name: YearbookConfirmations :many
SELECT DISTINCT ON (c.address_id,c.source_key,c.capability,c.scope_key)
 c.address_id,c.source_key,c.capability,c.scope_key,c.last_result,p.effective_from
FROM site_web_v2_coverage c
JOIN site_address_periods p ON p.address_id=c.address_id
 AND p.effective_from=c.address_from
 AND (p.effective_until IS NULL OR p.effective_until>=sqlc.arg(until_time)::timestamptz)
 AND (c.last_result->>'observed_at')::timestamptz>=p.effective_from
 AND (p.effective_until IS NULL OR (c.last_result->>'observed_at')::timestamptz<p.effective_until)
WHERE c.site_id=sqlc.arg(site_id) AND c.month<sqlc.arg(until_day)::date AND c.last_result IS NOT NULL
 AND (c.last_result->>'observed_at')::timestamptz<sqlc.arg(until_time)::timestamptz
 AND (c.last_result->>'received_at')::timestamptz<=sqlc.arg(input_as_of)::timestamptz
ORDER BY c.address_id,c.source_key,c.capability,c.scope_key,c.month DESC LIMIT 4097;

-- name: YearbookPrimaryChanges :many
WITH ordered AS (
 SELECT a.url,p.effective_from,
  lag(a.url) OVER (ORDER BY p.effective_from,a.id) AS prior_url
 FROM site_addresses a JOIN site_address_periods p ON p.address_id=a.id AND p.kind='primary'
 WHERE a.site_id=sqlc.arg(site_id) AND p.effective_from<sqlc.arg(until_time)
  AND (p.effective_until IS NULL OR p.effective_until>p.effective_from)
)
SELECT url,coalesce(prior_url,'')::text AS prior_url,effective_from FROM ordered
WHERE effective_from>=sqlc.arg(from_time) AND prior_url IS NOT NULL
ORDER BY effective_from,url LIMIT 4097;

-- name: YearbookCandidates :many
WITH recorded AS (
 SELECT DISTINCT v.site_id,extract(year FROM v.month)::integer AS year
 FROM site_web_v2_coverage v WHERE v.month>=make_date(sqlc.arg(first_year)::integer,1,1)
 AND v.month<make_date(sqlc.arg(last_year)::integer+1,1,1)
)
SELECT s.public_id,r.year FROM recorded r
JOIN site_public_history s ON s.id=r.site_id AND s.status='published'
LEFT JOIN site_yearbooks y ON y.site_id=r.site_id AND y.year=r.year
WHERE NOT sqlc.arg(automatic)::boolean OR (y.published_revision IS NULL AND y.status IS DISTINCT FROM 'hidden'
 AND (y.checked_at IS NULL OR y.checked_at<sqlc.arg(recheck_before)::timestamptz))
ORDER BY y.checked_at NULLS FIRST,r.year,s.public_id LIMIT sqlc.arg(batch_size);

-- name: LockYearbookSite :one
SELECT * FROM sites WHERE public_id=$1 FOR UPDATE;

-- name: FindYearbookSite :one
SELECT * FROM sites WHERE public_id=$1;

-- name: YearbookSiteNames :many
SELECT locale,name FROM site_localizations WHERE site_id=$1 ORDER BY locale;

-- name: YearbookHead :one
SELECT * FROM site_yearbooks WHERE site_id=$1 AND year=$2;

-- name: RecordYearbookCheck :exec
INSERT INTO site_yearbooks (site_id,year,public_id,stored_slug,checked_at) VALUES ($1,$2,$3,$4,$5)
ON CONFLICT (site_id,year) DO UPDATE SET checked_at=excluded.checked_at,stored_slug=excluded.stored_slug;

-- name: YearbookRevision :one
SELECT * FROM site_yearbook_revisions WHERE site_id=$1 AND year=$2 AND revision=$3;

-- name: AddYearbookRevision :exec
INSERT INTO site_yearbook_revisions (site_id,year,revision,digest,algorithm,document,input_as_of,generated_at)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8);

-- name: AdvanceYearbookRevision :exec
UPDATE site_yearbooks SET latest_revision=$3 WHERE site_id=$1 AND year=$2;

-- name: PublishYearbookRevision :execrows
WITH selected AS (
 UPDATE site_yearbook_revisions AS r SET first_published_at=coalesce(r.first_published_at,sqlc.arg(published_at)::timestamptz)
 WHERE r.site_id=sqlc.arg(site_id) AND r.year=sqlc.arg(year) AND r.revision=sqlc.arg(revision) AND r.digest=sqlc.arg(digest)
 RETURNING r.site_id,r.year,r.revision,r.digest
)
UPDATE site_yearbooks y SET status='published',published_revision=s.revision,published_digest=s.digest,published_at=sqlc.arg(published_at)
FROM selected s WHERE y.site_id=s.site_id AND y.year=s.year AND y.latest_revision=s.revision;

-- name: HideYearbook :execrows
UPDATE site_yearbooks SET status='hidden',checked_at=$3 WHERE public_id=$1 AND year=$2 AND published_revision IS NOT NULL;

-- name: PublishedYearbook :one
SELECT y.public_id,coalesce(s.slug,y.stored_slug)::text AS slug,y.year,r.revision,r.document,r.digest,y.published_at,
 coalesce(s.status='published',false)::boolean AS site_available,
 coalesce((SELECT jsonb_agg(jsonb_build_object('locale',l.locale,'name',l.name) ORDER BY l.locale)
  FROM site_localizations l WHERE l.site_id=s.id),'[]'::jsonb)::jsonb AS current_names
FROM site_yearbooks y JOIN site_public_history s ON s.id=y.site_id AND s.public_id=y.public_id
JOIN site_yearbook_revisions r ON r.site_id=y.site_id AND r.year=y.year AND r.revision=y.published_revision AND r.digest=y.published_digest
WHERE y.public_id=sqlc.arg(public_id) AND y.year=sqlc.arg(year) AND y.status='published'
 AND y.year<=sqlc.arg(last_year);

-- name: PublishedYearbookList :many
SELECT y.year FROM site_yearbooks y
JOIN site_yearbook_revisions r ON r.site_id=y.site_id AND r.year=y.year AND r.revision=y.published_revision AND r.digest=y.published_digest
WHERE y.site_id=sqlc.arg(site_id) AND y.public_id=sqlc.arg(public_id) AND y.status='published' AND y.year<=sqlc.arg(last_year)
ORDER BY y.year DESC LIMIT 64;

-- name: PublicYearbookSite :one
SELECT id FROM site_public_history WHERE public_id=$1;

-- name: ManagementSiteYearbooks :many
SELECT year FROM site_yearbooks WHERE public_id=$1 AND status='published' AND published_revision IS NOT NULL
ORDER BY year DESC LIMIT 64;

-- name: AuditYearbookReferences :many
SELECT 'binding_ownership'::text AS kind,count(*)::bigint AS mismatches FROM collection_bindings b
 LEFT JOIN collection_sources s ON s.id=b.source_id AND s.resource_type=b.resource_type
 LEFT JOIN site_addresses a ON a.id=b.address_id AND a.site_id=b.site_id
 LEFT JOIN game_sources g ON g.id=b.game_source_id AND g.game_id=b.game_id AND g.platform_code='steam'
 WHERE s.id IS NULL OR (b.site_id IS NOT NULL AND a.id IS NULL) OR (b.game_id IS NOT NULL AND g.id IS NULL)
UNION ALL SELECT 'plan_membership',count(*) FROM collection_plan_bindings m
 LEFT JOIN collection_plans p ON p.id=m.plan_id AND p.source_id=m.source_id
 LEFT JOIN collection_bindings b ON b.id=m.binding_id AND b.source_id=m.source_id
 WHERE p.id IS NULL OR b.id IS NULL
UNION ALL SELECT 'plan_source',count(*) FROM collection_plans p LEFT JOIN collection_sources s ON s.id=p.source_id WHERE s.id IS NULL
UNION ALL SELECT 'consumer_gap',count(*) FROM collection_gaps g LEFT JOIN collection_consumer c ON c.namespace=g.namespace WHERE c.namespace IS NULL
UNION ALL SELECT 'current_source',count(*) FROM collection_current c LEFT JOIN collection_sources s ON s.id=c.source_id WHERE s.id IS NULL
UNION ALL SELECT 'evidence_binding',count(*) FROM site_evidence_changes e LEFT JOIN collection_bindings b ON b.id=e.binding_id AND b.site_id=e.site_id
 WHERE b.id IS NULL AND NOT EXISTS (SELECT 1 FROM site_monthly_coverage m WHERE m.site_id=e.site_id AND m.binding_id=e.binding_id AND m.target_id=e.target_id)
UNION ALL SELECT 'daily_binding',count(*) FROM site_daily_coverage d LEFT JOIN collection_bindings b ON b.id=d.binding_id AND b.site_id=d.site_id AND b.source_id=d.source_id WHERE b.id IS NULL
UNION ALL SELECT 'game_news_source',count(*) FROM game_evidence_news n LEFT JOIN collection_sources s ON s.id=n.source_id AND s.provider='steam' WHERE s.id IS NULL
UNION ALL SELECT 'game_players_source',count(*) FROM game_evidence_players p LEFT JOIN collection_sources s ON s.id=p.source_id AND s.provider='steam' WHERE s.id IS NULL
UNION ALL SELECT 'web_address',count(*) FROM (
 SELECT site_id,address_id FROM site_web_v2_current UNION SELECT site_id,address_id FROM site_web_v2_coverage
 UNION SELECT site_id,address_id FROM site_web_v2_changes
) w LEFT JOIN site_addresses a ON a.id=w.address_id AND a.site_id=w.site_id WHERE a.id IS NULL
UNION ALL SELECT 'published_revision',count(*) FROM site_yearbooks y LEFT JOIN site_yearbook_revisions r
 ON r.site_id=y.site_id AND r.year=y.year AND r.revision=y.published_revision AND r.digest=y.published_digest
 WHERE y.published_revision IS NOT NULL AND r.site_id IS NULL;
