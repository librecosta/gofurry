package management

import (
	"context"
	json "encoding/json/v2"
	"flag"
	"fmt"
	"io"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/handlers"
	"github.com/librecosta/gofurry/services/api/internal/middleware"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

var channelYearbookFixture = flag.String("native-channel-yearbook-config", "", "explicit dedicated PostgreSQL fixture YAML")

func TestNativeChannelYearbook(t *testing.T) {
	if *channelYearbookFixture == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	cfg, err := platform.LoadConfig(*channelYearbookFixture)
	siteMust(t, err)
	if !filepath.IsAbs(*channelYearbookFixture) || cfg.Database == nil ||
		cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_native_test") {
		t.Fatal("requires an absolute YAML path and a dedicated loopback *_native_test database")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 40*time.Second)
	defer cancel()
	siteMust(t, database.Migrate(ctx, *cfg.Database, "../../migrations", "up", io.Discard))
	pool, err := database.Open(ctx, *cfg.Database)
	siteMust(t, err)
	defer pool.Close()

	_, err = pool.Exec(ctx, `
INSERT INTO games(id,public_id,slug,status,content_rating,published_at,first_published_at)
SELECT uuidv7(),'b00400000000000'||n,'yearbook-fixture','published',CASE WHEN n=5 THEN 'nsfw' ELSE 'sfw' END,'2024-09-01Z','2024-09-01Z'
FROM generate_series(1,5) n;
INSERT INTO game_published_localizations(game_id,locale,name,summary,revision)
 SELECT id,'en','Yearbook fixture','',1 FROM games WHERE slug='yearbook-fixture';
INSERT INTO game_sources(id,game_id,platform_code,external_key,source_url)
 SELECT uuidv7(),g.id,'steam',a.app,'https://store.steampowered.com/app/'||a.app||'/'
 FROM games g JOIN (VALUES ('1','93001'),('1','93002'),('2','93003'),('3','93004'),('4','93005'),('5','93006'),('4','93007')) a(n,app)
  ON g.public_id='b00400000000000'||a.n;
INSERT INTO collection_sources(id,namespace,provider,resource_type,external_key)
 SELECT uuidv7(),'harvest-v2','steam','app',external_key FROM game_sources WHERE external_key BETWEEN '93001' AND '93007';
INSERT INTO collection_bindings(id,source_id,resource_type,game_id,game_source_id,purpose,effective_from)
 SELECT uuidv7(),s.id,'app',g.game_id,g.id,'steam','2020-01-01Z' FROM collection_sources s JOIN game_sources g USING(external_key)
 WHERE s.namespace='harvest-v2' AND s.external_key BETWEEN '93001' AND '93007';
INSERT INTO steam_game_daily_facts(binding_id,day,locale,market,egress,kind,value,observation_id,observed_at,confirmed_at,normalizer)
 SELECT b.id,'2024-09-01','en','us','us','release',data::jsonb,uuidv7(),'2024-09-01Z','2024-09-01Z',1
 FROM collection_bindings b JOIN game_sources g ON g.id=b.game_source_id JOIN (VALUES
 ('93001','{"state":"available","precision":"day","exact_date":"2020-02-29"}'),
 ('93002','{"state":"available","precision":"day","exact_date":"2020-02-29"}'),
 ('93003','{"state":"available","precision":"quarter","window_start":"2020-04-01","window_end":"2020-06-30"}'),
 ('93004','{"state":"available","precision":"year","window_start":"2020-01-01","window_end":"2020-12-31"}'),
 ('93005','{"state":"upcoming","precision":"day","exact_date":"2020-08-01"}'),
 ('93006','{"state":"available","precision":"month","window_start":"2022-06-01","window_end":"2022-06-30"}'),
 ('93007','{"state":"available","precision":"unknown"}')
 ) a(app,data) ON g.external_key=a.app;
INSERT INTO steam_game_availability_evidence(binding_id,observed_at,observation_id)
 SELECT b.id,'2021-06-01Z',uuidv7() FROM collection_bindings b JOIN game_sources g ON g.id=b.game_source_id WHERE g.external_key='93007';
INSERT INTO game_player_daily(game_source_id,egress_region,utc_day,samples)
 SELECT g.id,l.egress,'2024-02-29',jsonb_build_object('0',jsonb_build_array(0,'2024-02-29T00:00:00Z',uuidv7(),b.id))
 FROM game_sources g JOIN collection_bindings b ON b.game_source_id=g.id
 CROSS JOIN (VALUES ('us'),('jp')) l(egress) WHERE g.external_key IN ('93001','93002');
INSERT INTO game_price_observations(game_source_id,binding_id,observation_id,egress_region,store_country,currency,locale,utc_day,observed_at,state,original,final,discount)
 SELECT g.id,b.id,uuidv7(),'jp',m.market,m.currency,'en','2024-02-29','2024-02-29Z','priced',100,100,0
 FROM game_sources g JOIN collection_bindings b ON b.game_source_id=g.id
 CROSS JOIN (VALUES ('us','USD'),('cn','CNY')) m(market,currency) WHERE g.external_key='93001';
INSERT INTO steam_game_changes(binding_id,day,code,market,locale,currency,egress,before_value,after_value,observation_id,observed_at)
 SELECT b.id,'2024-02-29','game_price_increased',m.market,l.locale,m.currency,'jp','10','12',uuidv7(),'2024-02-29Z'
 FROM collection_bindings b JOIN game_sources g ON g.id=b.game_source_id
 CROSS JOIN (VALUES ('us','USD'),('cn','CNY')) m(market,currency) CROSS JOIN (VALUES ('en'),('zh-cn')) l(locale)
 WHERE g.external_key='93001';
WITH events AS (
 INSERT INTO game_steam_events(id,game_source_id,collection_source_id,binding_id,namespace,scope_key,egress_region,observation_id,content_hash,
  observed_at,confirmed_at,event_gid,announcement_gid,language,headline,published_at,eligible,hidden,body_hash,metadata,metrics)
 SELECT uuidv7(),g.id,b.source_id,b.id,'harvest-v2',repeat('a',64),'jp',uuidv7(),repeat('b',64),'2024-03-01Z','2024-03-01Z',
  a.gid,a.gid,a.lang,'Update','2024-02-29Z',true,a.hidden,repeat('c',64),'{"url":"https://store.steampowered.com/news/app/93001/view/44"}','{}'
 FROM collection_bindings b JOIN game_sources g ON g.id=b.game_source_id
 CROSS JOIN (VALUES ('44',0,false),('44',6,false),('45',0,true)) a(gid,lang,hidden)
 WHERE g.external_key='93001' RETURNING *
)
INSERT INTO game_steam_event_versions(event_id,body_hash,headline,raw_body,html,plain_text,summary,observation_id,observed_at)
 SELECT id,body_hash,headline,'Update','<p>Update</p>','Update','Update',observation_id,observed_at FROM events;
INSERT INTO sites(id,public_id,slug,status,content_rating,operating_status,primary_category,published_at,first_published_at)
 VALUES (uuidv7(),'b004000000000011','yearbook-site','published','sfw','closed','community','2024-01-01Z','2024-01-01Z'),
 (uuidv7(),'b004000000000012','yearbook-site','published','nsfw','active','community','2022-02-01Z','2022-02-01Z');
INSERT INTO site_addresses(id,site_id,url,kind,active)
 SELECT uuidv7(),id,'https://'||host||'.yearbook-fixture.example.com',kind,false FROM sites
 CROSS JOIN (VALUES ('old','primary'),('new','primary'),('second','alternate')) a(host,kind) WHERE public_id='b004000000000011';
INSERT INTO site_address_periods(address_id,kind,effective_from,effective_until)
 SELECT a.id,a.kind,CASE WHEN a.url LIKE '%//new.%' THEN '2024-03-01Z'::timestamptz WHEN a.url LIKE '%//old.%' THEN '2023-02-28Z' ELSE '2024-02-28Z' END,
  CASE WHEN a.url LIKE '%//old.%' THEN '2024-03-01Z'::timestamptz END
 FROM site_addresses a JOIN sites s ON s.id=a.site_id WHERE s.public_id='b004000000000011';
INSERT INTO site_web_v2_coverage(site_id,address_id,address_from,source_key,capability,scope_key,month,day_mask,first_confirmed_at,last_confirmed_at)
 SELECT s.id,a.id,p.effective_from,a.url,'web.http',repeat(sc.scope,64),'2024-02-01',1::bigint<<28,'2024-02-29Z','2024-02-29Z'
 FROM sites s JOIN site_addresses a ON a.site_id=s.id JOIN site_address_periods p ON p.address_id=a.id
 CROSS JOIN (VALUES ('a'),('b')) sc(scope) WHERE s.public_id='b004000000000011';
INSERT INTO site_operating_history(site_id,previous_status,operating_status,effective_on,confirmed_at,actor)
 SELECT id,'active','closed','2024-02-29','2024-03-15Z','Yearbook fixture' FROM sites WHERE public_id='b004000000000011';
INSERT INTO site_web_v2_changes(id,site_id,address_id,address_from,purpose,source_key,capability,scope_key,scope,fact_key,event_kind,
 prior_value,value,ruleset,prior_ruleset,observation_id,position,content_hash,observed_at,received_at)
 SELECT uuidv7(),a.site_id,a.id,p.effective_from,'primary',a.url,'web.tls',repeat('a',64),'{}','tls.certificate','change',
 '{"version":"1.2"}','{"version":"1.3"}','gofurry-evidence-1','gofurry-evidence-1',uuidv7(),1,repeat('a',64),'2024-02-29Z','2024-02-29Z'
 FROM site_addresses a JOIN site_address_periods p ON p.address_id=a.id WHERE a.url='https://old.yearbook-fixture.example.com';`)
	siteMust(t, err)
	service := catalog.New(pool).WithAssets(storage.New(platform.StorageConfig{PublicBaseURL: "https://media.yearbook.test"}))
	app := fiber.New(fiber.Config{JSONEncoder: platform.MarshalJSON})
	const previewToken = "channel-yearbook-test-token"
	for _, mode := range []struct{ name, token string }{{"sfw", ""}, {"preview", previewToken}} {
		group := app.Group("/"+mode.name, middleware.PublicVisibility(mode.token, pool))
		group.Get("/sites/yearbook", handlers.ChannelYearbook(service.SitesYearbook))
		group.Get("/games/yearbook", handlers.ChannelYearbook(func(ctx context.Context, year int32) (catalog.GamesYearbook, error) {
			return service.GamesYearbook(ctx, year, catalog.ChannelMarket{Egress: "us"})
		}))
		market := catalog.ChannelMarket{Egress: "us"}
		group.Get("/games/calendar", handlers.GameCalendar(service, market))
		group.Get("/games/calendar/tba", handlers.GameCalendarTBA(service, market))
		group.Get("/games/events/:publicID", handlers.GameEvent(service, market))
		group.Get("/games/yearbook/:section", handlers.YearbookSection(func(ctx context.Context, query catalog.ChannelYearbookQuery) (any, error) {
			return service.GamesYearbookSection(ctx, market, query)
		}))
		group.Get("/sites/yearbook/:section", handlers.YearbookSection(func(ctx context.Context, query catalog.ChannelYearbookQuery) (any, error) {
			return service.SitesYearbookSection(ctx, market, query)
		}))
	}
	get := func(path, mode string, status int, into any) string {
		t.Helper()
		req := httptest.NewRequest("GET", path, nil)
		req.Header.Set("X-GoFurry-Content-Mode", mode)
		req.Header.Set("Authorization", "Bearer "+previewToken)
		res, err := app.Test(req, fiber.TestConfig{Timeout: 6 * time.Second, FailOnTimeout: true})
		siteMust(t, err)
		defer res.Body.Close()
		if res.StatusCode != status {
			t.Fatalf("GET %s (%s): status %d, want %d", path, mode, res.StatusCode, status)
		}
		if into != nil {
			siteMust(t, json.UnmarshalRead(res.Body, into, json.MatchCaseInsensitiveNames(true)))
		}
		return res.Header.Get("Cache-Control")
	}
	req := httptest.NewRequest("GET", "/preview/games/yearbook?year=2022", nil)
	req.Header.Set("X-GoFurry-Content-Mode", "NSFW")
	res, err := app.Test(req)
	siteMust(t, err)
	_ = res.Body.Close()
	if res.StatusCode != 404 {
		t.Fatalf("untrusted content mode returned %d", res.StatusCode)
	}
	checkGameCalendarFacts(t, get)
	var games catalog.GamesYearbook
	get("/sfw/games/yearbook?year=2020", "NSFW", 200, &games)
	if games.Metrics.Released != 3 || games.Metrics.Added != 0 || *games.Months[1].Released != 1 || *games.Months[3].Released != 0 ||
		len(games.ReleaseQuarters) != 1 || games.ReleaseQuarters[0].Quarter != 2 || games.ReleaseQuarters[0].Games != 1 || games.YearPrecisionReleases != 1 ||
		slices.Contains(games.Years, 2021) || slices.Contains(games.Years, 2022) {
		t.Fatalf("unexpected release precision or visible years: %+v", games)
	}
	get("/preview/games/yearbook?year=2024&locale=zh", "", 200, &games)
	if games.Metrics.Added != 4 || games.Metrics.Released != 0 || games.Metrics.ChangedGames != 1 || games.Metrics.OfficialUpdates != 1 ||
		games.Changes["game_price_increased"] != 2 || games.Coverage.PlayerGames != 1 || games.Coverage.PlayerGameDays != 1 ||
		games.Coverage.PriceGames != 1 || games.Coverage.PriceGameDays != 1 {
		t.Fatalf("unexpected addition or changes: %+v", games)
	}
	get("/sfw/games/yearbook?year=2022", "NSFW", 404, nil)
	get("/preview/games/yearbook?year=2022", "SFW", 404, nil)
	if cache := get("/preview/games/yearbook?year=2022", "NSFW", 200, &games); cache != "private, no-store" ||
		games.Metrics.Released != 1 || *games.Months[5].Released != 1 {
		t.Fatalf("opt-in month-precision release/cache: %+v (%s)", games, cache)
	}
	var works struct {
		Total int
		After string
		Items []struct {
			PublicID      string `json:"public_id"`
			ReleaseWindow struct {
				Precision string
				Start     string `json:"window_start"`
				End       string `json:"window_end"`
			} `json:"release_window"`
		}
	}
	get("/sfw/games/yearbook/releases?year=2020", "NSFW", 200, &works)
	if works.Total != 3 || len(works.Items) != 3 || works.Items[0].ReleaseWindow.Precision != "quarter" ||
		works.Items[0].ReleaseWindow.End != "2020-06-30" || works.Items[1].ReleaseWindow.Start != "2020-02-29" ||
		works.Items[2].ReleaseWindow.Precision != "year" {
		t.Fatalf("unexpected release list or date precision: %+v", works)
	}
	get("/preview/games/yearbook/discoveries?year=2024", "SFW", 200, &works)
	if works.Total != 4 || len(works.Items) != 4 {
		t.Fatalf("unexpected discovery count: %+v", works)
	}
	get("/sfw/games/yearbook/releases?year=2022", "NSFW", 200, &works)
	if works.Total != 0 || len(works.Items) != 0 {
		t.Fatal("SFW releases exposed NSFW")
	}
	if cache := get("/preview/games/yearbook/releases?year=2022", "NSFW", 200, &works); cache != "private, no-store" ||
		works.Total != 1 || works.Items[0].ReleaseWindow.Precision != "month" {
		t.Fatalf("unexpected opt-in release: %+v (%s)", works, cache)
	}
	var updates []struct {
		ArticleID string `json:"article_id"`
		Locale    string
		Summary   string
	}
	get("/preview/games/yearbook/updates?year=2024&locale=zh", "", 200, &updates)
	if len(updates) != 1 || updates[0].Locale != "zh" || updates[0].ArticleID == "" || updates[0].Summary != "Update" {
		t.Fatalf("unexpected deduplicated localized updates: %+v", updates)
	}
	get("/preview/games/yearbook/updates?year=2024&locale=en", "", 200, &updates)
	if len(updates) != 1 || updates[0].Locale != "en" {
		t.Fatalf("unexpected localized updates: %+v", updates)
	}
	var landscape struct {
		Games      int
		Dimensions map[string]struct{ Known int }
	}
	get("/sfw/games/yearbook/landscape?year=2020&locale=zh", "", 200, &landscape)
	if landscape.Games != 3 || landscape.Dimensions["platforms"].Known != 0 || landscape.Dimensions["channels"].Known != 3 {
		t.Fatalf("unexpected landscape: %+v", landscape)
	}
	_, err = pool.Exec(ctx, `
UPDATE games SET intake_display_source=(SELECT id FROM game_sources WHERE external_key='93001') WHERE public_id='b004000000000001';
INSERT INTO game_player_daily(game_source_id,egress_region,utc_day,samples)
 SELECT g.id,'jp','2024-02-28',jsonb_build_object('0',jsonb_build_array(v.players,'2024-02-28T00:00:00Z',uuidv7(),b.id))
 FROM game_sources g JOIN collection_bindings b ON b.game_source_id=g.id
 JOIN (VALUES ('93001',10),('93002',1000),('93003',100),('93006',3000)) v(app,players) ON v.app=g.external_key;
INSERT INTO game_player_daily(game_source_id,egress_region,utc_day,samples)
 SELECT g.id,'jp','2024-03-01',jsonb_build_object('0',jsonb_build_array(2000,'2024-03-01T00:00:00Z',uuidv7(),b.id))
 FROM game_sources g JOIN collection_bindings b ON b.game_source_id=g.id WHERE g.external_key='93002';
UPDATE collection_bindings SET effective_until='2024-03-01Z'
 WHERE game_source_id=(SELECT id FROM game_sources WHERE external_key='93003');
UPDATE game_sources SET active=false WHERE external_key='93003';
INSERT INTO game_interaction_days(game_id,utc_day,detail_views,outbound_clicks)
 SELECT id,d.day::date,d.views,d.clicks FROM games g
 JOIN (VALUES ('1','2024-02-29',9,5),('1','2024-03-01',7,2),('5','2024-03-01',50,20),('1','2025-01-01',4,0)) d(n,day,views,clicks)
 ON g.public_id='b00400000000000'||d.n;
INSERT INTO steam_game_changes(binding_id,day,code,market,locale,egress,before_value,after_value,observation_id,observed_at,previous_observed_at)
 SELECT b.id,'2023-01-01'::date+i,'windows_support_added','us','en','jp','false','true',uuidv7(),
  '2023-01-01Z'::timestamptz+i*interval '1 day','2022-12-31Z'::timestamptz+i*interval '1 day'
 FROM collection_bindings b JOIN game_sources g ON g.id=b.game_source_id
 CROSS JOIN generate_series(0,13) i WHERE g.external_key='93001';`)
	siteMust(t, err)
	var players struct {
		Games, Samples, Days int
		Months               []struct {
			Games, Samples *int
			Average        *float64
		}
		Peak, Average []struct {
			Value         float64
			Samples, Days int
		}
	}
	get("/sfw/games/yearbook/players?year=2024", "NSFW", 200, &players)
	if players.Games != 2 || players.Samples != 3 || players.Days != 3 || players.Months[0].Average != nil ||
		players.Months[1].Games == nil || *players.Months[1].Games != 2 || *players.Months[1].Average != 52.5 ||
		players.Peak[0].Value != 100 || players.Average[1].Value != 5 || players.Average[1].Samples != 2 {
		t.Fatalf("unexpected cross-exit, zero, or historical player observations: %+v", players)
	}
	get("/sfw/games/yearbook?year=2024", "NSFW", 200, &games)
	if games.Coverage.PlayerGames != int64(players.Games) || games.Coverage.PlayerGameDays != int64(players.Days) {
		t.Fatalf("overview included observations from an unselected Steam source: %+v", games.Coverage)
	}
	get("/preview/games/yearbook/players?year=2024", "NSFW", 200, &players)
	if players.Games != 3 || players.Peak[0].Value != 3000 {
		t.Fatalf("unexpected opt-in player ranking: %+v", players)
	}
	var changes struct {
		Total, Games int
		After        string
		Items        []struct {
			ID       string
			Market   string
			Currency string
			Previous string `json:"previous_observed_at"`
		}
	}
	get("/preview/games/yearbook/changes?year=2024&category=price", "", 200, &changes)
	if changes.Total != 2 || changes.Games != 1 || len(changes.Items) != 2 || changes.Items[0].Currency == changes.Items[1].Currency {
		t.Fatalf("unexpected price scopes or deduplication: %+v", changes)
	}
	get("/preview/games/yearbook/changes?year=2023&category=platform", "NSFW", 200, &changes)
	if changes.Total != 14 || len(changes.Items) != 12 || changes.Items[0].Previous == "" || changes.After == "" {
		t.Fatalf("unexpected first change page: %+v", changes)
	}
	last, cursor := changes.Items[11].ID, changes.After
	page := "/games/yearbook/changes?year=2023&category=platform&after=" + cursor
	get("/sfw"+page, "NSFW", 400, nil)
	get("/preview"+page, "SFW", 400, nil)
	get("/preview"+strings.Replace(page, "category=platform", "category=price", 1), "NSFW", 400, nil)
	changes.After = ""
	get("/preview"+page, "NSFW", 200, &changes)
	if changes.Total != 14 || len(changes.Items) != 2 || changes.After != "" || changes.Items[0].ID == last {
		t.Fatalf("unexpected second change page: %+v", changes)
	}
	var attention struct {
		Views, Clicks *int
		ViewLeaders   []struct{ Value int } `json:"view_leaders"`
	}
	get("/sfw/games/yearbook/attention?year=2024", "NSFW", 200, &attention)
	if attention.Views == nil || *attention.Views != 16 || *attention.Clicks != 7 ||
		len(attention.ViewLeaders) != 1 || attention.ViewLeaders[0].Value != 16 {
		t.Fatalf("unexpected public attention: %+v", attention)
	}
	get("/preview/games/yearbook/attention?year=2024", "NSFW", 200, &attention)
	if *attention.Views != 66 || *attention.Clicks != 27 || attention.ViewLeaders[0].Value != 50 {
		t.Fatalf("unexpected opt-in attention: %+v", attention)
	}
	get("/preview/games/yearbook/attention?year=2020", "", 200, &attention)
	if attention.Views != nil || attention.Clicks != nil || len(attention.ViewLeaders) != 0 {
		t.Fatalf("unobserved attention appears as zero: %+v", attention)
	}
	get("/sfw/games/yearbook?year=2025", "", 200, &games)
	get("/sfw/games/yearbook/attention?year=2025", "", 200, &attention)
	if games.Metrics.Added != 0 || attention.Views == nil || *attention.Views != 4 || *attention.Clicks != 0 {
		t.Fatalf("attention-only year or true zero clicks were lost: %+v %+v", games, attention)
	}
	var sites catalog.SitesYearbook
	get("/sfw/sites/yearbook?year=2024", "NSFW", 200, &sites)
	if sites.Metrics.Added != 1 || sites.Metrics.Observed != 1 || sites.Metrics.OperatingChanges != 1 || sites.Metrics.TechnicalChanges != 1 ||
		sites.Metrics.AddressMigrations != 1 || sites.Coverage.SiteDays != 1 || sites.Coverage.ObservedDays != 1 || len(sites.Coverage.Days) != 366 ||
		sites.Coverage.Days[59].Day != "2024-02-29" || sites.Coverage.Days[59].Sites != 1 || sites.Coverage.Days[60].Sites != 0 {
		t.Fatalf("unexpected closed-site counts or leap day coverage: %+v", sites.Metrics)
	}
	get("/preview/sites/yearbook?year=2022", "", 404, nil)
	get("/preview/sites/yearbook?year=2022", "NSFW", 200, &sites)
	checkNativeSitesYearbookSections(t, ctx, pool, get)
	_, err = pool.Exec(ctx, `UPDATE sites SET content_rating='nsfw' WHERE public_id='b004000000000011';
 UPDATE games SET status='archived',published_at=NULL,archived_at=now() WHERE public_id='b004000000000005';`)
	siteMust(t, err)
	get("/sfw/sites/yearbook?year=2024", "NSFW", 404, nil)
	get("/preview/sites/yearbook?year=2024", "NSFW", 200, &sites)
	get("/preview/games/yearbook?year=2022", "NSFW", 404, nil)
	get("/preview/games/yearbook/players?year=2024", "NSFW", 200, &players)
	if players.Games != 2 || players.Peak[0].Value != 100 {
		t.Fatalf("archived game remained in historical rankings: %+v", players)
	}
	_, err = pool.Exec(ctx, `UPDATE games SET content_rating='nsfw' WHERE public_id='b004000000000001';
 UPDATE games SET status='draft',published_at=NULL WHERE public_id='b004000000000002';`)
	siteMust(t, err)
	get("/sfw/games/yearbook/releases?year=2020", "NSFW", 200, &works)
	if works.Total != 1 {
		t.Fatalf("old release membership after reclassification and withdrawal: %+v", works)
	}
	get("/preview/games/yearbook/releases?year=2020", "NSFW", 200, &works)
	if works.Total != 2 {
		t.Fatalf("opt-in release membership after withdrawal: %+v", works)
	}
	get("/preview/games/yearbook/updates?year=2024", "SFW", 200, &updates)
	if len(updates) != 0 {
		t.Fatalf("announcement remained visible after reclassification: %+v", updates)
	}
	get("/sfw/games/yearbook?year=2021", "", 404, nil)
	get("/sfw/sites/yearbook?year=9999", "", 404, nil)
	now := time.Now().UTC()
	get(fmt.Sprintf("/sfw/games/yearbook?year=%d", now.Year()), "", 200, &games)
	if !games.Current || games.Metrics.Released != 0 || len(games.Months) != 12 ||
		(now.Month() < time.December && games.Months[now.Month()].Added != nil) {
		t.Fatalf("unexpected current-year cutoff or future months: %+v", games)
	}
	_, err = pool.Exec(ctx, `
INSERT INTO games(id,public_id,slug,status,content_rating,published_at,first_published_at)
SELECT uuidv7(),'b00400000000003'||i,'calendar-fixture','published','sfw','2020-01-01Z','2020-01-01Z'
FROM generate_series(1,3) i;
INSERT INTO game_published_localizations(game_id,locale,name,summary,revision)
 SELECT id,'en','Calendar fixture','',1 FROM games WHERE slug='calendar-fixture';
INSERT INTO game_sources(id,game_id,platform_code,external_key,source_url)
 SELECT uuidv7(),id,'steam','9400'||right(public_id,1),'https://store.steampowered.com/app/9400'||right(public_id,1)||'/'
 FROM games WHERE slug='calendar-fixture';
INSERT INTO collection_sources(id,namespace,provider,resource_type,external_key)
 SELECT uuidv7(),'harvest-v2','steam','app',external_key FROM game_sources WHERE external_key BETWEEN '94001' AND '94003';
INSERT INTO collection_bindings(id,source_id,resource_type,game_id,game_source_id,purpose,effective_from)
 SELECT uuidv7(),s.id,'app',g.game_id,g.id,'steam','2020-01-01Z' FROM collection_sources s JOIN game_sources g USING(external_key)
 WHERE s.namespace='harvest-v2' AND s.external_key BETWEEN '94001' AND '94003';
INSERT INTO steam_game_daily_facts(binding_id,day,locale,market,egress,kind,value,observation_id,observed_at,confirmed_at,normalizer)
 SELECT b.id,'2024-09-01','en','us','us','release',data::jsonb,uuidv7(),'2024-09-01Z','2024-09-01Z',1
 FROM collection_bindings b JOIN game_sources g ON g.id=b.game_source_id JOIN (VALUES
 ('94001','{"state":"upcoming","precision":"day","exact_date":"2023-02-02"}'),
 ('94002','{"state":"upcoming","precision":"unknown"}'),
 ('94003','{"state":"available","precision":"day","exact_date":"2023-02-02"}')
 ) a(app,data) ON g.external_key=a.app;
INSERT INTO game_source_metadata(game_source_id,locale,store_country,egress_region,section,binding_id,scope_key,epoch,position,event_at,state,
 output_schema,ruleset,observation_id,content_hash,observed_at,confirmed_at,payload)
 SELECT g.id,'en','us','us','details',b.id,repeat('a',64),NULL,1,'2024-09-01Z','present',1,'gofurry-steam-1',uuidv7(),
 repeat('b',64),'2024-09-01Z','2024-09-01Z','{"name":"Calendar fixture","type":"game","genres":[{"id":"70"}]}'
 FROM game_sources g JOIN collection_bindings b ON b.game_source_id=g.id WHERE g.external_key='94003';
INSERT INTO game_events(public_id,status,localizations,content_rating,category,organizer,format,location,official_url,time_zone,start_date,end_date,cancelled)
VALUES ('b004000000000021','published','[{"locale":"en","name":"Cross-year fixture"}]','sfw','game_jam','Fixture','online','','https://example.com','Pacific/Auckland','2020-12-31','2021-01-02',true),
 ('b004000000000022','draft','[{"locale":"en","name":"Draft fixture"}]','sfw','festival','','online','','','UTC','2021-01-01','2021-01-02',false),
 ('b004000000000023','archived','[{"locale":"en","name":"Archived fixture"}]','sfw','community','','online','','','UTC','2021-01-01','2021-01-02',false);
INSERT INTO game_events(public_id,status,localizations,content_rating,category,organizer,format,location,official_url,time_zone,start_at,end_at)
VALUES ('b004000000000024','published','[{"locale":"en","name":"Timed fixture"}]','nsfw','festival','Fixture','hybrid','Fixture hall','https://example.com','Asia/Shanghai','2021-01-01T06:00:00+08:00','2021-01-01T08:00:00+08:00');`)
	siteMust(t, err)
	checkGameCalendarEvents(t, get)
	_, err = pool.Exec(ctx, `
INSERT INTO game_events(public_id,status,localizations,content_rating,category,organizer,format,location,official_url,time_zone,start_date,end_date,cancelled)
VALUES
 ('b004000000000025','published','[{"locale":"en","name":"Cross-year review"}]','sfw','game_jam','','online','','','Pacific/Auckland','2015-12-29','2016-01-03',false),
 ('b004000000000026','published','[{"locale":"en","name":"Cancelled review"}]','sfw','festival','','online','','','UTC','2017-01-01','2017-01-02',true),
 ('b004000000000027','published','[{"locale":"en","name":"Restricted review"}]','nsfw','community','','online','','','UTC','2018-01-01','2018-01-02',false),
 ('b004000000000028','published','[{"locale":"en","name":"Unfinished review"}]','sfw','community','','online','','','UTC','2019-01-01',CURRENT_DATE+30,false),
 ('b004000000000029','archived','[{"locale":"en","name":"Archived review"}]','sfw','community','','online','','','UTC','2014-01-01','2014-01-02',false);`)
	siteMust(t, err)
	for _, year := range []int{2015, 2016} {
		get(fmt.Sprintf("/sfw/games/yearbook?year=%d", year), "NSFW", 200, &games)
		if games.Metrics.Released != 0 || games.Metrics.Added != 0 || !slices.Contains(games.Years, int32(year)) {
			t.Fatalf("public event-only year missing: %+v", games)
		}
	}
	for _, year := range []int{2014, 2017, 2018, 2019} {
		get(fmt.Sprintf("/sfw/games/yearbook?year=%d", year), "NSFW", 404, nil)
	}
	get("/preview/games/yearbook?year=2018", "", 404, nil)
	if cache := get("/preview/games/yearbook?year=2018", "NSFW", 200, &games); cache != "private, no-store" {
		t.Fatalf("event-only opt-in cache: %s", cache)
	}
	_, err = pool.Exec(ctx, "UPDATE game_events SET status='draft' WHERE public_id='b004000000000025'")
	siteMust(t, err)
	get("/sfw/games/yearbook?year=2015", "", 404, nil)
}

