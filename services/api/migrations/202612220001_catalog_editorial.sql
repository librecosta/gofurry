-- +goose Up
INSERT INTO game_taxonomy_terms (code, domain, zh, en, position) VALUES
 ('flight-simulation','genre','飞行模拟','Flight Simulation',23),
 ('mustelids','species','鼬科','Mustelids',18),
 ('bovids','species','牛科','Bovids',19),
 ('other-species','species','其他物种','Other Species',20),
 ('level-based','gameplay','关卡制','Level-Based',45),
 ('collectathon','gameplay','收集马拉松','Collectathon',46),
 ('real-time','gameplay','即时制','Real-Time',47),
 ('parkour','gameplay','跑酷','Parkour',48),
 ('hardcore','gameplay','硬核','Hardcore',49),
 ('corruption','themes','腐化','Corruption',12),
 ('brutal','moods','残酷','Brutal',7),
 ('retro','art-style','复古','Retro',8);

ALTER TABLE homepage_editorial
 DROP CONSTRAINT homepage_editorial_featured_sites_check,
 DROP CONSTRAINT homepage_editorial_featured_games_check,
 ADD CHECK (cardinality(featured_sites) <= 12),
 ADD CHECK (cardinality(featured_games) <= 12);
ALTER TABLE site_navigation_editorial
 DROP CONSTRAINT site_navigation_editorial_featured_sites_check,
 ADD CHECK (cardinality(featured_sites) <= 8 AND navigation_distinct_codes(featured_sites));

-- Visit the far edge of a date range in either direction. At a shared
-- edge the finer precision wins. No synthetic date is exposed to callers.
-- +goose StatementBegin
CREATE FUNCTION game_release_order(exact_day date, evidence jsonb, newest_first boolean)
RETURNS bigint LANGUAGE sql STABLE AS $$
 SELECT (coalesce(exact_day,(evidence->>CASE WHEN newest_first THEN 'window_start' ELSE 'window_end' END)::date)
  - date '2000-01-01')::bigint * CASE WHEN newest_first THEN -4 ELSE 4 END
  + CASE evidence->>'precision' WHEN 'year' THEN 3 WHEN 'quarter' THEN 2 WHEN 'month' THEN 1 ELSE 0 END
$$;
-- +goose StatementEnd

-- +goose Down
-- Published classifications and ordered candidates can reference the new values.
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Restore a verified backup to remove the expanded catalog and editorial lists'; END $$;
-- +goose StatementEnd
