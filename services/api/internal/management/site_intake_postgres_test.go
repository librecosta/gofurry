package management

import (
	"bytes"
	"context"
	json "encoding/json/v2"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/handlers"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/wallpaper"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
)

var siteIntakeConfig = flag.String("site-intake-config", "", "absolute path to the native development YAML")

func TestSiteIntakePostgresHTTP(t *testing.T) {
	if *siteIntakeConfig == "" {
		t.Skip("pass -site-intake-config to check the Site contract in PostgreSQL temporary tables")
	}
	cfg, err := platform.LoadConfig(*siteIntakeConfig)
	siteMust(t, err)
	if !filepath.IsAbs(*siteIntakeConfig) || cfg.Database == nil || cfg.Database.Host != "127.0.0.1" ||
		!strings.HasSuffix(cfg.Database.Name, "_native_test") || cfg.Management == nil {
		t.Fatal("expected an explicit loopback native fixture configuration")
	}
	opts, err := database.PoolConfig(*cfg.Database)
	siteMust(t, err)
	opts.MinConns, opts.MaxConns = 0, 1
	migration, err := os.ReadFile("../../migrations/202611210001_site_intake.sql")
	siteMust(t, err)
	policyMigration, err := os.ReadFile("../../migrations/202611210002_site_asset_and_tag_policy.sql")
	siteMust(t, err)
	collectionMigration, err := os.ReadFile("../../migrations/202611210003_collection_editorial_controls.sql")
	siteMust(t, err)
	opts.AfterConnect = func(ctx context.Context, conn *pgx.Conn) error {
		return prepareSiteIntakeSchema(ctx, conn, cfg.Database.Name, string(migration), string(policyMigration), string(collectionMigration))
	}
	ctx, cancel := context.WithTimeout(t.Context(), 40*time.Second)
	defer cancel()
	pool, err := pgxpool.NewWithConfig(ctx, opts)
	siteMust(t, err)
	defer pool.Close()
	siteMust(t, pool.Ping(ctx))

	token, actor := uuid.NewV7().String()+uuid.NewV7().String(), uuid.NewV7().String()
	cfg.Management.Token = token
	sites := catalog.New(pool)
	admin := New(platform.NewLogger(io.Discard), cfg, wallpaper.New(pool, nil, true), &Operations{Pool: pool, Catalog: sites, Region: "CN"})
	api := fiber.New(fiber.Config{JSONEncoder: platform.MarshalJSON})
	nav := navigation.New(pool)
	api.Get("/api/v1/sites/directory", handlers.NavigationDirectory(nav, "CN"))
	api.Get("/api/v1/sites/:publicID", handlers.SiteDetail(sites, nav, yearbook.New(pool), false))
	adminURL, apiURL := siteListen(t, admin), siteListen(t, api)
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
			req.Header.Set("X-LC-Region", "CN")
			req.Header.Set("X-Request-ID", uuid.NewV7().String())
		}
		response, err := http.DefaultClient.Do(req)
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
	var detail catalog.SiteManagement
	request("GET", adminURL, mgmt+"/"+created.Target, "owner", nil, 200, &detail)
	if detail.Status != catalog.Draft || detail.Slug != "xn-fsqu00a-example" || detail.Primary != "gallery" ||
		len(detail.Localizations) != 1 || detail.Localizations[0].Name != "网站画册" || !catalog.ValidPublicID(created.Target) ||
		len(detail.Addresses) != 1 || detail.Addresses[0].Url != "https://www.xn--fsqu00a.example" {
		t.Fatalf("unexpected new draft: %+v", detail)
	}
	const games = "/internal/v1/ops/games"
	const app = "3999999990"
	gameInput := map[string]any{"steam_app_id": app, "localizations": []catalog.Localization{
		{Locale: "en", Name: "Editorial Test: Wolf", Summary: "Edited"},
		{Locale: "zh", Name: "隔离测试", Summary: "独立人工文案"},
	}}
	var newGame catalog.ManagementResult
	request("POST", adminURL, games, "operator", gameInput, 200, &newGame)
	request("POST", adminURL, games, "owner", gameInput, 409, nil)
	var gameStatus, slug string
	siteMust(t, pool.QueryRow(ctx, "SELECT status,slug FROM games WHERE public_id=$1", newGame.Target).Scan(&gameStatus, &slug))
	if gameStatus != "draft" || slug != "editorial-test-wolf" {
		t.Fatalf("unexpected creation result: %s %s", gameStatus, slug)
	}
	var edited bool
	siteMust(t, pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM game_localizations l JOIN games g ON g.id=l.game_id WHERE g.public_id=$1 AND l.locale='zh' AND l.summary='独立人工文案' AND l.text_source_id IS NULL AND l.text_observation_id IS NULL)", newGame.Target).Scan(&edited))
	if !edited {
		t.Fatal("manual draft text lost its editorial provenance")
	}
	request("GET", adminURL, games+"/"+newGame.Target+"/collection", "owner", nil, 404, nil)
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
	request("POST", adminURL, mgmt+"/"+original.Target+"/restore_draft", "owner", publication{Revision: original.Revision}, 200, &original)
	request("POST", adminURL, mgmt+"/"+original.Target+"/publish", "owner", publication{Revision: original.Revision, ContentRating: "sfw"}, 409, &duplicate)
	if duplicate.Error.Message != "site address already exists: "+replacement.Target {
		t.Fatalf("restored Draft bypassed the live claim: %s", duplicate.Error.Message)
	}
	request("GET", adminURL, mgmt+"/"+original.Target, "owner", nil, 200, &detail)
	if detail.Status != catalog.Draft || detail.PreviouslyPublished || detail.Rating != "unreviewed" || detail.Revision != original.Revision {
		t.Fatalf("unexpected restore Draft: %+v", detail)
	}
	archiveSources, err := dbgen.New(pool).HarvestFirstWebSources(ctx, original.Target)
	siteMust(t, err)
	if len(archiveSources) != 0 {
		t.Fatalf("conflicted Draft was registered for collection: %v", archiveSources)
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

	operation := func(id, action string, rev int64, sfw bool, status int) catalog.ManagementResult {
		t.Helper()
		var result catalog.ManagementResult
		request("POST", adminURL, mgmt+"/"+id+"/"+action, "owner", publication{Revision: rev, ContentRating: map[bool]string{true: "sfw"}[sfw]},
			status, nilIfError(status, &result))
		return result
	}
	edit.Revision, edit.Primary, edit.Secondary = changed.Revision, "", nil
	request("PATCH", adminURL, mgmt+"/"+created.Target, "owner", edit, 200, &changed)
	operation(created.Target, "publish", changed.Revision, true, 422)
	request("GET", adminURL, mgmt+"/"+created.Target, "owner", nil, 200, &detail)
	if detail.Status != catalog.Draft || detail.Rating != "unreviewed" || detail.Revision != changed.Revision {
		t.Fatal("failed publication changed the site or its review")
	}
	edit.Revision, edit.Primary = detail.Revision, "gallery"
	request("PATCH", adminURL, mgmt+"/"+created.Target, "owner", edit, 200, &changed)
	operation(created.Target, "publish", changed.Revision, false, 422)
	published := operation(created.Target, "publish", changed.Revision, true, 200)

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
	operation(related.Target, "publish", related.Revision, true, 200)
	var listings navigation.Directory
	request("GET", apiURL, "/api/v1/sites/directory?locale=en&tags=portfolio", "", nil, 200, &listings)
	if listings.Total != 2 {
		t.Fatal("published sites lost tag filtering")
	}
	request("GET", apiURL, "/api/v1/sites/directory?language=en", "", nil, 400, nil)
	var recommendations struct {
		Items []navigation.Card `json:"related"`
	}
	request("GET", apiURL, "/api/v1/sites/"+created.Target+"", "", nil, 200, &recommendations)
	if len(recommendations.Items) != 1 || recommendations.Items[0].PublicID != related.Target {
		t.Fatal("shared tags did not produce a related site")
	}
	withdrawn := operation(created.Target, "unpublish", published.Revision, false, 200)
	request("GET", apiURL, "/api/v1/sites/directory?tags=portfolio", "", nil, 200, &listings)
	if listings.Total != 1 {
		t.Fatal("withdrawn site remained in navigation")
	}
	restored := operation(created.Target, "restore", withdrawn.Revision, false, 200)
	request("GET", apiURL, "/api/v1/sites/directory?tags=portfolio", "", nil, 200, &listings)
	if listings.Total != 2 {
		t.Fatal("restored site did not return to navigation")
	}
	var firstPublished time.Time
	siteMust(t, pool.QueryRow(ctx, "SELECT first_published_at FROM sites WHERE public_id=$1", created.Target).Scan(&firstPublished))
	archived := operation(created.Target, "archive", restored.Revision, false, 200)
	draft := operation(created.Target, "restore_draft", archived.Revision, false, 200)
	request("GET", adminURL, mgmt+"/"+created.Target, "owner", nil, 200, &detail)
	if detail.Status != catalog.Draft || !detail.PreviouslyPublished || detail.Rating != "sfw" {
		t.Fatal("restore Draft lost the published site's review or history")
	}
	operation(created.Target, "restore", draft.Revision, false, 200)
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
	// Check candidate limits and batch edits against data confined to the temporary schema.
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
	if !cleared {
		t.Fatal("clearing the editorial list did not record the operator receipt")
	}

	const collections = "/internal/v1/ops/games/collections"
	var set catalog.ManagementResult
	request("POST", adminURL, collections, "owner", catalog.CollectionCompositionEdit{
		Composition: catalog.CollectionConfiguration{Rules: []string{}, Manual: []string{}, Excluded: []string{}}, Localizations: []catalog.Localization{{Locale: "en", Name: "Test & Collection: 2026!"}},
	}, 200, &set)
	collectionPath := collections + "/" + set.Target
	row, err := dbgen.New(pool).ReadGameCollection(ctx, set.Target)
	siteMust(t, err)
	if row.Slug != "test-collection-2026" {
		t.Fatalf("unexpected generated collection slug: %q", row.Slug)
	}
	request("PATCH", adminURL, collectionPath, "operator", catalog.CollectionCompositionEdit{
		Revision: set.Revision, Composition: catalog.CollectionConfiguration{Rules: []string{}, Manual: []string{newGame.Target}, Excluded: []string{}},
		Localizations: []catalog.Localization{{Locale: "zh", Name: "叙事合集"}, {Locale: "en", Name: "Another collection", Summary: "Updated description"}},
	}, 200, &set)
	updated, err := dbgen.New(pool).ReadGameCollection(ctx, set.Target)
	siteMust(t, err)
	members, err := dbgen.New(pool).PrivateGameCollectionMembers(ctx, updated.ID)
	siteMust(t, err)
	if updated.ID != row.ID || updated.Slug != row.Slug || !slices.Equal(members, []string{newGame.Target}) {
		t.Fatal("collection edit changed its identity, slug, or provided members")
	}
	var fallbackIDs []string
	for _, localizations := range [][]catalog.Localization{
		{{Locale: "zh", Name: "中文合集"}},
		{{Locale: "zh", Name: "另一个合集"}, {Locale: "en", Name: "🦊"}},
	} {
		var fallback catalog.ManagementResult
		request("POST", adminURL, collections, "owner", catalog.CollectionCompositionEdit{Localizations: localizations, Composition: catalog.CollectionConfiguration{Rules: []string{}, Manual: []string{}, Excluded: []string{}}}, 200, &fallback)
		item, err := dbgen.New(pool).ReadGameCollection(ctx, fallback.Target)
		siteMust(t, err)
		if item.Slug != "collection" || slices.Contains(fallbackIDs, item.PublicID) {
			t.Fatalf("invalid fallback or duplicate collection: %q %q", item.Slug, item.PublicID)
		}
		fallbackIDs = append(fallbackIDs, item.PublicID)
	}
	request("POST", adminURL, collectionPath+"/publish", "developer", publication{Revision: set.Revision}, 403, nil)
	request("POST", adminURL, collectionPath+"/publish", "operator", publication{Revision: set.Revision}, 200, &set)
	request("POST", adminURL, collectionPath+"/archive", "operator", publication{Revision: set.Revision}, 200, &set)
	request("POST", adminURL, collectionPath+"/restore", "owner", publication{Revision: set.Revision}, 200, &set)
	siteMust(t, pool.QueryRow(ctx, `SELECT count(*) FROM catalog_publication_decisions d JOIN management_operations m ON m.request_id=d.management_request_id
WHERE d.entity_kind='collection' AND d.reason LIKE 'System: Collection%' AND m.target=$1 AND d.actor=m.actor_id::text AND d.revision=m.revision`, set.Target).Scan(&decisions))
	if decisions != 3 {
		t.Fatal("collection transitions did not record a generated audit")
	}
	for _, item := range []struct{ slot, publicID string }{{"primary", newGame.Target}, {"collection_1", set.Target}} {
		path := games + "/features/" + item.slot
		input := map[string]any{"public_id": item.publicID, "revision": 1}
		request("PATCH", adminURL, path, "developer", input, 403, nil)
		request("PATCH", adminURL, path, "operator", input, 200, &changed)
		request("PATCH", adminURL, path, "owner", input, 409, nil)
		request("PATCH", adminURL, path, "owner", map[string]any{"public_id": "", "revision": changed.Revision}, 200, &changed)
		siteMust(t, pool.QueryRow(ctx, `SELECT entity_id IS NULL AND revision=3 FROM game_channel_features WHERE slot=$1`, item.slot).Scan(&cleared))
		if !cleared {
			t.Fatalf("slot %s was not cleared", item.slot)
		}
		siteMust(t, pool.QueryRow(ctx, `SELECT count(*) FROM management_operations
WHERE action='game.feature' AND target=$1 AND actor_id=$2
 AND ((actor_role='operator' AND revision=2) OR (actor_role='owner' AND revision=3))`, item.slot, actor).Scan(&decisions))
		if decisions != 2 {
			t.Fatalf("slot %s did not record both changes with the authenticated actor and revision", item.slot)
		}
	}
	legacy, err := dbgen.New(pool).PublishedSite(ctx, "0000000000000001")
	siteMust(t, err)
	if legacy.Slug != "old-link" {
		t.Fatal("the migration changed an existing site's public link")
	}

}