func checkGameCalendarFacts(t *testing.T, get func(string, string, int, any) string) {
	t.Helper()
	var data catalog.GameCalendar
	get("/sfw/games/calendar?year=2020&kind=games", "NSFW", 200, &data)
	if len(data.DatedGames) != 1 || data.DatedGames[0].Day != "2020-02-29" || data.DatedGames[0].Text.Locale != "en" ||
		len(data.WindowedGames) != 2 || len(data.Events) != 0 ||
		data.WindowedGames[0].Chronology.Precision != "year" || data.WindowedGames[1].Chronology.Precision != "quarter" {
		t.Fatalf("unexpected 2020 schedule: %+v", data)
	}
	get("/sfw/games/calendar?year=2021", "", 200, &data)
	if len(data.DatedGames)+len(data.WindowedGames) != 0 {
		t.Fatal("first observation was used as an actual release date")
	}
	get("/sfw/games/calendar?year=2022&quarter=2", "NSFW", 200, &data)
	if len(data.WindowedGames) != 0 {
		t.Fatal("SFW calendar included a hidden game")
	}
	cache := get("/preview/games/calendar?year=2022&quarter=2", "NSFW", 200, &data)
	if cache != "private, no-store" || len(data.WindowedGames) != 1 || data.WindowedGames[0].Chronology.Precision != "month" {
		t.Fatalf("missing opt-in monthly release: %+v (%s)", data, cache)
	}
	get("/preview/games/calendar?year=2020&month=2&quarter=1", "", 400, nil)
	get("/sfw/games/calendar?from=2020-01-01&until=2022-01-01", "", 400, nil)
}

