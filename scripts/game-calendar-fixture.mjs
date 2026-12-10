// Disposable browser acceptance data. Never loaded by development startup.
export const gameCalendarFixtureSQL = `
CREATE TEMP TABLE calendar_releases (num int, title text, fact jsonb) ON COMMIT DROP;
INSERT INTO calendar_releases VALUES
 (1,'A Short Hike (calendar sample)','{"state":"available","precision":"day","exact_date":"2020-02-29"}'),
 (2,'Harbor Signals','{"state":"upcoming","precision":"day","exact_date":"2020-02-29"}'),
 (3,'Pine Observatory','{"state":"available","precision":"day","exact_date":"2020-02-29"}'),
 (4,'Spring Month Release','{"state":"available","precision":"month","window_start":"2020-03-01","window_end":"2020-03-31"}'),
 (5,'Spring Quarter Release','{"state":"available","precision":"quarter","window_start":"2020-04-01","window_end":"2020-06-30"}'),
 (6,'Calendar Year Release','{"state":"available","precision":"year","window_start":"2020-01-01","window_end":"2020-12-31"}'),
 (7,'Winter Arrival','{"state":"available","precision":"day","exact_date":"2021-01-03"}'),
 (8,'Restricted calendar game','{"state":"upcoming","precision":"unknown"}');
INSERT INTO calendar_releases
 SELECT n,'Unscheduled Release '||n,'{"state":"upcoming","precision":"unknown"}' FROM generate_series(20,52) n;

INSERT INTO games(id,public_id,slug,status,content_rating,published_at,first_published_at)
 SELECT uuidv7(),'7'||lpad(num::text,15,'0'),'calendar-sample-'||num,'published',
  CASE WHEN num=8 THEN 'nsfw' ELSE 'sfw' END,'2020-01-01Z','2020-01-01Z' FROM calendar_releases;
INSERT INTO game_published_localizations(game_id,locale,name,summary,revision)
 SELECT g.id,'en',r.title,'',1 FROM calendar_releases r JOIN games g ON g.slug='calendar-sample-'||r.num;
INSERT INTO game_sources(id,game_id,platform_code,external_key,source_url)
 SELECT uuidv7(),id,'steam',(990000000+split_part(slug,'-',3)::int)::text,
  'https://store.steampowered.com/app/'||(990000000+split_part(slug,'-',3)::int)||'/'
 FROM games WHERE slug LIKE 'calendar-sample-%';
INSERT INTO collection_sources(id,namespace,provider,resource_type,external_key)
 SELECT uuidv7(),'harvest-v2','steam','app',external_key FROM game_sources WHERE external_key LIKE '9900000%';
INSERT INTO collection_bindings(id,source_id,resource_type,game_id,game_source_id,purpose,effective_from)
 SELECT uuidv7(),c.id,'app',s.game_id,s.id,'steam','2020-01-01Z' FROM game_sources s
 JOIN collection_sources c USING(external_key) WHERE c.namespace='harvest-v2' AND c.external_key LIKE '9900000%';
INSERT INTO steam_game_daily_facts(binding_id,day,locale,market,egress,kind,value,observation_id,observed_at,confirmed_at,normalizer)
 SELECT b.id,'2024-08-01','en','us','us','release',r.fact,uuidv7(),'2024-08-01Z','2024-08-01Z',1
 FROM collection_bindings b JOIN game_sources s ON s.id=b.game_source_id
 JOIN calendar_releases r ON s.external_key=(990000000+r.num)::text;
INSERT INTO game_source_metadata(game_source_id,locale,store_country,egress_region,section,binding_id,scope_key,epoch,position,event_at,state,
 output_schema,ruleset,observation_id,content_hash,observed_at,confirmed_at,payload)
 SELECT s.id,'en','us','us','details',b.id,repeat('a',64),NULL,1,'2024-08-01Z','present',1,'gofurry-steam-1',uuidv7(),
 repeat('b',64),'2024-08-01Z','2024-08-01Z','{"name":"Pine Observatory","type":"game","genres":[{"id":"70"}]}'
 FROM game_sources s JOIN collection_bindings b ON b.game_source_id=s.id WHERE s.external_key='990000003';
WITH asset AS (
 INSERT INTO game_assets(game_id,game_source_id,platform_code,external_key,kind,category,source_family,source_role,source_identity,name)
 SELECT game_id,id,'steam',external_key,'image','artwork','store','header','header.jpg','Calendar sample cover'
 FROM game_sources WHERE external_key='990000001' RETURNING id,game_id
), variant AS (
 INSERT INTO game_asset_variants(asset_id,variant_key,url,format,source_role,source_asset_id,source_slot,source_digest,source_family)
 SELECT id,'full','https://cdn.cloudflare.steamstatic.com/steam/apps/1055540/header.jpg','jpg','header','header.jpg','cover','','store'
 FROM asset RETURNING asset_id
), presentation AS (
 INSERT INTO game_asset_presentations(game_id,locale,surface,revision)
 SELECT game_id,'und','published',1 FROM asset RETURNING *
)
INSERT INTO game_asset_presentation_items(game_id,locale,surface,slot,position,asset_id,variant_key)
 SELECT p.game_id,p.locale,p.surface,'cover',0,a.id,'full' FROM presentation p JOIN asset a USING(game_id) JOIN variant v ON v.asset_id=a.id;

INSERT INTO game_events(public_id,status,localizations,content_rating,category,organizer,format,location,official_url,time_zone,start_date,end_date,cancelled)
VALUES
 ('7000000000000101','published','[{"locale":"en","name":"Across the Burrow Jam","description":"A week of making games together."},{"locale":"zh","name":"穿越地洞 Game Jam","description":"一起制作游戏的一周。"}]','sfw','game_jam','Burrow Collective','online','','https://example.com/jam','Pacific/Auckland','2020-02-24','2020-03-05',false),
 ('7000000000000102','published','[{"locale":"en","name":"Foxlight Festival"}]','sfw','festival','Foxlight','online','','','UTC','2020-02-27','2020-03-02',false),
 ('7000000000000103','published','[{"locale":"en","name":"Campfire Meetup"}]','sfw','community','Campfire','offline','Hall A','','Europe/Paris','2020-02-29','2020-03-01',false),
 ('7000000000000104','published','[{"locale":"en","name":"Cancelled Showcase"}]','sfw','community','','online','','','UTC','2020-02-16','2020-02-17',true),
 ('7000000000000105','published','[{"locale":"en","name":"Year Crossing"}]','sfw','community','Burrow Collective','online','','','UTC','2020-12-31','2021-01-03',false),
 ('7000000000000106','published','[{"locale":"en","name":"Restricted Night"}]','nsfw','festival','','online','','','UTC','2020-02-19','2020-02-20',false),
 ('7000000000000107','draft','[{"locale":"en","name":"Unpublished calendar event"}]','sfw','festival','','online','','','UTC','2020-02-10','2020-02-11',false),
 ('7000000000000108','published','[{"locale":"en","name":"Still Scheduled"}]','sfw','festival','','online','','','UTC',timezone('UTC', now())::date,timezone('UTC', now())::date + 10,false);
INSERT INTO game_events(public_id,status,localizations,content_rating,category,organizer,format,location,official_url,time_zone,start_at,end_at)
 VALUES ('7000000000000109','published','[{"locale":"en","name":"Twilight Panel"}]','sfw','festival','Foxlight','hybrid','Harbor Hall','','Asia/Shanghai',
  '2020-02-22T23:30:00+08:00','2020-02-23T01:00:00+08:00');
`
