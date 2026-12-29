package management

import (
	"bytes"
	json "encoding/json/v2"
	"flag"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/collection"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/wallpaper"
)

var harvestInventoryFixture = flag.String("native-harvest-inventory-config", "", "explicit dedicated PostgreSQL fixture YAML")

func TestNativeHarvestInventory(t *testing.T) {
	if *harvestInventoryFixture == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	cfg, err := platform.LoadConfig(*harvestInventoryFixture)
	if err != nil || !filepath.IsAbs(*harvestInventoryFixture) || cfg.Database == nil ||
		cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_native_test") {
		t.Fatal("inventory fixture requires an absolute YAML path and dedicated loopback *_native_test database")
	}
	region := "single"
	otherRegion, prefix := "other", "420"
	sourceToken := "fixture_source_token_" + region + "_000000000000000000"
	otherToken := "fixture_source_token_" + otherRegion + "_000000000000000000"
	draftApp, batchApp, dismissedApp := prefix+"1", prefix+"2", prefix+"3"
	adminToken := "fixture_management_token_" + region + "_00000000000000"
	cfg.Management = &platform.ManagementConfig{Token: adminToken, HarvestSourceToken: sourceToken}
	ctx := t.Context()
	if err := database.Migrate(ctx, *cfg.Database, "../../migrations", "up", io.Discard); err != nil {
		t.Fatal(err)
	}
	pool, err := database.Open(ctx, *cfg.Database)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	directory := catalog.New(pool)
	center := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/internal/v2/product/steam/collection-progress":
			if r.URL.Query().Get("sources") != draftApp {
				t.Error("wrong progress scope")
			}
			_ = json.MarshalWrite(w, []collection.SteamProgressItem{
				{SourceKey: draftApp, Kind: "steam.price", State: "completed", ResultPosition: 12},
				{SourceKey: draftApp, Kind: "steam.assets", State: "completed", ResultPosition: 11},
			})
		case "/internal/v2/product/steam/collection-requests":
			var request collection.OnDemandInput
			if json.UnmarshalRead(r.Body, &request) != nil || !slices.Equal(request.SourceKeys, []string{draftApp}) ||
				!slices.Equal(request.Kinds, []string{"steam.price"}) || request.Execution != "manual" || !request.Refresh {
				t.Errorf("unexpected manual refresh %+v", request)
			}
			_ = json.MarshalWrite(w, collection.OnDemandStatus{ID: uuid.NewV7().String(), State: "pending"})
		default:
			t.Error("unexpected center read", r.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer center.Close()
	consumer := collection.NewV2Consumer(pool, collection.V2ConsumerConfig{URL: center.URL})
	defer consumer.Close()
	app := New(platform.NewLogger(io.Discard), cfg, wallpaper.New(pool, nil, true), &Operations{
		Pool: pool, Catalog: directory, Harvest: consumer,
	})
	address := siteListen(t, app)
	client := &http.Client{Transport: &http.Transport{}, Timeout: 6 * time.Second}
	defer client.CloseIdleConnections()
	send := func(method, path, token string, input, output any, status int) {
		t.Helper()
		body, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		req, err := http.NewRequestWithContext(ctx, method, address+path, bytes.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		if token == adminToken {
			req.Header.Set("X-Request-ID", uuid.NewV7().String())
			req.Header.Set("X-LC-Actor-ID", uuid.NewV7().String())
			req.Header.Set("X-LC-Actor-Name", "Inventory Fixture")
			req.Header.Set("X-LC-Actor-Role", "owner")
		}
		res, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != status {
			body, _ := io.ReadAll(io.LimitReader(res.Body, 1000))
			t.Fatalf("%s %s returned %d: %s", method, path, res.StatusCode, body)
		}
		if output != nil {
			if err := json.UnmarshalRead(res.Body, output); err != nil {
				t.Fatal(err)
			}
		}
	}
	const steamPath = "/internal/v2/harvest/sources/steam"
	const webPath = "/internal/v2/harvest/sources/web"
	const ops = "/internal/v1/ops"
	send("GET", steamPath, "", nil, nil, http.StatusUnauthorized)
	send("GET", steamPath, adminToken, nil, nil, http.StatusUnauthorized)
	send("GET", steamPath, otherToken, nil, nil, http.StatusUnauthorized)
	send("GET", webPath, otherToken, nil, nil, http.StatusUnauthorized)
	send("GET", ops+"/overview", sourceToken, nil, nil, http.StatusUnauthorized)
	send("GET", webPath+"?after=anything", sourceToken, nil, nil, http.StatusBadRequest)
	steam := func(want ...string) {
		t.Helper()
		var roster struct {
			AppIDs []string `json:"app_ids"`
		}
		send("GET", steamPath, sourceToken, nil, &roster, 200)
		if roster.AppIDs == nil || !slices.Equal(roster.AppIDs, want) {
			t.Fatalf("Steam roster = %v, want %v", roster.AppIDs, want)
		}
	}
	web := func(want ...string) {
		t.Helper()
		var roster struct {
			URLs []string `json:"urls"`
		}
		send("GET", webPath, sourceToken, nil, &roster, 200)
		if roster.URLs == nil || !slices.Equal(roster.URLs, want) {
			t.Fatalf("Web roster = %v, want %v", roster.URLs, want)
		}
	}
	steam()
	web()

	var game catalog.ManagementResult
	send("POST", ops+"/games", adminToken, catalog.GameManagementEdit{SteamAppID: draftApp, Information: &catalog.GameInformation{OfficialLinks: []catalog.SiteOfficialLink{
		{Kind: "official", URL: "https://game.example.org/#start"},
		{Kind: "custom", EN: "Support", ZH: "技术支持", URL: "https://game.example.org/help"},
	}}, Localizations: []catalog.Localization{{Locale: "en", Name: "Editorial draft"}}}, &game, 200)
	var created catalog.GameManagement
	send("GET", ops+"/games/"+game.Target, adminToken, nil, &created, 200)
	if created.Status != "draft" || len(created.Sources) != 1 || len(created.Information.OfficialLinks) != 2 || created.Information.OfficialLinks[0].URL != "https://game.example.org/#start" || created.Information.OfficialLinks[1].EN != "Support" {
		t.Fatalf("new game must be a Draft with its Steam source: %+v", created)
	}
	send("POST", ops+"/operations/intake/batch", adminToken, map[string][]string{"app_ids": {dismissedApp}}, nil, 404)
	send("POST", ops+"/games", adminToken, catalog.GameManagementEdit{SteamAppID: batchApp, Localizations: []catalog.Localization{{Locale: "en", Name: "Batch draft"}}}, nil, 200)
	steam(draftApp, batchApp)
	if _, err := pool.Exec(ctx, `INSERT INTO harvest_v2_result_sync (provider,cursor,position,history_target) VALUES ('steam','private-cursor',11,17)`); err != nil {
		t.Fatal(err)
	}
	var local struct {
		Consumer struct {
			Position int64  `json:"position"`
			Target   int64  `json:"history_target"`
			Cursor   string `json:"cursor"`
		} `json:"consumer"`
		Items []sourceIngestStatus `json:"items"`
	}
	send("GET", ops+"/games/"+game.Target+"/source-status", adminToken, nil, &local, 200)
	if local.Consumer.Position != 11 || local.Consumer.Target != 17 || local.Consumer.Cursor != "" {
		t.Fatal("expected committed coverage without a cursor token")
	}
	if len(local.Items) != 1 || local.Items[0].SourceKey != draftApp || local.Items[0].State != "awaiting_result" {
		t.Fatalf("unexpected local source status: %+v", local)
	}
	var status struct {
		Progress []collection.SteamProgressItem `json:"collection_progress"`
	}
	send("GET", ops+"/games/"+game.Target+"/source-status?progress=1", adminToken, nil, &status, 200)
	if len(status.Progress) != 2 || status.Progress[0].State != "syncing" || status.Progress[1].State != "completed" {
		t.Fatalf("wrong visibility of committed items: %+v", status)
	}
	retry := collectSelection{SourceKey: batchApp, Kinds: []string{"steam.price"}, Refresh: true}
	send("POST", ops+"/games/"+game.Target+"/collection", adminToken, retry, nil, 400)
	retry.SourceKey = draftApp
	send("POST", ops+"/games/"+game.Target+"/collection", adminToken, retry, nil, 200)

	send("GET", ops+"/operations/discovery", adminToken, nil, nil, 404)
	origin := "https://" + region + ".example.com/"
	var members []catalog.ManagementResult
	for _, address := range []string{origin + "atelier?lang=zh", origin + "guide", "http://127.0.0.1/local"} {
		row, err := directory.CreateSite(ctx, catalog.SiteInput{Editorial: catalog.Editorial{Slug: "fixture-site"},
			Addresses: []catalog.Address{{Kind: "primary", URL: address}}})
		if err != nil {
			t.Fatal(err)
		}
		members = append(members, catalog.ManagementResult{Target: row.PublicID, Revision: row.Revision})
	}
	web(origin)
	setOperating := func(i int, status, address string) {
		t.Helper()
		member := &members[i]
		send("PATCH", ops+"/sites/"+member.Target, adminToken, catalog.SiteManagementEdit{
			Revision: member.Revision, OperatingStatus: status,
			Addresses: []catalog.Address{{Kind: "primary", URL: address}},
		}, member, 200)
	}
	setOperating(0, "closed", origin+"atelier?lang=zh")
	send("GET", ops+"/sites/"+members[0].Target+"/source-status", adminToken, nil, &local, 200)
	if len(local.Items) != 1 || local.Items[0].State != "inactive" {
		t.Fatalf("closed Site source still active: %+v", local)
	}
	web(origin)
	setOperating(1, "closed", origin+"guide")
	web()
	setOperating(0, "suspended", origin+"atelier?lang=zh")
	web(origin)
	if _, err := pool.Exec(ctx, "UPDATE site_addresses SET active=false"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "UPDATE game_sources SET active=false WHERE external_key=$1", draftApp); err != nil {
		t.Fatal(err)
	}
	web()
	steam(batchApp)
}