func checkGameCalendarEvents(t *testing.T, get func(string, string, int, any) string) {
	t.Helper()
	var data catalog.GameCalendar
	get("/sfw/games/calendar?year=2023&month=2&kind=games", "", 200, &data)
	if len(data.DatedGames) != 2 || data.DatedGames[0].Phase != "upcoming_overdue" ||
		data.DatedGames[1].Phase != "early_access" || !data.DatedGames[1].EarlyAccess {
		t.Fatalf("expected one overdue release and one Early Access schedule: %+v", data.DatedGames)
	}
	var tba catalog.GameCalendarTBA
	get("/sfw/games/calendar/tba", "", 200, &tba)
	if len(tba.Items) != 1 || tba.Items[0].Phase != "upcoming_tba" || tba.Items[0].Chronology != nil || tba.Items[0].Day != "" {
		t.Fatalf("TBA item received a calendar date: %+v", tba)
	}
	get("/sfw/games/calendar?year=2020&month=12&kind=events", "NSFW", 200, &data)
	if len(data.Events) != 1 || !data.Events[0].Cancelled || !data.Events[0].AllDay || data.Events[0].StartDate != "2020-12-31" || data.Events[0].EndDate != "2021-01-02" {
		t.Fatalf("cross-year all-day event changed dates: %+v", data.Events)
	}
	get("/preview/games/calendar?year=2021&month=1&kind=events", "NSFW", 200, &data)
	if len(data.Events) != 1 || data.Events[0].TimeStatus != "ended" || data.Events[0].Text.Locale != "en" {
		t.Fatalf("events do not respect the exclusive midnight boundary: %+v", data.Events)
	}
	get("/preview/games/calendar?year=2020&kind=events", "NSFW", 200, &data)
	if len(data.Events) != 2 || data.Events[1].StartAt == nil || data.Events[1].EndDate != "2021-01-01" || data.Events[1].StartAt.Format(time.RFC3339) != "2020-12-31T22:00:00Z" {
		t.Fatalf("timed event UTC span is incorrect: %+v", data.Events)
	}
	get("/sfw/games/events/b004000000000024", "NSFW", 404, nil)
	get("/preview/games/events/b004000000000024", "", 404, nil)
	get("/preview/games/events/b004000000000022", "NSFW", 404, nil)
	get("/preview/games/events/b004000000000023", "NSFW", 404, nil)
	var event catalog.GameEvent
	get("/preview/games/events/b004000000000024?locale=zh", "NSFW", 200, &event)
	if event.Text.Name != "Timed fixture" || event.TimeZone != "Asia/Shanghai" || event.Text.Locale != "en" || event.Format != "hybrid" {
		t.Fatalf("unexpected activity detail: %+v", event)
	}
}
