package management

import (
	"bytes"
	"context"
	json "encoding/json/v2"
	"io"
	"net"
	"net/http"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/handlers"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/wallpaper"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
)

func TestNativeSiteIntake(t *testing.T) {
	if *harvestInventoryFixture == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	cfg, err := platform.LoadConfig(*harvestInventoryFixture)
	siteMust(t, err)
	if !filepath.IsAbs(*harvestInventoryFixture) || cfg.Database == nil ||
		cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_native_test") {
		t.Fatal("site intake requires an absolute YAML path and a dedicated loopback *_native_test database")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 40*time.Second)
	defer cancel()
	siteMust(t, database.Migrate(ctx, *cfg.Database, "../../migrations", "up", io.Discard))
	pool, err := database.Open(ctx, *cfg.Database)
	siteMust(t, err)
	defer pool.Close()

	token, actor := uuid.NewV7().String()+uuid.NewV7().String(), uuid.NewV7().String()
	cfg.Management = &platform.ManagementConfig{Token: token}
	sites := catalog.New(pool)
	admin := New(platform.NewLogger(io.Discard), cfg, wallpaper.New(pool, nil, true), &Operations{Pool: pool, Catalog: sites})
	api := fiber.New(fiber.Config{JSONEncoder: platform.MarshalJSON})
	nav := navigation.New(pool)
	api.Get("/api/v1/sites/directory", handlers.NavigationDirectory(nav))
	api.Get("/api/v1/sites/:publicID", handlers.SiteDetail(sites, nav, yearbook.New(pool), false))
	adminURL, apiURL := siteListen(t, admin), siteListen(t, api)
	client := &http.Client{Transport: &http.Transport{}, Timeout: 6 * time.Second}
	defer client.CloseIdleConnections()
	request := func(method, origin, path, role string, payload any, want int, into any) {
		t.Helper()
		body, err := json.Marshal(payload)
		siteMust(t, err)
		req, err := http.NewRequestWithContext(ctx, method, origin+path, bytes.NewReader(body))
		siteMust(t, err)
		req.Header.Set("Content-Type", "application/json")
		if role != "" {
			req.Header.Set("Authorization", "Bearer "+token)
			req.Header.Set("X-LC-Actor-ID", actor)
			req.Header.Set("X-LC-Actor-Name", "Test administrator")
			req.Header.Set("X-LC-Actor-Role", role)
			req.Header.Set("X-Request-ID", uuid.NewV7().String())
		}
		response, err := client.Do(req)
		siteMust(t, err)
		defer response.Body.Close()
		if response.StatusCode != want {
			data, _ := io.ReadAll(io.LimitReader(response.Body, 4096))
			t.Fatalf("%s %s returned %d, want %d: %s", method, path, response.StatusCode, want, data)
		}
		if into != nil {
			siteMust(t, json.UnmarshalRead(response.Body, into))
		}
	}
	const mgmt = "/internal/v1/ops/sites"
	intake := map[string]any{
		"addresses":        []catalog.Address{{Kind: "primary", URL: "www.例子.example"}},
		"primary_category": "gallery",
		"localizations":    []catalog.Localization{{Locale: "zh", Name: "网站画册"}},
	}
	var created catalog.ManagementResult
	request("POST", adminURL, mgmt, "developer", intake, 403, nil)
	request("POST", adminURL, mgmt, "owner", intake, 200, &created)
	const owner = "/internal/v1/ops/catalog/owner?platform="
	var found struct {
		PublicID string `json:"public_id"`
	}
	request("GET", adminURL, owner+"site&url=http://www.xn--fsqu00a.example/", "owner", nil, 200, &found)
	if found.PublicID != created.Target {
		t.Fatal("missing website owner")
	}
	var detail catalog.SiteManagement
	request("GET", adminURL, mgmt+"/"+created.Target, "owner", nil, 200, &detail)
	if detail.Status != catalog.Draft || detail.Slug != "xn-fsqu00a-example" || detail.Primary != "gallery" ||
		len(detail.Localizations) != 1 || detail.Localizations[0].Name != "网站画册" || !catalog.ValidPublicID(created.Target) ||
		len(detail.Addresses) != 1 || detail.Addresses[0].Url != "https://www.xn--fsqu00a.example" {
		t.Fatalf("unexpected new draft: %+v", detail)
	}
	intake["addresses"] = []catalog.Address{{Kind: "primary", URL: "http://www.xn--fsqu00a.example/"}}
	var duplicate struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	request("POST", adminURL, mgmt, "owner", intake, 409, &duplicate)
	if !strings.HasSuffix(duplicate.Error.Message, created.Target) {
		t.Fatal("duplicate error did not identify the existing site")
	}

	// Two independent paths can share an Origin. Closing or archiving a Site
	// releases its address claim without transferring its stable identity.
	intake["addresses"] = []catalog.Address{{Kind: "primary", URL: "https://www.xn--fsqu00a.example:443/second?project=2"}}
	var original, replacement catalog.ManagementResult
	request("POST", adminURL, mgmt, "owner", intake, 200, &original)
	request("POST", adminURL, mgmt+"/"+original.Target+"/archive", "owner", publication{Revision: original.Revision}, 200, &original)
	request("POST", adminURL, mgmt, "owner", intake, 409, &duplicate)
	if duplicate.Error.Message != "site address has history: "+original.Target {
		t.Fatalf("expected a history prompt: %s", duplicate.Error.Message)
	}
	intake["create_with_address_history"] = true
	request("POST", adminURL, mgmt, "owner", intake, 200, &replacement)
	if replacement.Target == original.Target {
		t.Fatal("address reuse replaced the historical site identity")
	}
	request("POST", adminURL, mgmt+"/"+original.Target+"/restore_draft", "owner", publication{Revision: original.Revision}, 200, &original)
	request("POST", adminURL, mgmt+"/"+original.Target+"/publish", "owner", publication{Revision: original.Revision, ContentRating: "sfw"}, 409, &duplicate)
	if duplicate.Error.Message != "site address already exists: "+replacement.Target {
		t.Fatalf("restored Draft bypassed the live claim: %s", duplicate.Error.Message)
	}
	request("GET", adminURL, mgmt+"/"+original.Target, "owner", nil, 200, &detail)
	if detail.Status != catalog.Draft || detail.PreviouslyPublished || detail.Rating != "unreviewed" || detail.Revision != original.Revision {
		t.Fatalf("unexpected restore Draft: %+v", detail)
	}
	archiveSources, err := dbgen.New(pool).HarvestFirstSources(ctx, dbgen.HarvestFirstSourcesParams{Provider: "web", Ids: []string{original.Target}})
	siteMust(t, err)
	if len(archiveSources) != 0 {
		t.Fatalf("conflicted Draft was registered for collection: %v", archiveSources)
	}
	var previousClaim, currentClaim bool
	siteMust(t, pool.QueryRow(ctx, `SELECT
 EXISTS (SELECT 1 FROM sites s JOIN site_addresses a ON a.site_id=s.id
  JOIN site_address_periods p ON p.address_id=a.id WHERE s.public_id=$1 AND p.effective_until IS NOT NULL),
 EXISTS (SELECT 1 FROM sites s JOIN site_addresses a ON a.site_id=s.id
  JOIN site_address_periods p ON p.address_id=a.id WHERE s.public_id=$2 AND p.effective_until IS NULL)`,
		original.Target, replacement.Target).Scan(&previousClaim, &currentClaim))
	if !previousClaim || !currentClaim {
		t.Fatal("address reuse did not preserve the former claim and open the new claim")
	}
	delete(intake, "create_with_address_history")

	var changed catalog.ManagementResult
	edit := catalog.SiteManagementEdit{Revision: created.Revision, Primary: "gallery", Secondary: []string{"resources"}, Tags: []string{"portfolio", "tutorial"},
		Addresses: []catalog.Address{{Kind: "primary", URL: "https://another.example/path"}},
		Localizations: []catalog.SiteLocalization{
			{Localization: catalog.Localization{Locale: "zh", Name: "画册新名称", Summary: "中文简介"}},
			{Localization: catalog.Localization{Locale: "en", Name: "Gallery", Summary: "English summary"}},
		},
	}
	for _, addresses := range [][]catalog.Address{
		{{Kind: "primary", URL: "http://www.xn--fsqu00a.example/second?project=2"}},
		{{Kind: "primary", URL: "https://another.example/path"}, {Kind: "alternate", URL: "https://www.例子.example:443/second?project=2"}},
	} {
		attempt := edit
		attempt.Addresses = addresses
		request("PATCH", adminURL, mgmt+"/"+created.Target, "owner", attempt, 409, &duplicate)
		if !strings.HasSuffix(duplicate.Error.Message, replacement.Target) {
			t.Fatalf("edit did not use the same ownership check: %s", duplicate.Error.Message)
		}
	}
	request("PATCH", adminURL, mgmt+"/"+created.Target, "owner", edit, 200, &changed)
	request("GET", adminURL, mgmt+"/"+created.Target, "owner", nil, 200, &detail)
	if detail.Slug != "xn-fsqu00a-example" || detail.PublicID != created.Target ||
		len(detail.Localizations) != 2 || detail.Localizations[0].Summary != "English summary" || detail.Localizations[1].Summary != "中文简介" ||
		!slices.Equal(detail.Tags, edit.Tags) || !slices.Equal(detail.Secondary, edit.Secondary) {
		t.Fatalf("edit lost stable identity or bilingual data: %+v", detail)
	}

	operation := func(id, action string, rev int64, rating string, status int) catalog.ManagementResult {
		t.Helper()
		var result catalog.ManagementResult
		op := publication{Revision: rev, ContentRating: rating}
		if status != http.StatusOK {
			request("POST", adminURL, mgmt+"/"+id+"/"+action, "owner", op, status, nil)
			return result
		}
		request("POST", adminURL, mgmt+"/"+id+"/"+action, "owner", op, status, &result)
		return result
	}
	edit.Revision, edit.Primary, edit.Secondary = changed.Revision, "", nil
	request("PATCH", adminURL, mgmt+"/"+created.Target, "owner", edit, 200, &changed)
	operation(created.Target, "publish", changed.Revision, "sfw", 422)
	request("GET", adminURL, mgmt+"/"+created.Target, "owner", nil, 200, &detail)
	if detail.Status != catalog.Draft || detail.Rating != "unreviewed" || detail.Revision != changed.Revision {
		t.Fatal("failed publication changed the site or its review")
	}
	edit.Revision, edit.Primary = detail.Revision, "gallery"
	request("PATCH", adminURL, mgmt+"/"+created.Target, "owner", edit, 200, &changed)
	operation(created.Target, "publish", changed.Revision, "", 422)
	published := operation(created.Target, "publish", changed.Revision, "sfw", 200)

	intake["addresses"] = []catalog.Address{{Kind: "primary", URL: "https://www.xn--fsqu00a.example/other"}}
	intake["localizations"] = []catalog.Localization{{Locale: "zh", Name: "相关站点"}, {Locale: "en", Name: "Related site", Summary: "English summary"}}
	intake["primary_category"], intake["tags"] = "community", edit.Tags
	var related catalog.ManagementResult
	request("POST", adminURL, mgmt, "owner", intake, 200, &related)
	request("GET", adminURL, mgmt+"/"+related.Target, "owner", nil, 200, &detail)
	if related.Target == created.Target || detail.Slug != "xn-fsqu00a-example" || len(detail.Localizations) != 2 ||
		detail.Localizations[0].Name != "Related site" || detail.Localizations[0].Summary != "English summary" {
		t.Fatal("same-host paths with different IDs or localized copy were lost")
	}
	operation(related.Target, "publish", related.Revision, "sfw", 200)
	var listings navigation.Directory
	request("GET", apiURL, "/api/v1/sites/directory?locale=en&tags=portfolio", "", nil, 200, &listings)
	if listings.Total != 2 {
		t.Fatal("published sites lost tag filtering")
	}
	request("GET", apiURL, "/api/v1/sites/directory?language=en", "", nil, 400, nil)
	var recommendations struct {
		Items []navigation.Card `json:"related"`
	}
	request("GET", apiURL, "/api/v1/sites/"+created.Target, "", nil, 200, &recommendations)
	if len(recommendations.Items) != 1 || recommendations.Items[0].PublicID != related.Target {
		t.Fatal("shared tags did not produce a related site")
	}
	withdrawn := operation(created.Target, "unpublish", published.Revision, "", 200)
	request("GET", apiURL, "/api/v1/sites/directory?tags=portfolio", "", nil, 200, &listings)
	if listings.Total != 1 {
		t.Fatal("withdrawn site remained in navigation")
	}
	restored := operation(created.Target, "restore", withdrawn.Revision, "", 200)
	request("GET", apiURL, "/api/v1/sites/directory?tags=portfolio", "", nil, 200, &listings)
	if listings.Total != 2 {
		t.Fatal("restored site did not return to navigation")
	}
	var firstPublished time.Time
	siteMust(t, pool.QueryRow(ctx, "SELECT first_published_at FROM sites WHERE public_id=$1", created.Target).Scan(&firstPublished))
	archived := operation(created.Target, "archive", restored.Revision, "", 200)
	draft := operation(created.Target, "restore_draft", archived.Revision, "", 200)
	request("GET", adminURL, mgmt+"/"+created.Target, "owner", nil, 200, &detail)
	if detail.Status != catalog.Draft || !detail.PreviouslyPublished || detail.Rating != "sfw" {
		t.Fatal("restore Draft lost the published site's review or history")
	}
	operation(created.Target, "restore", draft.Revision, "", 200)
	var unchanged time.Time
	siteMust(t, pool.QueryRow(ctx, "SELECT first_published_at FROM sites WHERE public_id=$1", created.Target).Scan(&unchanged))
	if !firstPublished.Equal(unchanged) {
		t.Fatal("restore published changed the first publication")
	}
	var decisions int
	siteMust(t, pool.QueryRow(ctx, `SELECT count(*) FROM catalog_publication_decisions d JOIN management_operations m ON m.request_id=d.management_request_id
WHERE d.reason LIKE 'System: Site%' AND m.target=$1 AND d.actor=m.actor_id::text AND d.revision=m.revision`, created.Target).Scan(&decisions))
	if decisions != 6 {
		t.Fatal("status transitions did not record a generated audit linked to the authenticated request")
	}
	// Check candidate limits and batch edits on the migrated fixture.
	_, err = pool.Exec(ctx, `WITH added AS (
 INSERT INTO sites (id,public_id,slug,status,published_at,content_rating,primary_category,secondary_categories)
 SELECT uuidv7(),lpad(n::text,16,'0'),'featured-test','published',now(),'sfw','gallery',
 CASE n WHEN 2 THEN ARRAY['resources'] ELSE ARRAY['community'] END
 FROM generate_series(2,8) AS n RETURNING id
) INSERT INTO site_localizations (site_id,locale,name,summary)
 SELECT id,'en','Test featured candidate','' FROM added`)
	siteMust(t, err)
	var candidates struct {
		Items []dbgen.ManagementSitesRow `json:"items"`
		Next  string                     `json:"next"`
	}
	search := mgmt + "?q=featured&status=published&rating=sfw&limit=6"
	request("GET", adminURL, search, "owner", nil, 200, &candidates)
	if len(candidates.Items) != 6 || candidates.Next != candidates.Items[5].PublicID {
		t.Fatalf("incorrect candidate page: %+v", candidates)
	}
	first, second := candidates.Items[0], candidates.Items[1]
	request("GET", adminURL, search+"&after="+candidates.Next, "owner", nil, 200, &candidates)
	if len(candidates.Items) != 1 || candidates.Next != "" {
		t.Fatalf("incorrect last candidate page: %+v", candidates)
	}
	request("GET", adminURL, mgmt+"?limit=31", "owner", nil, 400, nil)
	var numbered struct {
		Page     int `json:"page"`
		PageSize int `json:"page_size"`
		Total    int `json:"total"`
		Items    []struct {
			PublicID string `json:"public_id"`
		} `json:"items"`
	}
	request("GET", adminURL, mgmt+"?page=2&q=featured&status=published&rating=sfw&operating_status=active", "owner", nil, 200, &numbered)
	if numbered.Page != 1 || numbered.Total != 7 || len(numbered.Items) != 7 || numbered.PageSize != 30 {
		t.Fatalf("sites: %+v", numbered)
	}
	request("GET", adminURL, mgmt+"?page=1&limit=6", "owner", nil, 400, nil)
	const games = "/internal/v1/ops/games"
	request("GET", adminURL, games+"?page=0", "owner", nil, 400, nil)
	request("GET", adminURL, games+"?page=1&after="+first.PublicID, "owner", nil, 400, nil)
	_, err = pool.Exec(ctx, `WITH batch AS (
 INSERT INTO games (id,public_id,slug) SELECT uuidv7(),lpad(n::text,16,'0'),'game-'||n FROM generate_series(101,163) n RETURNING id,public_id
 ), names AS (
 INSERT INTO game_localizations (game_id,locale,name,summary) SELECT id,'en','Paged test','' FROM batch
 ) INSERT INTO game_sources (id,game_id,platform_code,external_key,source_url)
 SELECT uuidv7(),id,'steam',public_id::int::text,'https://store.steampowered.com/app/'||public_id::int||'/' FROM batch`)
	siteMust(t, err)
	_, err = pool.Exec(ctx, `INSERT INTO game_sources (id,game_id,platform_code,external_key,source_url)
 SELECT uuidv7(),id,'itch_io','example.itch.io/demo','https://example.itch.io/demo' FROM games WHERE public_id='0000000000000101'`)
	siteMust(t, err)
	for _, key := range []string{"steam&url=https://store.steampowered.com/app/101/", "itch_io&url=https://example.itch.io/demo/"} {
		request("GET", adminURL, owner+key, "operator", nil, 200, &found)
		if found.PublicID != "0000000000000101" {
			t.Fatal("missing source owner", key)
		}
	}
	request("GET", adminURL, games+"?q=paged&status=draft&platform=steam&page=3", "owner", nil, 200, &numbered)
	if numbered.Page != 3 || numbered.Total != 63 || len(numbered.Items) != 3 || numbered.Items[0].PublicID != "0000000000000161" {
		t.Fatalf("games: %+v", numbered)
	}
	request("GET", adminURL, games+"?q=paged&platform=itch_io&page=99", "owner", nil, 200, &numbered)
	if numbered.Page != 1 || numbered.Total != 1 || len(numbered.Items) != 1 {
		t.Fatalf("filtered: %+v", numbered)
	}
	request("GET", adminURL, games+"?q=paged&status=published&page=9", "owner", nil, 200, &numbered)
	if numbered.Page != 1 || numbered.Total != 0 || len(numbered.Items) != 0 {
		t.Fatalf("empty: %+v", numbered)
	}
	batch := catalog.BulkSiteEdit{Sites: []catalog.RevisionedSite{{PublicID: first.PublicID, Revision: first.Revision}, {PublicID: second.PublicID, Revision: second.Revision}},
		Categories: &catalog.SiteCategories{Primary: "community", KeepSecondary: true}}
	request("POST", adminURL, mgmt+"/bulk", "owner", batch, 422, nil)
	// Reusing the original revisions verifies rollback, including the first update.
	batch.Categories.Primary = "knowledge"
	request("POST", adminURL, mgmt+"/bulk", "owner", batch, 200, nil)
	wantSecondary := [][]string{{"resources"}, {"community"}}
	for i, target := range batch.Sites {
		request("GET", adminURL, mgmt+"/"+target.PublicID, "owner", nil, 200, &detail)
		if detail.Primary != "knowledge" || !slices.Equal(detail.Secondary, wantSecondary[i]) {
			t.Fatalf("primary-only batch edited existing categories: %+v", detail)
		}
		batch.Sites[i].Revision = detail.Revision
	}
	batch.Categories = &catalog.SiteCategories{Primary: "knowledge", Secondary: []string{}}
	request("POST", adminURL, mgmt+"/bulk", "owner", batch, 200, nil)
	request("GET", adminURL, mgmt+"/"+first.PublicID, "owner", nil, 200, &detail)
	if len(detail.Secondary) != 0 {
		t.Fatal("explicit empty selection did not clear secondary categories")
	}
	feature := mgmt + "/features"
	featureInput := catalog.SiteFeaturesEdit{Revision: 1, FeaturedSites: []string{first.PublicID}}
	request("PUT", adminURL, feature, "developer", featureInput, 403, nil)
	request("PUT", adminURL, feature, "operator", featureInput, 200, &changed)
	request("PUT", adminURL, feature, "owner", featureInput, 409, nil)
	request("PUT", adminURL, feature, "owner", catalog.SiteFeaturesEdit{Revision: changed.Revision, FeaturedSites: []string{}}, 200, &changed)
	var cleared bool
	siteMust(t, pool.QueryRow(ctx, `SELECT cardinality(featured_sites)=0 AND revision=3 AND EXISTS (
SELECT FROM management_operations WHERE action='site.feature' AND target='sites' AND revision=3 AND actor_id::text=$1
) FROM site_navigation_editorial`, actor).Scan(&cleared))
	request("GET", adminURL, mgmt+"/"+first.PublicID, "developer", nil, 200, &detail)
	rating := map[string]any{"revision": detail.Revision, "rating": "nsfw"}
	request("POST", adminURL, mgmt+"/"+first.PublicID+"/policy", "developer", rating, 403, nil)
	request("POST", adminURL, mgmt+"/"+first.PublicID+"/policy", "operator", rating, 200, nil)
	var locked navigation.SiteProfile
	request("GET", apiURL, "/api/v1/sites/"+first.PublicID, "", nil, 200, &locked)
	if !locked.Restricted || locked.PrimaryCategory != detail.Primary || len(locked.Yearbooks) != 0 {
		t.Fatal("rating change lost the published taxonomy or exposed private details")
	}
	if !cleared {
		t.Fatal("clearing the editorial list did not record the operator receipt")
	}
}

func siteListen(t *testing.T, app *fiber.App) string {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	siteMust(t, err)
	done := make(chan error, 1)
	go func() { done <- app.Listener(listener, fiber.ListenConfig{DisableStartupMessage: true}) }()
	t.Cleanup(func() {
		_ = app.ShutdownWithTimeout(time.Second)
		_ = listener.Close()
		if err := <-done; err != nil {
			t.Errorf("stop isolated HTTP service: %v", err)
		}
	})
	return "http://" + listener.Addr().String()
}

func siteMust(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
