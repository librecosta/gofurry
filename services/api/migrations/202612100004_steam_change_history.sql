-- +goose Up
-- This records completed work, with no claim of a contiguous watermark.
CREATE TABLE steam_change_processing (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 last_success_at timestamptz NOT NULL
);
INSERT INTO steam_change_processing (last_success_at)
SELECT max(updated_at) FROM steam_change_checkpoints HAVING count(*) > 0;

ALTER TABLE steam_game_changes
 ADD COLUMN previous_observed_at timestamptz,
 ADD COLUMN currency text NOT NULL DEFAULT '',
 ADD COLUMN comparison_egress text NOT NULL DEFAULT '';

UPDATE steam_game_changes SET
 currency=CASE WHEN detector='game_price_transition' THEN coalesce(after_value->>'currency','') ELSE '' END,
 comparison_egress=CASE WHEN is_harvest_v2_steam_binding(binding_id::text) THEN '' ELSE egress END;

-- An old history can contain independently materialized facts for several exits.
-- Preserve those observations with their original exit identity.
WITH multiple_exits AS (
 SELECT binding_id,day,code,market,locale,currency FROM steam_game_changes WHERE comparison_egress=''
 GROUP BY 1,2,3,4,5,6 HAVING count(*)>1
)
UPDATE steam_game_changes e SET comparison_egress=e.egress FROM multiple_exits x
WHERE (e.binding_id,e.day,e.code,e.market,e.locale,e.currency)=(x.binding_id,x.day,x.code,x.market,x.locale,x.currency);

UPDATE steam_game_changes e
SET previous_observed_at=(SELECT p.observed_at FROM game_price_observations p
 WHERE (p.binding_id,p.store_country,p.locale,p.currency)=(e.binding_id,e.market,e.locale,e.currency)
 AND p.utc_day=e.day-1 AND (e.comparison_egress='' OR p.egress_region=e.comparison_egress)
 AND p.state=e.before_value->>'state' AND p.original::text IS NOT DISTINCT FROM (e.before_value->>'original')
 AND p.final::text IS NOT DISTINCT FROM (e.before_value->>'final')
 AND p.discount::text IS NOT DISTINCT FROM (e.before_value->>'discount')
 ORDER BY p.observed_at DESC,p.observation_id DESC LIMIT 1)
WHERE e.detector='game_price_transition' AND e.code<>'game_price_currency_changed';

UPDATE steam_game_changes e
SET previous_observed_at=(SELECT f.observed_at FROM steam_game_daily_facts f
 WHERE (f.binding_id,f.market,f.locale)=(e.binding_id,e.market,e.locale)
 AND f.day=e.day-1 AND (e.comparison_egress='' OR f.egress=e.comparison_egress)
 AND f.kind=CASE e.detector WHEN 'free_game_transition' THEN 'free' WHEN 'game_release_transition' THEN 'release'
  ELSE split_part(e.detector,'_',1) END AND f.value=e.before_value
 ORDER BY f.observed_at DESC,f.observation_id DESC LIMIT 1)
WHERE e.detector<>'game_price_transition';

ALTER TABLE steam_game_changes DROP COLUMN detector, DROP COLUMN version,
 ADD CONSTRAINT steam_game_changes_scope_key UNIQUE (binding_id,day,code,market,locale,currency,comparison_egress);
DROP TABLE steam_change_checkpoints;
DROP TABLE steam_change_registry;
DROP INDEX steam_change_retention;
DROP INDEX steam_fact_retention;

CREATE INDEX steam_price_comparison ON game_price_observations
 (binding_id,store_country,locale,currency,utc_day DESC,observed_at DESC,observation_id DESC);

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION queue_steam_change_day() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 d date;
 successor date;
 plan_successor date;
 shared_exit boolean := is_harvest_v2_steam_binding(NEW.binding_id::text);
BEGIN
 IF TG_TABLE_NAME='game_price_observations' THEN
  d := NEW.utc_day;
  SELECT p.utc_day INTO successor FROM game_price_observations p
  WHERE (p.binding_id,p.store_country,p.locale,p.currency)=(NEW.binding_id,NEW.store_country,NEW.locale,NEW.currency)
   AND p.utc_day>d AND (shared_exit OR p.egress_region=NEW.egress_region)
  ORDER BY p.utc_day LIMIT 1;
 ELSE
  IF NEW.kind='languages' THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND (OLD.value,OLD.observation_id,OLD.observed_at)
    IS NOT DISTINCT FROM (NEW.value,NEW.observation_id,NEW.observed_at) THEN
   RETURN NEW;
  END IF;
  d := NEW.day;
  SELECT f.day INTO successor FROM steam_game_daily_facts f
  WHERE (f.binding_id,f.market,f.locale,f.kind)=(NEW.binding_id,NEW.market,NEW.locale,NEW.kind)
   AND f.day>d AND (shared_exit OR f.egress=NEW.egress)
  ORDER BY f.day LIMIT 1;
  IF NEW.kind='release' THEN
   SELECT f.day INTO plan_successor FROM steam_game_daily_facts f
   WHERE (f.binding_id,f.market,f.locale,f.kind)=(NEW.binding_id,NEW.market,NEW.locale,'release')
    AND f.day>d AND (shared_exit OR f.egress=NEW.egress)
    AND (f.value->>'state'='available' OR f.value->>'precision' IN ('day','month','quarter','year','tba'))
   ORDER BY f.day LIMIT 1;
  END IF;
 END IF;
 INSERT INTO steam_change_days(binding_id,day)
 SELECT DISTINCT NEW.binding_id,work_day FROM (VALUES (d),(successor),(plan_successor)) AS work(work_day)
 WHERE work_day IS NOT NULL ORDER BY work_day
 ON CONFLICT (binding_id,day) DO UPDATE SET day=excluded.day;
 RETURN NEW;
END;
$$;
-- +goose StatementEnd

-- Backfill only dates with evidence. Pending work remains deduplicated by binding and day.
INSERT INTO steam_change_days(binding_id,day)
SELECT binding_id,day FROM steam_game_daily_facts WHERE kind<>'languages'
UNION SELECT binding_id,utc_day FROM game_price_observations
ON CONFLICT DO NOTHING;
