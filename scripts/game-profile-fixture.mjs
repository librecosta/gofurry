import { coverHost } from './game-channel-fixture.mjs'

export const gameProfileFixtureSQL = `
UPDATE game_source_metadata m SET payload=payload||'{"description":"The foxes chart a forgotten coastline.\\nTheir atlas keeps the ports connected.","publishers":["Pine Press"],"supported_languages":"English · 简体中文"}'
FROM game_sources s WHERE s.id=m.game_source_id AND s.external_key='3990000000' AND m.section='details';
UPDATE game_source_metadata m SET payload=payload||jsonb_build_object(
 'header','https://${coverHost}/store_item_assets/steam/apps/3990000000/header.jpg','screenshots',jsonb_build_array('https://${coverHost}/fixture/harbor.jpg','https://${coverHost}/fixture/cove.jpg','https://untrusted.example/fixture.jpg'),
 'movies',jsonb_build_array('https://${coverHost}/fixture/trailer.mp4','https://${coverHost}/fixture/script.html'))
FROM game_sources s WHERE s.id=m.game_source_id AND s.external_key='3990000000' AND m.section='media';

INSERT INTO game_sources (id,game_id,platform_code,external_key,source_url)
SELECT uuidv7(),game_id,'steam','3990000040','https://store.steampowered.com/app/3990000040/'
FROM game_sources WHERE external_key='3990000000';

INSERT INTO collection_sources(id,namespace,provider,resource_type,external_key,target_id)
VALUES (uuidv7(),'local-game-profile-fixture','steam','app','3990000000',uuidv7());

INSERT INTO collection_bindings(id,source_id,resource_type,game_id,game_source_id,purpose,effective_from)
SELECT uuidv7(),c.id,'app',s.game_id,s.id,'steam',now()-interval '20 days'
FROM game_sources s JOIN collection_sources c ON s.external_key=c.external_key WHERE c.namespace='local-game-profile-fixture';

WITH events AS (
 INSERT INTO game_steam_events
  (id,game_source_id,collection_source_id,binding_id,target_id,namespace,scope_key,requested_locale,egress_region,
   observation_id,content_hash,observed_at,confirmed_at,event_gid,announcement_gid,language,headline,published_at,eligible,body_hash,metadata,metrics)
 SELECT uuidv7(),b.game_source_id,s.id,b.id,s.target_id,s.namespace,repeat('0',64),'en','cn',
  uuidv7(),repeat('1',64),now(),now(),(9000+n)::text,(9000+n)::text,0,'Harbour dispatch '||n,
  now()-make_interval(hours=>n+1),true,repeat('2',64),jsonb_build_object('url',CASE WHEN n=8
   THEN 'https://steamcommunity.com.evil.invalid/announcements/detail/9008'
   ELSE 'https://steamcommunity.com/games/3990000000/announcements/detail/'||(9000+n)::text END),'{}'
 FROM collection_sources s JOIN collection_bindings b ON b.source_id=s.id CROSS JOIN generate_series(0,8) n
 WHERE s.namespace='local-game-profile-fixture'
 RETURNING id,body_hash,headline,observation_id,observed_at
)
INSERT INTO game_steam_event_versions(event_id,body_hash,headline,raw_body,html,plain_text,summary,observation_id,observed_at)
SELECT id,body_hash,headline,'News from the coast.','<p>News from the coast.</p>','News from the coast.','News from the coast.',observation_id,observed_at
FROM events;

INSERT INTO game_player_daily
SELECT s.id,'cn',(now() AT TIME ZONE 'UTC')::date-n-1,jsonb_build_object(
 '0',jsonb_build_array(CASE n WHEN 3 THEN 23 WHEN 2 THEN 14 ELSE 0 END,(date_trunc('day',now(),'UTC')-make_interval(days=>n+1)),uuidv7(),uuidv7()),
 '1',jsonb_build_array(CASE n WHEN 3 THEN 17 WHEN 2 THEN 18 ELSE 0 END,(date_trunc('day',now(),'UTC')-make_interval(days=>n+1)) + interval '30 minutes',uuidv7(),uuidv7()))
FROM game_sources s CROSS JOIN (VALUES (0),(2),(3)) days(n) WHERE s.external_key='3990000000';
INSERT INTO game_player_daily
SELECT s.id,'cn',(now() AT TIME ZONE 'UTC')::date,jsonb_build_object('0',jsonb_build_array(
 7,now()-interval '1 second',uuidv7(),uuidv7())) FROM game_sources s WHERE s.external_key='3990000040';

INSERT INTO game_price_observations
SELECT s.id,b.id,uuidv7(),'cn',country,currency,locale,(now() AT TIME ZONE 'UTC')::date-n,now()-make_interval(days=>n),
 state,initial,final,discount FROM game_sources s JOIN collection_bindings b ON b.game_source_id=s.id
 CROSS JOIN (VALUES ('cn','CNY','zh-cn',0,'free',NULL::bigint,NULL::bigint,NULL::int),
  ('us','USD','en',3,'priced',1500,1500,0),('us','USD','en',2,'priced',1500,1500,0),('us','USD','en',0,'zero_price',1500,0,100),
  ('hk','HKD','en',0,'priced',8000,8000,0)) fixture(country,currency,locale,n,state,initial,final,discount)
 WHERE s.external_key='3990000000';
INSERT INTO game_published_localizations (game_id,locale,name,summary,revision)
SELECT g.id,l.locale,l.name,CASE WHEN g.public_id='2000000000000000' AND l.locale='en' THEN
 l.summary || E'\nThe foxes chart a forgotten coastline. Their atlas keeps the ports connected.' ELSE l.summary END,
 g.revision
FROM games g JOIN game_localizations l ON l.game_id=g.id
WHERE g.status='published' AND g.public_id LIKE '2%';

INSERT INTO collection_sources(id,namespace,provider,resource_type,external_key)
SELECT uuidv7(),'local-game-profile-fixture','steam','app',external_key FROM game_sources
WHERE external_key IN ('3990000001','3990000002');
INSERT INTO collection_bindings(id,source_id,resource_type,game_id,game_source_id,purpose)
SELECT uuidv7(),c.id,'app',s.game_id,s.id,'steam'
FROM game_sources s JOIN collection_sources c ON s.external_key=c.external_key
WHERE c.namespace='local-game-profile-fixture' AND c.external_key IN ('3990000001','3990000002');

INSERT INTO steam_game_daily_facts(binding_id,day,locale,market,egress,kind,value,observation_id,observed_at,confirmed_at,normalizer)
SELECT b.id,(now() AT TIME ZONE 'UTC')::date,'en','us',region.code,'release',facts.value,uuidv7(),now(),now(),1
FROM collection_bindings b JOIN game_sources s ON s.id=b.game_source_id
JOIN (VALUES
 ('3990000000',jsonb_build_object('state','available','precision','day','exact_date',current_date-10,'raw_text',(current_date-10)::text)),
 ('3990000001','{"state":"upcoming","precision":"day","exact_date":"2021-01-02","raw_text":"Jan 2, 2021"}'::jsonb),
 ('3990000002','{"state":"upcoming","precision":"quarter","window_start":"2027-07-01","window_end":"2027-09-30","raw_text":"Q3 2027"}'::jsonb)
) facts(app,value) ON facts.app=s.external_key
CROSS JOIN (VALUES ('cn'),('intl')) region(code);

WITH asset AS (
 INSERT INTO game_assets(game_id,game_source_id,platform_code,external_key,kind,category,source_family,source_role,source_identity)
 SELECT game_id,id,'steam',external_key,'image','artwork','store','header','header.jpg'
 FROM game_sources WHERE external_key='3990000000' RETURNING id,game_id,game_source_id
), version AS (
 INSERT INTO game_asset_versions(game_id,asset_id,binding_id,observation_id,scope_key,egress_region,locale,origin,name)
 SELECT a.game_id,a.id,b.id,uuidv7(),repeat('0',64),'cn','en','{}','Fixture cover'
 FROM asset a JOIN collection_bindings b ON b.game_source_id=a.game_source_id RETURNING id,game_id
), variant AS (
 INSERT INTO game_asset_variants(version_id,variant_key,url,format,source_role,source_asset_id,source_slot,source_digest,source_family)
 SELECT id,'full','https://${coverHost}/store_item_assets/steam/apps/3990000000/header.jpg','jpg','header','header.jpg','cover','','store' FROM version
 RETURNING version_id
), presentation AS (
 INSERT INTO game_asset_presentations(game_id,locale,surface,revision)
 SELECT game_id,'und','published',1 FROM version RETURNING *
)
INSERT INTO game_asset_presentation_items(game_id,locale,surface,slot,position,version_id,variant_key)
SELECT p.game_id,p.locale,p.surface,'cover',0,v.id,'full' FROM presentation p JOIN version v USING (game_id)
JOIN variant a ON a.version_id=v.id;

UPDATE games SET showcase_eligible=true WHERE public_id IN ('2000000000000000','2000000000000029');
INSERT INTO game_showcase_recommendations(game_id,position,enabled)
SELECT id, CASE public_id WHEN '2000000000000000' THEN 1 ELSE 2 END, true
FROM games WHERE public_id IN ('2000000000000000','2000000000000029');
UPDATE game_overview_editorial SET genre_codes=ARRAY['adventure'];
`
