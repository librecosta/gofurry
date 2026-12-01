package management

import (
	"bytes"
	json "encoding/json/v2"
	"flag"
	"fmt"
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

func TestNativeHarvestInventoryAndIntake(t *testing.T) {
	if *harvestInventoryFixture == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	cfg, err := platform.LoadConfig(*harvestInventoryFixture)
	if err != nil || !filepath.IsAbs(*harvestInventoryFixture) || cfg.Database == nil ||
		cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_native_test") {
		t.Fatal("inventory fixture requires an absolute YAML path and dedicated loopback *_native_test database")
	}
	region := strings.ToLower(cfg.Deployment.Region)
	otherRegion, prefix := "intl", "420"
	if region == "intl" {
		otherRegion, prefix = "cn", "520"
	}
	sourceToken := "fixture_source_token_" + region + "_000000000000000000"
	otherToken := "fixture_source_token_" + otherRegion + "_000000000000000000"
	adminToken := "fixture_management_token_" + region + "_00000000000000"
	draftApp, batchApp, dismissedApp, catalogApp, unselectedApp := prefix+"1", prefix+"2", prefix+"3", prefix+"4", prefix+"5"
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
	intake := collection.NewIntake(pool)
	app := New(platform.NewLogger(io.Discard), cfg, wallpaper.New(pool, nil, true), &Operations{
		Pool: pool, Catalog: directory, Intake: intake, Region: cfg.Deployment.Region,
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
			req.Header.Set("X-LC-Region", cfg.Deployment.Region)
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
	send("POST", ops+"/games", adminToken, catalog.GameManagementEdit{SteamAppID: draftApp}, &game, 200)
	var created catalog.GameManagement
	send("GET", ops+"/games/"+game.Target, adminToken, nil, &created, 200)
	if created.Status != "draft" || len(created.Sources) != 1 {
		t.Fatalf("new game must be a Draft with its Steam source: %+v", created)
	}
	batch := map[string][]string{"app_ids": {batchApp, dismissedApp, "000" + batchApp}}
	send("POST", ops+"/operations/intake/batch", adminToken, batch, nil, 200)
	steam(draftApp, batchApp, dismissedApp)
	if err := intake.Dismiss(ctx, "steam", dismissedApp); err != nil {
		t.Fatal(err)
	}
	status, err := intake.Tick(ctx)
	if err != nil || status.State != "accepted" || status.Key != batchApp || status.GameState != "draft" {
		t.Fatalf("offline Intake did not create its Draft: %+v, %v", status, err)
	}
	steam(draftApp, batchApp)
	var local struct {
		Items []sourceIngestStatus `json:"items"`
	}
	send("GET", ops+"/games/"+game.Target+"/source-status", adminToken, nil, &local, 200)
	if len(local.Items) != 1 || local.Items[0].SourceKey != draftApp || local.Items[0].State != "awaiting_result" {
		t.Fatalf("unexpected local source status: %+v", local)
	}

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/internal/v2/discovery/steam/catalog" || r.Method != http.MethodGet || r.Header.Get("Authorization") != "Bearer "+sourceToken {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprintf(w, `[{"app_id":%s,"name":"Fox Welcome","last_modified":1780000000,"price_change_number":"0","observed_at":"2026-11-25T00:00:00Z"},
		{"app_id":%s,"name":"Unrelated Product","last_modified":1780000000,"price_change_number":"0","observed_at":"2026-11-25T00:00:00Z"}]`, catalogApp, unselectedApp)
	}))
	defer upstream.Close()
	discovery := collection.NewDiscovery(pool, &platform.HarvestConfig{URL: upstream.URL, ResultsToken: sourceToken,
		Discovery: &platform.DiscoveryConfig{Namespace: "inventory_fixture", PageSize: 4, CandidatesPerDay: 2, ScanInterval: time.Minute, PollInterval: time.Second}}, intake)
	defer discovery.Close()
	for range 3 {
		if err := discovery.Tick(ctx); err != nil {
			t.Fatal(err)
		}
	}
	steam(draftApp, batchApp, catalogApp)
	if status, err := intake.Tick(ctx); err != nil || status.Key != catalogApp || status.Reason != "awaiting_details" {
		t.Fatalf("selected catalog intake did not enter periodic collection: %+v, %v", status, err)
	}
	send("POST", ops+"/operations/intake", adminToken, intakeInput{AppID: catalogApp, Action: "submit"}, nil, 200)
	if status, err := intake.Tick(ctx); err != nil || status.Key != catalogApp || status.GameState != "draft" {
		t.Fatalf("explicit admission did not promote the existing waiting candidate: %+v, %v", status, err)
	}

	origin := "https://" + region + ".example.com/"
	for _, address := range []string{origin + "atelier?lang=zh", origin + "guide", "http://127.0.0.1/local"} {
		_, err := directory.CreateSite(ctx, catalog.SiteInput{Editorial: catalog.Editorial{Slug: "fixture-site"},
			Addresses: []catalog.Address{{Kind: "primary", URL: address}}})
		if err != nil {
			t.Fatal(err)
		}
	}
	web(origin)
	if _, err := pool.Exec(ctx, "UPDATE site_addresses SET active=false"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "UPDATE game_sources SET active=false WHERE external_key=$1", draftApp); err != nil {
		t.Fatal(err)
	}
	web()
	steam(batchApp, catalogApp)
}
