-- name: SeedSteamDisplayFact :exec
INSERT INTO steam_initial_facts AS old
 (binding_id,day,locale,market,egress,kind,value,observation_id,observed_at,confirmed_at,normalizer)
SELECT b.id,(sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::date,'en','us',sqlc.arg(egress),
 sqlc.arg(kind),sqlc.arg(value),sqlc.arg(observation_id),sqlc.arg(observed_at),sqlc.arg(observed_at),1
FROM collection_bindings b
WHERE b.id=sqlc.arg(binding_id) AND b.effective_until IS NULL
 AND sqlc.arg(observed_at)<b.effective_from AND sqlc.arg(observed_at)>transaction_timestamp()-interval '6 hours'
 AND NOT EXISTS (SELECT FROM steam_game_daily_facts d WHERE d.binding_id=b.id AND d.kind=sqlc.arg(kind)
   AND (d.market='us' AND d.locale='en' OR d.value->>'source_surface'='store_browse'))
ON CONFLICT (binding_id,kind) DO UPDATE SET value=excluded.value,day=excluded.day,egress=excluded.egress,
 observation_id=excluded.observation_id,observed_at=excluded.observed_at,confirmed_at=excluded.confirmed_at
WHERE excluded.observed_at>old.observed_at;

-- name: PutSteamDailyFact :exec
INSERT INTO steam_game_daily_facts AS old (binding_id,day,locale,market,egress,kind,value,observation_id,observed_at,confirmed_at,normalizer)
SELECT sqlc.arg(binding_id),(sqlc.arg(observed_at)::timestamptz AT TIME ZONE 'UTC')::date,sqlc.arg(locale),
 sqlc.arg(market),sqlc.arg(egress),sqlc.arg(kind),sqlc.arg(value),sqlc.arg(observation_id),sqlc.arg(observed_at),sqlc.arg(confirmed_at),1
WHERE sqlc.arg(observed_at)<=transaction_timestamp()
 -- A complete StoreBrowse table supersedes AppDetails across request scopes.
 AND (sqlc.arg(kind)::text <> 'languages' OR NOT EXISTS (
  SELECT 1 FROM steam_game_daily_facts f
  WHERE f.binding_id=sqlc.arg(binding_id) AND f.kind='languages' AND f.value->>'source_surface'='store_browse'
   AND (sqlc.arg(value)::jsonb->>'source_surface' IS DISTINCT FROM 'store_browse'
        OR f.observed_at>sqlc.arg(observed_at)
        OR (f.observed_at=sqlc.arg(observed_at) AND f.value=sqlc.arg(value)))))
ON CONFLICT (binding_id,locale,market,egress,kind,day) DO UPDATE SET
 value=excluded.value,observation_id=excluded.observation_id,observed_at=excluded.observed_at,confirmed_at=excluded.confirmed_at
WHERE (excluded.observed_at,excluded.observation_id,excluded.confirmed_at)>(old.observed_at,old.observation_id,old.confirmed_at)
 OR (excluded.kind='languages' AND excluded.value->>'source_surface'='store_browse' AND old.value->>'source_surface' IS DISTINCT FROM 'store_browse');

-- name: PutSteamFirstObserved :exec
INSERT INTO steam_game_availability_evidence AS old(binding_id,observed_at,observation_id) VALUES ($1,$2,$3)
ON CONFLICT (binding_id) DO UPDATE SET observed_at=excluded.observed_at,observation_id=excluded.observation_id
WHERE (excluded.observed_at,excluded.observation_id)<(old.observed_at,old.observation_id);

-- name: NextSteamChangeDay :one
SELECT * FROM steam_change_days WHERE day<(transaction_timestamp() AT TIME ZONE 'UTC')::date
 AND (retry_after IS NULL OR retry_after<=transaction_timestamp())
ORDER BY day,binding_id LIMIT 1 FOR UPDATE SKIP LOCKED;

-- name: ClearSteamChangeDay :exec
DELETE FROM steam_change_days WHERE binding_id=$1 AND day=$2;

-- name: SteamDailyPairs :many
WITH current_day AS (
 SELECT DISTINCT ON (f.kind,f.locale,f.market,comparison_egress) f.*,
  CASE WHEN is_harvest_v2_steam_binding(f.binding_id::text) THEN '' ELSE f.egress END AS comparison_egress
 FROM steam_game_daily_facts f
 WHERE f.binding_id=sqlc.arg(binding_id)::uuid AND f.day=sqlc.arg(day)::date AND f.kind<>'languages'
 ORDER BY f.kind,f.locale,f.market,comparison_egress,f.observed_at DESC,f.observation_id DESC
)
SELECT a.kind,a.locale,a.market,a.egress,a.comparison_egress::text AS comparison_egress,
 scope.plan::boolean AS plan,b.value AS before_value,a.value AS after_value,
 b.observed_at AS previous_observed_at,a.observation_id,a.observed_at
FROM current_day a CROSS JOIN (VALUES (false),(true)) AS scope(plan) CROSS JOIN LATERAL (
 SELECT f.value,f.observed_at FROM steam_game_daily_facts f
 WHERE (f.binding_id,f.kind,f.locale,f.market)=(a.binding_id,a.kind,a.locale,a.market)
   AND f.day<a.day AND (a.comparison_egress='' OR f.egress=a.comparison_egress)
   AND (NOT scope.plan OR f.value->>'state'='available' OR f.value->>'precision' IN ('day','month','quarter','year','tba'))
 ORDER BY f.day DESC,f.observed_at DESC,f.observation_id DESC LIMIT 1
) b
WHERE NOT scope.plan OR (a.kind='release' AND a.value->>'state'='upcoming'
 AND a.value->>'precision' IN ('day','month','quarter','year','tba'));

-- name: SteamPriceDailyPairs :many
WITH current_day AS (
 SELECT DISTINCT ON (p.store_country,p.locale,p.currency,comparison_egress) p.*,
  CASE WHEN is_harvest_v2_steam_binding(p.binding_id::text) THEN '' ELSE p.egress_region END AS comparison_egress
 FROM game_price_observations p
 WHERE p.binding_id=sqlc.arg(binding_id)::uuid AND p.utc_day=sqlc.arg(day)::date
 ORDER BY p.store_country,p.locale,p.currency,comparison_egress,p.observed_at DESC,p.observation_id DESC
)
SELECT a.store_country,a.locale,a.currency,a.egress_region,a.comparison_egress::text AS comparison_egress,
 a.state,a.original,a.final,a.discount,b.state AS before_state,b.original AS before_original,
 b.final AS before_final,b.discount AS before_discount,b.observed_at AS previous_observed_at,a.observation_id,a.observed_at
FROM current_day a CROSS JOIN LATERAL (
 SELECT p.state,p.original,p.final,p.discount,p.observed_at FROM game_price_observations p
 WHERE (p.binding_id,p.store_country,p.locale,p.currency)=(a.binding_id,a.store_country,a.locale,a.currency)
   AND p.utc_day<a.utc_day AND (a.comparison_egress='' OR p.egress_region=a.comparison_egress)
 ORDER BY p.utc_day DESC,p.observed_at DESC,p.observation_id DESC LIMIT 1
) b;

-- name: PutSteamChange :one
INSERT INTO steam_game_changes AS old(binding_id,day,code,market,locale,egress,currency,comparison_egress,
 before_value,after_value,observation_id,observed_at,previous_observed_at)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
ON CONFLICT (binding_id,day,code,market,locale,currency,comparison_egress) DO UPDATE SET
 before_value=excluded.before_value,after_value=excluded.after_value,egress=excluded.egress,
 observation_id=excluded.observation_id,observed_at=excluded.observed_at,previous_observed_at=excluded.previous_observed_at
RETURNING id;

-- name: RemoveSupersededSteamChanges :exec
DELETE FROM steam_game_changes WHERE binding_id=sqlc.arg(binding_id)::uuid AND day=sqlc.arg(day)::date
 AND (comparison_egress='' OR NOT is_harvest_v2_steam_binding(binding_id::text))
 AND previous_observed_at IS NOT NULL AND NOT(id=ANY(sqlc.arg(kept)::uuid[]));

-- name: RecordSteamChangeSuccess :exec
INSERT INTO steam_change_processing (last_success_at) VALUES (statement_timestamp())
ON CONFLICT (singleton) DO UPDATE SET last_success_at=greatest(steam_change_processing.last_success_at,excluded.last_success_at);

-- name: SteamChangeProcessingStatus :one
SELECT last_success_at FROM steam_change_processing;

-- name: DelaySteamChangeDay :exec
UPDATE steam_change_days SET failures=failures+1,retry_after=transaction_timestamp()+interval '5 minutes'
WHERE binding_id=$1 AND day=$2;

-- name: SteamPendingStatus :one
SELECT count(*) FILTER(WHERE day<(transaction_timestamp() AT TIME ZONE 'UTC')::date)::bigint AS pending,
 count(*) FILTER(WHERE failures>0)::bigint AS failed,min(retry_after)::timestamptz AS retry_after,
 min(day) FILTER(WHERE day<(transaction_timestamp() AT TIME ZONE 'UTC')::date)::date AS oldest_pending
FROM steam_change_days;

-- name: SteamManagementIdentity :one
SELECT id FROM games WHERE public_id=$1;

-- name: CurrentSteamFactBinding :one
SELECT b.id::uuid AS id,b.external_key::text AS external_key,
 ARRAY(SELECT steam_active_fact_bindings(b.id) ORDER BY 1)::uuid[] AS binding_ids
FROM games g CROSS JOIN LATERAL game_steam_fact_binding(g.id) b(id,external_key)
WHERE g.public_id=$1;

-- name: CurrentSteamDailyFacts :many
SELECT p.kind,p.value,p.locale,p.market,p.egress,p.day,p.observed_at,p.confirmed_at,p.observation_id,p.normalizer,p.binding_id,
 EXISTS (SELECT 1 FROM game_source_media m
  WHERE p.value->>'source_surface' IS DISTINCT FROM 'store_browse'
   AND m.binding_id=p.binding_id AND m.egress_region=p.egress AND m.capability='steam.details'
   AND m.output_schema=3 AND m.locale='en' AND m.store_country='us' AND m.ruleset='gofurry-steam-rich-3'
   AND m.state='withdrawn' AND m.event_at>p.confirmed_at)::boolean AS withdrawn
FROM (
 SELECT daily.* FROM (VALUES ('release'),('free'),('windows'),('mac'),('linux')) AS kinds(kind)
 CROSS JOIN LATERAL steam_current_daily_fact(sqlc.arg(binding_ids)::uuid[],kinds.kind) daily
 UNION ALL
 -- Only the legacy AppDetails fallback is tied to English/US.
 (SELECT d.* FROM steam_display_facts d
  WHERE d.binding_id=ANY(sqlc.arg(binding_ids)::uuid[]) AND d.kind='languages'
    AND (d.value->>'source_surface'='store_browse' OR (d.market='us' AND d.locale='en'))
  ORDER BY (d.value->>'source_surface'='store_browse') DESC NULLS LAST,
           d.observed_at DESC,d.observation_id DESC,d.binding_id DESC LIMIT 1)
) p
ORDER BY p.kind;

-- name: RecentSteamPriceDaily :many
WITH latest AS (
 SELECT DISTINCT ON (p.store_country,p.utc_day)
 p.utc_day,p.store_country,p.locale,p.egress_region,p.currency,p.state,p.original,p.final,p.discount,p.observation_id,p.observed_at,p.confirmed_at,
 count(*) OVER (PARTITION BY p.store_country,p.utc_day,p.locale)::integer AS samples
 FROM game_price_observations p
 WHERE p.binding_id=ANY(sqlc.arg(binding_ids)::uuid[]) AND (sqlc.arg(market)::text='' OR p.store_country=sqlc.arg(market))
  AND p.currency=steam_store_currency(p.store_country)
  AND (p.egress_region=sqlc.arg(egress)::text OR is_harvest_v2_steam_binding(p.binding_id::text)) AND p.observed_at<=transaction_timestamp()
  AND p.utc_day>=sqlc.arg(from_day)::date
 ORDER BY p.store_country,p.utc_day,(p.locale=sqlc.arg(locale)::text) DESC,p.observed_at DESC,p.observation_id DESC,p.binding_id DESC
)
SELECT * FROM latest ORDER BY utc_day DESC,store_country;

-- name: CurrentSteamMarketPrices :many
SELECT DISTINCT ON (p.store_country) p.utc_day,p.store_country,p.locale,p.egress_region,p.currency,p.state,p.original,p.final,p.discount,
 p.observation_id,p.observed_at,p.confirmed_at,(
  SELECT count(*)::int FROM game_price_observations d WHERE d.binding_id=ANY(sqlc.arg(binding_ids)::uuid[]) AND (d.egress_region=p.egress_region OR is_harvest_v2_steam_binding(d.binding_id::text))
   AND d.store_country=p.store_country AND d.utc_day=p.utc_day AND d.locale=p.locale AND d.observed_at<=transaction_timestamp()
 )::int AS samples
FROM game_price_observations p
WHERE p.binding_id=ANY(sqlc.arg(binding_ids)::uuid[])
 AND (p.egress_region=sqlc.arg(egress)::text OR is_harvest_v2_steam_binding(p.binding_id::text))
 AND (sqlc.arg(market)::text='' OR p.store_country=sqlc.arg(market))
 AND p.observed_at<=transaction_timestamp() AND p.currency=steam_store_currency(p.store_country)
ORDER BY p.store_country,p.utc_day DESC,(p.locale=sqlc.arg(locale)::text) DESC,p.observed_at DESC,p.observation_id DESC,p.binding_id DESC;

-- name: SteamFactsPlayerQuality :one
SELECT count(DISTINCT d.utc_day)::int AS days,count(DISTINCT date_bin(CASE WHEN is_harvest_v2_steam_binding(b.id::text) THEN '1 hour'::interval ELSE '30 minutes'::interval END,(p.value->>1)::timestamptz,'2000-01-01 UTC'))::int AS samples,
  max((p.value->>1)::timestamptz)::timestamptz AS observed_at
FROM collection_bindings b JOIN game_player_daily d ON d.game_source_id=b.game_source_id
 CROSS JOIN LATERAL jsonb_each(d.samples) p
WHERE b.id=ANY(sqlc.arg(binding_ids)::uuid[]) AND (d.egress_region=sqlc.arg(egress_region) OR is_harvest_v2_steam_binding(b.id::text)) AND p.value->>3=b.id::text
 AND d.utc_day BETWEEN (transaction_timestamp() AT TIME ZONE 'UTC')::date-29 AND (transaction_timestamp() AT TIME ZONE 'UTC')::date
 AND (p.value->>1)::timestamptz<=transaction_timestamp();

-- name: SteamFirstObservedAvailable :one
SELECT observed_at,observation_id FROM steam_game_availability_evidence
WHERE binding_id=ANY(sqlc.arg(binding_ids)::uuid[])
ORDER BY observed_at,observation_id LIMIT 1;

-- name: SteamFirstAvailableReview :one
SELECT * FROM steam_first_available_reviews WHERE binding_id=ANY(sqlc.arg(binding_ids)::uuid[])
ORDER BY recorded_at DESC,revision DESC,id DESC LIMIT 1;

-- name: ListSteamGameChanges :many
SELECT e.* FROM steam_game_changes e JOIN collection_bindings b ON b.id=e.binding_id
 JOIN games g ON g.id=b.game_id
WHERE g.public_id=sqlc.arg(public_id)::text
 AND (sqlc.arg(game_source)::text='' OR b.game_source_id::text=sqlc.arg(game_source))
 AND (NOT sqlc.arg(published_only)::boolean OR (g.status='published' AND EXISTS (SELECT 1 FROM game_channel_public p WHERE p.id=g.id)))
 AND (CASE WHEN sqlc.arg(published_only)::boolean AND e.currency='' THEN e.market='us' AND e.locale='en'
  ELSE sqlc.arg(market)::text='' OR e.market=sqlc.arg(market) END)
 AND (sqlc.arg(egress)::text='' OR e.egress=sqlc.arg(egress) OR is_harvest_v2_steam_binding(b.id::text))
 AND (sqlc.arg(code)::text='' OR e.code=sqlc.arg(code))
 AND (sqlc.narg(from_day)::date IS NULL OR e.day>=sqlc.narg(from_day)::date)
 AND e.day<=coalesce(sqlc.narg(through_day)::date,(transaction_timestamp() AT TIME ZONE 'UTC')::date-1)
 AND (e.day,e.id)<(coalesce(sqlc.narg(after_day)::date,(transaction_timestamp() AT TIME ZONE 'UTC')::date),sqlc.arg(after_id)::uuid)
ORDER BY e.day DESC,e.id DESC LIMIT sqlc.arg(take_rows);

-- name: SteamChangeEvidenceBounds :one
WITH observed_days AS (
 SELECT f.day FROM steam_game_daily_facts f WHERE (sqlc.narg(binding_id)::uuid IS NULL OR f.binding_id=sqlc.narg(binding_id))
  AND f.kind<>'languages'
 UNION ALL
 SELECT p.utc_day FROM game_price_observations p WHERE sqlc.narg(binding_id)::uuid IS NULL OR p.binding_id=sqlc.narg(binding_id)
)
SELECT min(day)::date AS first_day,max(day)::date AS last_day FROM observed_days
WHERE day<(transaction_timestamp() AT TIME ZONE 'UTC')::date;

-- name: CanRebuildSteamBinding :one
SELECT EXISTS (
 SELECT 1 FROM games g JOIN collection_bindings b ON b.game_id=g.id
 WHERE g.public_id=sqlc.arg(public_id) AND b.id=sqlc.arg(binding_id) AND b.purpose='steam'
 AND (b.effective_from AT TIME ZONE 'UTC')::date<=sqlc.arg(from_day)::date
 AND (b.effective_until IS NULL OR (b.effective_until AT TIME ZONE 'UTC')::date>=sqlc.arg(through_day)::date)
) AS allowed;

-- name: SteamGameChangeSources :many
SELECT b.id,s.external_key,d.first_day,d.last_day
FROM games g JOIN collection_bindings b ON b.game_id=g.id
JOIN collection_sources s ON s.id=b.source_id
CROSS JOIN LATERAL (
 SELECT min(day)::date AS first_day,max(day)::date AS last_day FROM (
  SELECT f.day FROM steam_game_daily_facts f WHERE f.binding_id=b.id AND f.kind<>'languages'
  UNION ALL SELECT p.utc_day FROM game_price_observations p WHERE p.binding_id=b.id
 ) evidence WHERE day<(transaction_timestamp() AT TIME ZONE 'UTC')::date
) d
WHERE g.public_id=$1 AND b.purpose='steam' AND d.first_day IS NOT NULL
ORDER BY (b.effective_until IS NULL) DESC,b.effective_from DESC,b.id;

-- name: QueueSteamChangeRebuild :one
WITH days AS (
 SELECT f.day FROM steam_game_daily_facts f WHERE f.binding_id=sqlc.arg(binding_id)::uuid
 AND f.day BETWEEN sqlc.arg(from_day)::date AND sqlc.arg(through_day)::date AND f.kind<>'languages'
 UNION
 SELECT p.utc_day FROM game_price_observations p WHERE p.binding_id=sqlc.arg(binding_id)
 AND p.utc_day BETWEEN sqlc.arg(from_day) AND sqlc.arg(through_day)
), queued AS (
 INSERT INTO steam_change_days(binding_id,day)
 SELECT sqlc.arg(binding_id),day FROM days WHERE NOT sqlc.arg(dry_run)::boolean ORDER BY day
 ON CONFLICT (binding_id,day) DO UPDATE SET failures=0,retry_after=NULL
)
SELECT count(*)::int FROM days;