func nilIfError(status int, output any) any {
	if status >= 400 {
		return nil
	}
	return output
}

func prepareSiteIntakeSchema(ctx context.Context, conn *pgx.Conn, databaseName, migration, policyMigration, collectionMigration string) error {
	var name string
	if err := conn.QueryRow(ctx, "SELECT current_database()").Scan(&name); err != nil || name != databaseName {
		return fmt.Errorf("unexpected test database")
	}
	return pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
		for _, table := range []string{"sites", "site_localizations", "site_addresses", "site_address_periods", "harvest_first_collection", "site_navigation_reviews", "site_navigation_editorial",
			"catalog_publication_decisions", "management_operations", "site_yearbooks", "site_yearbook_revisions",
			"site_navigation_heat", "site_navigation_heat_state", "collection_bindings", "site_monthly_coverage",
			"games", "game_sources", "game_localizations", "game_collections", "game_collection_members", "game_channel_features",
			"game_source_metadata", "game_source_media", "site_daily_coverage", "collection_consumer", "collection_current", "collection_sources", "collection_plans", "collection_plan_bindings"} {
			if _, err := tx.Exec(ctx, "CREATE TEMP TABLE "+table+" (LIKE public."+table+" INCLUDING ALL)"); err != nil {
				return err
			}
		}
		// Temporary relations shadow the real tables while shared SQL functions remain visible.
		_, err := tx.Exec(ctx, `SET search_path TO pg_temp, pg_catalog, public;
ALTER TABLE sites ADD COLUMN IF NOT EXISTS supported_languages text[] NOT NULL DEFAULT '{}';
ALTER TABLE sites ADD COLUMN legacy_detail boolean NOT NULL DEFAULT false;
CREATE VIEW site_public_navigation AS SELECT * FROM sites WHERE status='published' AND content_rating='sfw';
CREATE VIEW site_public_history AS SELECT * FROM sites WHERE status IN ('published','archived');
CREATE INDEX sites_navigation_languages ON sites USING gin(supported_languages);
INSERT INTO sites(id,public_id,slug,status,published_at,content_rating,supported_languages)
VALUES(uuidv7(),'0000000000000001','old-link','published',now(),'sfw',ARRAY['zh']);
INSERT INTO site_localizations(site_id,locale,name,summary) SELECT id,'zh','存量网站','' FROM sites;
INSERT INTO site_navigation_editorial DEFAULT VALUES;
INSERT INTO game_channel_features (slot) VALUES ('primary'),('collection_1');`)
		if err != nil {
			return err
		}
		attempt, err := tx.Begin(ctx)
		if err != nil {
			return err
		}
		_, guarded := attempt.Exec(ctx, migration)
		if err = attempt.Rollback(ctx); err != nil {
			return err
		}
		if guarded == nil || !strings.Contains(guarded.Error(), "Export and review existing site supported_languages") {
			return fmt.Errorf("migration did not stop on existing languages: %v", guarded)
		}
		// Fixture-only data with a nonempty language array has served its guard test.
		if _, err = tx.Exec(ctx, "UPDATE sites SET supported_languages='{}'"); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, migration); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `UPDATE sites SET navigation_tags=ARRAY['wiki','directory'], featured_cover_asset_key='sites/covers/'||repeat('a',64)||'.avif'`); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, strings.ReplaceAll(policyMigration, "navigation_distinct_codes(", "public.navigation_distinct_codes(")); err != nil {
			return err
		}
		var preserved bool
		err = tx.QueryRow(ctx, `SELECT navigation_tags=ARRAY['wiki','directory'] AND featured_cover_asset_key LIKE '%.avif' FROM sites`).Scan(&preserved)
		if err != nil || !preserved {
			return fmt.Errorf("policy migration did not preserve existing tags and cover: %v", err)
		}
		if _, err = tx.Exec(ctx, `UPDATE sites SET featured_cover_asset_key='sites/covers/'||repeat('a',64)||'.webp'`); err != nil {
			return err
		}
		attempt, err = tx.Begin(ctx)
		if err != nil {
			return err
		}
		_, guarded = attempt.Exec(ctx, "UPDATE sites SET navigation_tags=ARRAY['translation']")
		if err = attempt.Rollback(ctx); err != nil {
			return err
		}
		if guarded == nil {
			return fmt.Errorf("retired tag remains writable")
		}
		// The test reapplies the forward migration only to its temporary copy.
		if _, err = tx.Exec(ctx, "ALTER TABLE pg_temp.collection_plan_bindings DROP COLUMN IF EXISTS enabled"); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, strings.Replace(collectionMigration, "CREATE TABLE ", "CREATE TEMP TABLE ", 1)); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
DROP VIEW pg_temp.site_public_history,pg_temp.site_public_navigation;
ALTER TABLE pg_temp.sites DROP COLUMN legacy_detail;
CREATE TEMP VIEW site_public_navigation AS
 SELECT *,operating_status IN ('active','read_only') AS discoverable,
  (operating_status IN ('active','read_only') OR operating_status='suspended' AND suspended_visit_allowed) AS visit_allowed
 FROM pg_temp.sites WHERE status='published' AND content_rating='sfw';
CREATE TEMP VIEW site_collection_members AS
 SELECT id,public_id FROM pg_temp.sites
 WHERE status IN ('draft','published') AND operating_status<>'closed';
CREATE TRIGGER site_address_periods AFTER INSERT OR UPDATE OF active,kind ON pg_temp.site_addresses
 FOR EACH ROW EXECUTE FUNCTION public.track_site_address_period();
CREATE TRIGGER site_address_claims AFTER UPDATE OF status,operating_status ON pg_temp.sites
 FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.operating_status IS DISTINCT FROM NEW.operating_status)
 EXECUTE FUNCTION public.retire_site_address_claims();`)
		return err
	})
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
