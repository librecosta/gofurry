//go:build integration

package navigation

import (
	"context"
	"errors"
	"flag"
	"io"
	"net"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
	"github.com/rs/zerolog"
)

var fixtureConfig = flag.String("navigation-config", "", "Disposable navigation PostgreSQL YAML")
var fixtureValkey = flag.String("navigation-valkey", "", "Disposable Valkey loopback address")
var measure = flag.Bool("navigation-measure", false, "Measure directory and heat across representative Site counts")

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func mustError(t *testing.T, err, want error) {
	t.Helper()
	if !errors.Is(err, want) {
		t.Fatalf("got %v; expected %v", err, want)
	}
}

func execute(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	_, err := pool.Exec(t.Context(), sql, args...)
	must(t, err)
}

func value[T any](t *testing.T, pool *pgxpool.Pool, sql string, args ...any) (v T) {
	t.Helper()
	must(t, pool.QueryRow(t.Context(), sql, args...).Scan(&v))
	return v
}

func TestNavigationPostgreSQLValkey(t *testing.T) {
	if *fixtureConfig == "" || *fixtureValkey == "" {
		t.Skip("explicit disposable PostgreSQL and Valkey fixtures required")
	}
	cfg, err := platform.LoadConfig(*fixtureConfig)
	must(t, err)
	d := cfg.Database
	host, port, err := net.SplitHostPort(*fixtureValkey)
	must(t, err)
	if d == nil || d.Host != "127.0.0.1" || d.Port == 5432 ||
		host != "127.0.0.1" || port == "6379" || cfg.Harvest != nil || cfg.Valkey != nil {
		t.Fatal("isolated local fixtures required")
	}
	if d.Name != "gofurry_d2_navigation_test" && (!strings.HasPrefix(d.Name, "gofurry_d2_navigation_") || !strings.HasSuffix(d.Name, "_native_test")) {
		t.Fatal("unexpected navigation fixture name")
	}
	ctx := t.Context()
	pool, err := database.Open(ctx, *d)
	must(t, err)
	defer pool.Close()
	if owner := value[string](t, pool, "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()"); owner != d.User {
		t.Fatal("expected an owned test database")
	}
	if v := value[int](t, pool, "SELECT current_setting('server_version_num')::int"); v < 180000 || v >= 190000 {
		t.Fatal("PostgreSQL 18 required")
	}
	if value[int](t, pool, "SELECT count(*) FROM pg_tables WHERE schemaname='public'") != 0 {
		t.Fatal("navigation fixture must be initially empty")
	}
	const migrations = "../../migrations"
	old := t.TempDir()
	for _, name := range []string{"202611050001_wallpapers.sql", "202611050002_official_wallpaper_format.sql",
		"202611110001_site_game_identity.sql", "202611110002_harvest_evidence.sql", "202611110003_site_yearbooks.sql", "202611110004_site_coverage_scan.sql"} {
		data, err := os.ReadFile(filepath.Join(migrations, name))
		must(t, err)
		must(t, os.WriteFile(filepath.Join(old, name), data, 0600))
	}
	must(t, database.Migrate(ctx, *d, old, "up", io.Discard))
	const oldID = "000000000000001v"
	legacy := uuid.NewV7()
	execute(t, pool, "INSERT INTO sites(id,public_id,slug,status,published_at) VALUES ($1,$2,'legacy-site','published','2025-11-01 UTC')", legacy, oldID)
	execute(t, pool, "INSERT INTO site_localizations VALUES ($1,'en','Legacy publication','Before the taxonomy')", legacy)
	execute(t, pool, "INSERT INTO site_addresses(id,site_id,url,kind) VALUES ($1,$2,'https://legacy.example.com','primary')", uuid.NewV7(), legacy)
	execute(t, pool, "INSERT INTO site_yearbooks(site_id,year,public_id,stored_slug,checked_at) VALUES ($1,2025,$2,'legacy-site',now())", legacy, oldID)
	execute(t, pool, "INSERT INTO collection_sources(id,namespace,provider,resource_type,external_key) VALUES ($1,'fixture','web','origin','https://legacy.example.com')", uuid.NewV7())
	execute(t, pool, `INSERT INTO start_wallpapers(id,title,status,image_key,image_sha256,image_type,image_bytes,width,height,
 preview_key,preview_sha256,preview_bytes,preview_width,preview_height,published_at)
 VALUES (uuidv7(),'Preserved fixture','published','start/backgrounds/'||repeat('a',64)||'.avif',repeat('a',64),
 'image/avif',1000,1920,1080,'start/backgrounds/'||repeat('b',64)||'.webp',repeat('b',64),100,480,270,now())`)
	const d2a = "202611120001_navigation.sql"
	data, err := os.ReadFile(filepath.Join(migrations, d2a))
	must(t, err)
	must(t, os.WriteFile(filepath.Join(old, d2a), data, 0600))
	must(t, database.Migrate(ctx, *d, old, "up", io.Discard))
	execute(t, pool, "INSERT INTO site_navigation_reviews(id,site_id,site_revision,previous_rating,rating,actor,reason) VALUES ($1,$2,1,'unreviewed','unreviewed','fixture','Preserved D2-A audit')", uuid.NewV7(), legacy)
	const d2b = "202611120002_site_assets.sql"
	data, err = os.ReadFile(filepath.Join(migrations, d2b))
	must(t, err)
	must(t, os.WriteFile(filepath.Join(old, d2b), data, 0600))
	must(t, database.Migrate(ctx, *d, old, "up", io.Discard))
	logo := "sites/logos/" + strings.Repeat("a", 64) + ".webp"
	execute(t, pool, "UPDATE sites SET logo_asset_key=$2 WHERE id=$1", legacy, logo)
	game := uuid.NewV7()
	execute(t, pool, "INSERT INTO games(id,public_id,slug) VALUES ($1,'000000000000000g','preserved-game')", game)
	execute(t, pool, "INSERT INTO site_navigation_heat(site_id,score) VALUES ($1,20)", legacy)
	execute(t, pool, `INSERT INTO collection_bindings(id,source_id,site_id,address_id,resource_type,purpose)
 SELECT uuidv7(),s.id,a.site_id,a.id,'origin','primary' FROM collection_sources s JOIN site_addresses a ON a.site_id=$1`, legacy)
	must(t, database.Migrate(ctx, *d, migrations, "up", io.Discard))
	must(t, database.Migrate(ctx, *d, migrations, "up", io.Discard))
	t.Run("homepage recent", func(t *testing.T) { checkHomepageRecent(t, pool) })
	if value[int](t, pool, "SELECT count(*) FROM site_yearbooks WHERE site_id=$1", legacy) != 1 ||
		value[int](t, pool, "SELECT count(*) FROM collection_sources WHERE namespace='fixture'") != 1 ||
		value[int](t, pool, "SELECT count(*) FROM site_navigation_reviews WHERE site_id=$1", legacy) != 1 ||
		value[int](t, pool, "SELECT count(*) FROM start_wallpapers WHERE title='Preserved fixture' AND status='published'") != 1 ||
		value[int](t, pool, "SELECT count(*) FROM games WHERE id=$1 AND public_id='000000000000000g'", game) != 1 ||
		value[int](t, pool, "SELECT count(*) FROM collection_bindings WHERE site_id=$1", legacy) != 1 ||
		value[int](t, pool, "SELECT count(*) FROM site_navigation_heat WHERE site_id=$1 AND score=20", legacy) != 1 ||
		value[string](t, pool, "SELECT body FROM site_localizations WHERE site_id=$1", legacy) != "" {
		t.Fatal("migration lost current business history")
	}
	if !value[bool](t, pool, "SELECT content_rating='unreviewed' AND first_published_at IS NULL AND primary_category IS NULL AND logo_asset_key=$2 AND featured_cover_asset_key IS NULL FROM sites WHERE id=$1", legacy, logo) {
		t.Fatal("migration invented editorial facts for a legacy Site")
	}
	editor := catalog.New(pool)
	_, err = editor.PublishedSite(ctx, oldID)
	mustError(t, err, catalog.ErrNotFound)
	svc := New(pool)
	_, err = profileRelated(ctx, svc, oldID)
	mustError(t, err, catalog.ErrNotFound)
	now := time.Date(2027, 1, 8, 14, 0, 0, 0, time.UTC)
	svc.now = func() time.Time { return now }
	f := Filters{Locale: "en"}
	empty, err := svc.Directory(ctx, f, "")
	must(t, err)
	if empty.Total != 0 || len(empty.Items) != 0 || empty.Heat.Status != "cold" {
		t.Fatal("legacy publication was discovered or cold state was hidden")
	}
	_, err = profileStats(ctx, svc, oldID)
	mustError(t, err, catalog.ErrNotFound)

	input := catalog.NavigationEdit{Rating: "sfw", Primary: "gallery", Secondary: []string{"community", "resources"},
		Tags: []string{"portfolio", "fursuit"}, Actor: "fixture", Reason: "Verified classification"}
	add := func(name, zh, summary string, intent catalog.NavigationEdit) dbgen.Site {
		t.Helper()
		localizations := []catalog.Localization{{Locale: "en", Name: name, Summary: summary}}
		if zh != "" {
			localizations = append(localizations, catalog.Localization{Locale: "zh", Name: zh})
		}
		row, err := editor.CreateSite(ctx, catalog.SiteInput{Editorial: catalog.Editorial{Slug: "navigation-fixture", Localizations: localizations},
			Addresses: []catalog.Address{{Kind: "primary", URL: "https://site.example.com/entry?type=fixture&name=" + url.QueryEscape(name) + "&category=" + intent.Primary}}})
		must(t, err)
		profile, err := editor.ReviewSiteNavigation(ctx, row.PublicID, row.Revision, intent)
		must(t, err)
		if intent.Rating != "sfw" {
			return row
		}
		row, err = editor.SetSiteStatus(ctx, row.ID, profile.Revision, catalog.Published)
		must(t, err)
		if !row.FirstPublishedAt.Valid {
			t.Fatal("first publication timestamp missing")
		}
		return row
	}
	a := add("Art %_Hub", "兽装展示", "Bilingual fixture", input)
	unavailable, err := profileStats(ctx, svc, a.PublicID)
	must(t, err)
	if unavailable.TotalDetailViews != nil || unavailable.DetailViews != nil {
		t.Fatal("a disabled counter with no history reported zero")
	}
	svc.interactions = true
	emptyCounts, err := profileStats(ctx, svc, a.PublicID)
	must(t, err)
	if emptyCounts.TotalDetailViews == nil || *emptyCounts.TotalDetailViews != 0 ||
		emptyCounts.DetailViews == nil || *emptyCounts.DetailViews != 0 ||
		emptyCounts.TotalOutboundClicks == nil || *emptyCounts.TotalOutboundClicks != 0 ||
		emptyCounts.OutboundClicks == nil || *emptyCounts.OutboundClicks != 0 || emptyCounts.HeatScore != nil {
		t.Fatal("an enabled counter must report real zero counts without heat")
	}
	svc.interactions = false
	detail, err := editor.PublishedSite(ctx, a.PublicID)
	must(t, err)
	if detail.FirstPublishedAt == nil || !detail.FirstPublishedAt.Equal(a.FirstPublishedAt.Time) {
		t.Fatal("profile did not return the true first publication time")
	}
	b := add("Art %_Hub", "", "Another fixture", catalog.NavigationEdit{Rating: "sfw", Primary: "community",
		Tags: []string{"forum"}, Actor: "fixture", Reason: "Verified classification"})
	c := add("Different catalogue", "", "", input)
	draft := add("Hidden Secret", "", "", catalog.NavigationEdit{Rating: "unreviewed", Actor: "fixture", Reason: "Draft remains unreviewed"})
	for _, invalid := range []catalog.NavigationEdit{
		{Rating: "sfw", Primary: "other", Actor: "fixture", Reason: "invalid"},
		{Rating: "sfw", Primary: "gallery", Secondary: []string{"gallery"}, Actor: "fixture", Reason: "invalid"},
		{Rating: "sfw", Primary: "gallery", Secondary: []string{"resources", "events", "gaming"}, Actor: "fixture", Reason: "invalid"},
		{Rating: "sfw", Primary: "gallery", Tags: []string{"forum", "forum"}, Actor: "fixture", Reason: "invalid"},
		{Rating: "sfw", Primary: "gallery", Tags: []string{"unknown"}, Actor: "fixture", Reason: "invalid"},
	} {
		_, err := editor.ReviewSiteNavigation(ctx, a.PublicID, a.Revision, invalid)
		mustError(t, err, catalog.ErrInvalid)
	}
	_, err = editor.ReviewSiteNavigation(ctx, a.PublicID, a.Revision-1, input)
	mustError(t, err, catalog.ErrConflict)
	if value[int](t, pool, "SELECT count(*) FROM site_navigation_reviews WHERE site_id=$1", a.ID) != 1 {
		t.Fatal("failed reviews were not atomic")
	}
	logoKey := "sites/logos/" + strings.Repeat("a", 64) + ".webp"
	coverKey := "sites/covers/" + strings.Repeat("b", 64) + ".avif"
	_, err = editor.SetSiteAsset(ctx, a.PublicID, a.Revision, storage.SiteLogo, coverKey)
	mustError(t, err, catalog.ErrInvalid)
	nextRevision, err := editor.SetSiteAsset(ctx, a.PublicID, a.Revision, storage.SiteLogo, logoKey)
	must(t, err)
	_, err = editor.SetSiteAsset(ctx, a.PublicID, a.Revision, storage.SiteLogo, "")
	mustError(t, err, catalog.ErrConflict)
	nextRevision, err = editor.SetSiteAsset(ctx, a.PublicID, nextRevision, storage.SiteCover, coverKey)
	must(t, err)
	nextRevision, err = editor.SetSiteAsset(ctx, a.PublicID, nextRevision, storage.SiteLogo, "")
	must(t, err)
	a.Revision, err = editor.SetSiteAsset(ctx, a.PublicID, nextRevision, storage.SiteLogo, logoKey)
	must(t, err)
	assets := storage.New(platform.StorageConfig{PublicBaseURL: "https://assets.example.test/region"})
	defer assets.Close()
	svc.Presentation(assets, true)
	detail, err = catalog.New(pool).WithAssets(assets).PublishedSite(ctx, a.PublicID)
	must(t, err)
	if detail.CoverURL != "https://assets.example.test/region/"+coverKey {
		t.Fatal("published site profile did not expose its cover")
	}
	for _, tc := range []struct {
		query Filters
		want  int64
	}{
		{Filters{Locale: "en", Keyword: "ART %_hUB"}, 2}, {Filters{Locale: "zh", Keyword: "兽装展示"}, 1},
		{Filters{Locale: "zh", Keyword: "兽装"}, 2}, {Filters{Locale: "en", Keyword: "%_"}, 2},
		{Filters{Locale: "en", Keyword: "' OR 1=1 --"}, 0}, {Filters{Locale: "en", Keyword: "  "}, 3},
		{Filters{Locale: "en", Categories: []string{"community", "resources"}, Tags: []string{"portfolio", "forum"}}, 3},
		{Filters{Locale: "en", TagsAll: []string{"portfolio", "fursuit"}}, 2},
		{Filters{Locale: "zh", Tags: []string{"portfolio", "directory"}, TagsAll: []string{"fursuit"}, TagsExclude: []string{"forum"}, Rating: "sfw"}, 2},
		{Filters{Locale: "en", TagsExclude: []string{"portfolio"}}, 1},
		{Filters{Locale: "en", TagsAll: []string{"portfolio", "forum"}}, 0},
		{Filters{Locale: "en", Categories: []string{"marketplace"}}, 0},
		{Filters{Locale: "en", Keyword: "Hidden Secret"}, 0},
	} {
		out, err := svc.Directory(ctx, tc.query, "")
		must(t, err)
		if out.Total != tc.want || int64(len(out.Items)) != tc.want {
			t.Fatalf("filter %+v matched %d (%d shown), expected %d", tc.query, out.Total, len(out.Items), tc.want)
		}
	}
	f.Sort, f.PageSize, f.Keyword = "name_asc", 1, "%_"
	page1, err := svc.Directory(ctx, f, "")
	must(t, err)
	page2, err := svc.Directory(ctx, f, page1.Next)
	must(t, err)
	if page1.Total != 2 || page2.Total != 2 || len(page1.Items) != 1 || len(page2.Items) != 1 ||
		page1.Items[0].PublicID >= page2.Items[0].PublicID || page2.Next != "" {
		t.Fatal("keyset did not preserve C-collation Public ID tie-breaking")
	}
	f.Keyword = "changed"
	_, err = svc.Directory(ctx, f, page1.Next)
	mustError(t, err, catalog.ErrInvalid)
	save := func(revision int64, ids ...string) (catalog.ManagementResult, error) {
		return editor.SaveSiteFeatures(ctx, catalog.SiteFeaturesEdit{Revision: revision, FeaturedSites: ids})
	}
	_, err = save(1, draft.PublicID)
	mustError(t, err, catalog.ErrInvalid)
	_, err = save(1, a.PublicID, a.PublicID)
	mustError(t, err, catalog.ErrInvalid)
	saved, err := save(1, b.PublicID, a.PublicID)
	must(t, err)
	_, err = save(1, b.PublicID)
	mustError(t, err, catalog.ErrConflict)
	for _, row := range []struct {
		site               uuid.UUID
		ago, views, clicks int
	}{{a.ID, 0, 5, 2}, {a.ID, 1, 2, 1}, {a.ID, 6, 1, 0}, {a.ID, 7, 99, 0},
		{b.ID, 0, 6, 0}, {b.ID, 1, 4, 0}, {c.ID, 0, 99, 0}} {
		execute(t, pool, "INSERT INTO site_interaction_days VALUES ($1,$2,$3,$4)", row.site, pgDay(now.AddDate(0, 0, -row.ago)), row.views, row.clicks)
	}
	t.Run("heat cache generations", func(t *testing.T) {
		checkHeatCache(t, pool, now.Add(-4*time.Hour))
	})
	var wg sync.WaitGroup
	const contenders = 12
	results := make(chan RefreshResult, contenders)
	failures := make(chan error, contenders)
	for range contenders {
		wg.Go(func() { r, err := svc.RefreshHeat(ctx, false); results <- r; failures <- err })
	}
	wg.Wait()
	close(results)
	close(failures)
	for err := range failures {
		must(t, err)
	}
	published := 0
	for r := range results {
		if r.Refreshed && r.Ranked == 2 {
			published++
		}
	}
	if published != 1 || value[int64](t, pool, "SELECT score FROM site_navigation_heat WHERE site_id=$1", a.ID) != 1000137569 {
		t.Fatal("concurrent refresh, seven-day decay, or sample threshold was incorrect")
	}
	out, err := svc.Home(ctx)
	must(t, err)
	if out.Heat.Status != "ready" || len(out.Featured) != 2 || out.Featured[0].PublicID != b.PublicID ||
		out.Featured[1].PublicID != a.PublicID || out.Featured[1].LogoURL != "https://assets.example.test/region/"+logoKey ||
		out.Featured[1].CoverURL != "" || !strings.HasPrefix(out.Featured[1].VisitURL, "https://site.example.com/entry?") ||
		len(out.Trending) != 2 || out.Trending[0].PublicID != a.PublicID || out.Trending[0].Rank != 1 ||
		out.Trending[1].PublicID != b.PublicID || out.Trending[1].Rank != 2 ||
		len(out.Recent) != 3 || out.Recent[0].PublicID != c.PublicID || out.Recent[2].PublicID != a.PublicID ||
		len(out.Categories) != 8 || out.Categories[0].Count != 3 {
		t.Fatalf("unexpected independent discovery sections %+v", out)
	}
	if out.Trending[0].HeatScore == nil || *out.Trending[0].HeatScore != 16 ||
		out.Trending[1].HeatScore == nil || *out.Trending[1].HeatScore != 9 ||
		out.Featured[0].HeatScore != nil || out.Recent[0].HeatScore != nil {
		t.Fatal("only trending cards should expose the rounded snapshot score")
	}
	random, err := svc.Random(ctx, []string{a.PublicID, b.PublicID}, []string{c.PublicID})
	must(t, err)
	if len(out.Random) != 3 || len(random.Items) != 3 || random.Items[0].PublicID != c.PublicID {
		t.Fatalf("random fallback did not prefer an unseen site: %+v", random)
	}
	rank, err := svc.Directory(ctx, Filters{Locale: "en", Sort: "heat_7d", PageSize: 1}, "")
	must(t, err)
	if rank.Items[0].PublicID != a.PublicID || !rank.Items[0].HeatQualified || rank.Items[0].CoverURL != "" || rank.Items[0].LogoURL == "" {
		t.Fatal("featured selection altered the natural heat ranking")
	}
	if rank.Items[0].HeatScore == nil || *rank.Items[0].HeatScore != *out.Trending[0].HeatScore {
		t.Fatal("directory and discovery must expose the same normalized score")
	}
	low, err := profileStats(ctx, svc, c.PublicID)
	must(t, err)
	if low.DetailViews == nil || *low.DetailViews != 99 || low.OutboundClicks == nil || *low.OutboundClicks != 0 ||
		low.HeatScore != nil || low.TotalDetailViews == nil || *low.TotalDetailViews != 99 {
		t.Fatal("one observed day should expose counts independently of heat")
	}
	stats, err := profileStats(ctx, svc, a.PublicID)
	must(t, err)
	if stats.DetailViews == nil || *stats.DetailViews != 8 || *stats.OutboundClicks != 3 {
		t.Fatal("stats did not use the seven-day UTC window")
	}
	if stats.TotalDetailViews == nil || *stats.TotalDetailViews != 107 || stats.TotalOutboundClicks == nil || *stats.TotalOutboundClicks != 3 {
		t.Fatal("cumulative counters did not include earlier days")
	}
	if stats.HeatScore == nil || *stats.HeatScore != *out.Trending[0].HeatScore {
		t.Fatal("profile and discovery must expose the same normalized snapshot score")
	}
	zero, err := profileStats(ctx, svc, b.PublicID)
	must(t, err)
	if zero.OutboundClicks == nil || *zero.OutboundClicks != 0 || zero.TotalOutboundClicks == nil || *zero.TotalOutboundClicks != 0 ||
		zero.HeatScore == nil || *zero.HeatScore != 9 {
		t.Fatal("qualified zero counts must remain distinguishable from unavailable data")
	}
	now = now.AddDate(0, 0, 1)
	stale, err := svc.Directory(ctx, Filters{Locale: "en", Sort: "heat_7d", PageSize: 1}, "")
	must(t, err)
	if stale.Heat.Status != "stale" || stale.EffectiveSort != "published_desc" || stale.Items[0].HeatScore != nil {
		t.Fatal("stale heat did not disclose its fallback")
	}
	stats, err = profileStats(ctx, svc, a.PublicID)
	must(t, err)
	if stats.HeatScore != nil || stats.DetailViews == nil || stats.TotalDetailViews == nil {
		t.Fatal("stale heat must be omitted independently of qualified counters")
	}
	_, err = svc.Directory(ctx, Filters{Locale: "en", Sort: "heat_7d", PageSize: 1}, rank.Next)
	mustError(t, err, catalog.ErrInvalid)
	// Two active days are also insufficient when there are only nine acts.
	execute(t, pool, "UPDATE site_interaction_days SET detail_views=8 WHERE site_id=$1", c.ID)
	execute(t, pool, "INSERT INTO site_interaction_days VALUES ($1,$2,1,0)", c.ID, pgDay(now.AddDate(0, 0, -2)))
	execute(t, pool, "INSERT INTO site_interaction_days VALUES ($1,$2,0,12)", c.ID, pgDay(now.AddDate(0, 0, -30)))
	history, err := profileStats(ctx, svc, c.PublicID)
	must(t, err)
	if history.TotalDetailViews == nil || *history.TotalDetailViews != 9 || history.TotalOutboundClicks == nil || *history.TotalOutboundClicks != 12 ||
		history.HeatScore != nil || history.DetailViews == nil || *history.DetailViews != 9 || history.OutboundClicks == nil || *history.OutboundClicks != 0 {
		t.Fatal("historic totals and small weekly counts must remain available while writes are disabled")
	}
	refresh, err := svc.RefreshHeat(ctx, false)
	must(t, err)
	if refresh.Ranked != 2 || value[int64](t, pool, "SELECT score FROM site_navigation_heat WHERE site_id=$1", a.ID) != 829600000 {
		t.Fatal("midnight decay or two-day low sample protection failed")
	}
	checkValkey(t, pool, svc, c.PublicID, c.ID)
	restricted := input
	restricted.Rating = "nsfw"
	profile, err := editor.ReviewSiteNavigation(ctx, a.PublicID, a.Revision, restricted)
	must(t, err)
	if profile.Rating != "nsfw" {
		t.Fatal("INTL quarantine rating was not recorded")
	}
	locked, err := editor.PublishedSite(ctx, a.PublicID)
	if err != nil || !locked.Restricted || locked.PublicID != a.PublicID {
		t.Fatalf("expected a restricted public profile, got %v, %v", locked.Restricted, err)
	}
	restrictedProfile, err := svc.Profile(ctx, editor, yearbook.New(pool), a.PublicID)
	must(t, err)
	if !restrictedProfile.Restricted || restrictedProfile.PublicID != a.PublicID {
		t.Fatalf("expected restricted published navigation profile: %+v", restrictedProfile)
	}
	if restrictedProfile.Stats != nil || len(restrictedProfile.Related) != 0 || len(restrictedProfile.Yearbooks) != 0 {
		t.Fatal("restricted profile exposed navigation statistics or discovery content")
	}
	out, err = svc.Home(ctx)
	must(t, err)
	if len(out.Featured) != 1 || out.Featured[0].PublicID != b.PublicID || slices.ContainsFunc(out.Trending, func(card Card) bool { return card.PublicID == a.PublicID }) {
		t.Fatal("withdrawn rating leaked through saved feature or score")
	}
	picks, err := editor.ManagementSiteFeatures(ctx)
	must(t, err)
	if len(picks.FeaturedSites) != 2 || picks.FeaturedSites[0].PublicID != b.PublicID || picks.FeaturedSites[1].PublicID != a.PublicID || picks.Revision != saved.Revision {
		t.Fatal("rating change altered internal feature assignments, order or revision")
	}
	if restrictedPick := picks.FeaturedSites[1]; restrictedPick.Status != catalog.Published || restrictedPick.ContentRating != "nsfw" {
		t.Fatalf("management must report publication and content rating independently: %+v", restrictedPick)
	}
	_, err = save(saved.Revision, []string{}...)
	must(t, err)
	t.Log("forward migration and shared Valkey; independent discovery and heat v1 1000137569 -> 829600000; historic rows preserved")
	if *measure {
		measureNavigation(t, pool, svc)
	}
}

func navigationTestCache() *platform.ValkeyConfig {
	return &platform.ValkeyConfig{Address: *fixtureValkey, KeyPrefix: "gofurry:v1:{test-" + uuid.NewV7().String() + "}:"}
}

func checkHeatCache(t *testing.T, pool *pgxpool.Pool, now time.Time) {
	ctx := t.Context()
	client := platform.NewValkey(navigationTestCache())
	defer client.Close()
	store := maincache.New(pool, client, zerolog.Nop())
	defer store.Close()
	svc := New(pool)
	svc.now = func() time.Time { return now }
	first := func(f Filters, status string) Directory {
		t.Helper()
		page, err := svc.Directory(maincache.WithStore(ctx, store), f, "")
		must(t, err)
		if page.Next == "" || page.Heat.Status != status || (page.EffectiveSort == "heat_7d") != (status == "ready" && f.Sort == "heat_7d") {
			t.Fatalf("unexpected first page: %s / %s / %q", page.Heat.Status, page.EffectiveSort, page.Next)
		}
		return page
	}
	advance := func(f Filters, page Directory, want error) {
		t.Helper()
		next, err := svc.Directory(maincache.WithStore(ctx, store), f, page.Next)
		mustError(t, err, want)
		if err == nil && (len(next.Items) != 1 || next.Items[0].PublicID == page.Items[0].PublicID) {
			t.Fatal("cursor did not advance")
		}
	}
	en := Filters{Locale: "en", Sort: "heat_7d", PageSize: 1}
	zh := Filters{Locale: "zh", Sort: "heat_7d", PageSize: 1}
	recent := Filters{Locale: "en", Sort: "published_desc", PageSize: 1}
	cold := first(en, "cold")
	advance(en, cold, nil)
	refresh := func() {
		t.Helper()
		result, err := svc.RefreshHeat(ctx, false)
		must(t, err)
		if !result.Refreshed {
			t.Fatal("heat did not advance")
		}
	}
	refresh()
	advance(en, cold, catalog.ErrInvalid)
	a := map[string]Directory{}
	first(recent, "ready")
	for _, f := range []Filters{en, zh} {
		page := first(f, "ready")
		a[f.Locale] = page
		advance(f, page, nil)
	}
	// A different filter misses under A. Commit B between the key lookup
	// and the first query in the repeatable-read fill, as can also happen to SWR.
	racing := New(pool)
	calls := 0
	racing.now = func() time.Time {
		calls++
		if calls == 2 {
			now = now.Add(heatInterval)
			refresh()
		}
		return now
	}
	miss := en
	miss.PageSize = 2
	page, err := racing.Directory(maincache.WithStore(ctx, store), miss, "")
	must(t, err)
	if page.Heat.ComputedAt == nil || !page.Heat.ComputedAt.Equal(now) || store.Stats().Failures != 1 {
		t.Fatal("cross-generation fill was not discarded")
	}
	for _, f := range []Filters{en, zh} {
		advance(f, a[f.Locale], catalog.ErrInvalid)
		var wg sync.WaitGroup
		for range 8 {
			wg.Go(func() {
				got, err := svc.Directory(maincache.WithStore(ctx, store), f, "")
				if err != nil || got.Heat.ComputedAt == nil || !got.Heat.ComputedAt.Equal(now) || got.Next == a[f.Locale].Next {
					t.Errorf("wrong concurrent generation for %s: %v %v", f.Locale, got.Heat, err)
				}
			})
		}
		wg.Wait()
		hits := store.Stats().Hits
		b := first(f, "ready")
		if store.Stats().Hits != hits+1 {
			t.Fatal("missing B cache hit")
		}
		advance(f, b, nil)
	}
	hits := store.Stats().Hits
	advance(recent, first(recent, "ready"), nil)
	if store.Stats().Hits != hits+1 {
		t.Fatal("non-heat cache invalidated")
	}
	b := first(en, "ready")
	now = now.Add(3 * time.Hour)
	stale := first(en, "stale")
	advance(en, b, catalog.ErrInvalid)
	advance(en, stale, nil)
	refresh()
	advance(en, stale, catalog.ErrInvalid)
	advance(en, first(en, "ready"), nil)
}

func checkValkey(t *testing.T, pool *pgxpool.Pool, svc *Service, id string, site uuid.UUID) {
	t.Helper()
	ctx := t.Context()
	options := navigationTestCache()
	client, other := platform.NewValkey(options), platform.NewValkey(options)
	defer client.Close()
	defer other.Close()
	must(t, client.Ping(ctx).Err())
	key := make([]byte, 32)
	key[0] = 42
	one, two := NewCounter(svc, client, key), NewCounter(svc, other, key)
	now := time.Date(2027, 1, 9, 23, 55, 0, 0, time.UTC)
	svc.now = func() time.Time { return now }
	count := func(counter *Counter, ip netip.Addr, kind string, want bool, wantErr error) {
		t.Helper()
		got, err := counter.Count(ctx, ip, id, kind)
		mustError(t, err, wantErr)
		if got != want {
			t.Fatalf("counter got %v, expected %v", got, want)
		}
	}
	ip := netip.MustParseAddr("192.0.2.50")
	count(one, ip, DetailView, true, nil)
	count(two, ip, DetailView, false, nil)
	count(two, ip, OutboundClick, true, nil)
	now = now.Add(10 * time.Minute)
	count(two, ip, DetailView, false, nil)
	now = now.Add(20 * time.Minute)
	count(two, ip, DetailView, true, nil)
	if value[int](t, pool, "SELECT detail_views FROM site_interaction_days WHERE site_id=$1 AND utc_day='2027-01-10'", site) != 1 ||
		value[int](t, pool, "SELECT outbound_clicks FROM site_interaction_days WHERE site_id=$1 AND utc_day='2027-01-09'", site) != 1 {
		t.Fatal("UTC interaction aggregation was incorrect")
	}
	ip = netip.MustParseAddr("192.0.2.51")
	for range 8 {
		count(one, ip, DetailView, true, nil)
		now = now.Add(30 * time.Minute)
	}
	count(two, ip, DetailView, false, ErrLimited)
	ip = netip.MustParseAddr("192.0.2.52")
	count(one, ip, DetailView, true, nil)
	for range 29 {
		count(two, ip, DetailView, false, nil)
	}
	count(one, ip, DetailView, false, ErrLimited)
	count(NewCounter(svc, nil, key), ip, DetailView, false, catalog.ErrUnavailable)
	count(NewCounter(svc, other, nil), ip, DetailView, false, catalog.ErrUnavailable)
	broken := NewCounter(New(nil), other, key)
	count(broken, ip, DetailView, false, catalog.ErrUnavailable)
	// Separate clients agree on the atomic reservation when called concurrently.
	ip = netip.MustParseAddr("192.0.2.53")
	ch := make(chan bool, 16)
	errCh := make(chan error, 16)
	var wg sync.WaitGroup
	for i := range 16 {
		wg.Go(func() {
			counter := one
			if i%2 == 0 {
				counter = two
			}
			result, err := counter.Count(context.Background(), ip, id, OutboundClick)
			ch <- result
			errCh <- err
		})
	}
	wg.Wait()
	close(ch)
	close(errCh)
	for err := range errCh {
		must(t, err)
	}
	accepted := 0
	for result := range ch {
		if result {
			accepted++
		}
	}
	if accepted != 1 {
		t.Fatalf("concurrent shared reservation counted %d times", accepted)
	}
	minute := one.prefix + "minute:" + strconv.FormatInt(now.Unix()/60, 10)
	must(t, client.Set(ctx, minute, 600, 2*time.Minute).Err())
	count(two, netip.MustParseAddr("192.0.2.54"), DetailView, false, ErrLimited)
	var cursor uint64
	for {
		keys, next, err := client.Scan(ctx, cursor, one.prefix+"*", 50).Result()
		must(t, err)
		for _, key := range keys {
			ttl, err := client.TTL(ctx, key).Result()
			must(t, err)
			if ttl <= 0 || ttl > 48*time.Hour || strings.Contains(key, "192.0.2.") || strings.Contains(key, id) {
				t.Fatal("Valkey kept unbounded or clear-text identity state")
			}
		}
		cursor = next
		if cursor == 0 {
			break
		}
	}

	// A failed SQL write consumes its reservation, even when another client retries.
	now = time.Date(2027, 1, 11, 12, 0, 0, 0, time.UTC)
	ip = netip.MustParseAddr("192.0.2.55")
	execute(t, pool, "ALTER TABLE site_interaction_days ADD CONSTRAINT fixture_write_failure CHECK (utc_day <> DATE '2027-01-11') NOT VALID")
	count(one, ip, DetailView, false, ErrInteractionWrite)
	execute(t, pool, "ALTER TABLE site_interaction_days DROP CONSTRAINT fixture_write_failure")
	count(two, ip, DetailView, false, nil)
	count(two, netip.MustParseAddr("192.0.2.56"), DetailView, true, nil)
	if got := value[int](t, pool, "SELECT detail_views FROM site_interaction_days WHERE site_id=$1 AND utc_day='2027-01-11'", site); got != 1 {
		t.Fatalf("failed write was retried: %d", got)
	}
	offline := platform.NewValkey(options)
	offline.Close()
	ip = netip.MustParseAddr("192.0.2.57")
	count(NewCounter(svc, offline, key), ip, DetailView, false, ErrReservation)
	count(two, ip, DetailView, true, nil)

	execute(t, pool, "UPDATE sites SET operating_status='suspended' WHERE id=$1", site)
	count(two, netip.MustParseAddr("192.0.2.58"), OutboundClick, false, catalog.ErrNotFound)
	execute(t, pool, "UPDATE sites SET suspended_visit_allowed=true WHERE id=$1", site)
	count(two, netip.MustParseAddr("192.0.2.59"), OutboundClick, true, nil)
	execute(t, pool, "UPDATE sites SET operating_status='closed',suspended_visit_allowed=false WHERE id=$1", site)
	count(two, netip.MustParseAddr("192.0.2.60"), OutboundClick, false, catalog.ErrNotFound)
	count(two, netip.MustParseAddr("192.0.2.60"), DetailView, true, nil)
	closed, err := profileStats(ctx, svc, id)
	must(t, err)
	if closed.HeatScore != nil || closed.TotalOutboundClicks == nil || *closed.TotalOutboundClicks == 0 {
		t.Fatal("closing a Site discarded recorded history or exposed heat")
	}
}

func profileStats(ctx context.Context, nav *Service, id string) (Stats, error) {
	profile, err := nav.Profile(ctx, catalog.New(nav.pool), yearbook.New(nav.pool), id)
	if err != nil {
		return Stats{}, err
	}
	return *profile.Stats, nil
}

func profileRelated(ctx context.Context, nav *Service, id string) ([]Card, error) {
	profile, err := nav.Profile(ctx, catalog.New(nav.pool), yearbook.New(nav.pool), id)
	return profile.Related, err
}

func checkHomepageRecent(t *testing.T, pool *pgxpool.Pool) {
	ctx := t.Context()
	tx, err := pool.Begin(ctx)
	must(t, err)
	defer tx.Rollback(ctx)
	exec := func(sql string) {
		t.Helper()
		_, err := tx.Exec(ctx, sql)
		must(t, err)
	}
	q := dbgen.New(tx)
	// Isolate the earlier migration fixtures without persisting any changes.
	exec(`UPDATE sites SET status='draft' WHERE status='published';
	 UPDATE games SET status='draft' WHERE status='published'`)
	rows, err := q.HomepageRecent(ctx, "en")
	must(t, err)
	if len(rows) != 0 {
		t.Fatal("unexpected empty-state entries")
	}
	exec(`INSERT INTO games(id,public_id,slug,status,content_rating,published_at,first_published_at)
	 SELECT uuidv7(),lpad(n::text,16,'0'),'recent-game-'||n,'published','sfw','2020-01-01',
	   date '2020-01-01'+n FROM generate_series(1,10) n;
	 INSERT INTO game_published_localizations(game_id,locale,name,summary,revision)
	 SELECT id,'en',slug,'',revision FROM games WHERE slug LIKE 'recent-game-%'`)
	rows, err = q.HomepageRecent(ctx, "zh")
	must(t, err)
	if len(rows) != 8 || rows[0].Slug != "recent-game-10" || rows[7].Slug != "recent-game-3" || rows[0].Locale != "en" {
		t.Fatalf("single source: %+v", rows)
	}
	exec(`INSERT INTO sites(id,public_id,slug,status,content_rating,published_at,first_published_at)
	 SELECT uuidv7(),lpad((n+100)::text,16,'0'),'recent-site-'||n,'published','sfw','2020-01-01',
	    date '2020-01-01'+n FROM generate_series(9,13) n;
	 INSERT INTO site_localizations(site_id,locale,name,summary)
	 SELECT id,lang,lang||slug,'' FROM sites CROSS JOIN unnest(ARRAY['en','zh']) lang WHERE slug LIKE 'recent-site-%';
	 UPDATE sites SET operating_status='closed' WHERE slug='recent-site-13';
	 UPDATE sites SET status='draft' WHERE slug='recent-site-12';
	 UPDATE sites SET content_rating='nsfw' WHERE slug='recent-site-11';
	 UPDATE games SET content_rating='nsfw' WHERE slug='recent-game-10';
	 UPDATE games SET status='archived', archived_at='2020-02-01' WHERE slug='recent-game-8';
	 UPDATE games SET updated_at='2025-12-01' WHERE slug='recent-game-1'`)
	check := func(want []string) {
		t.Helper()
		got, err := q.HomepageRecent(ctx, "zh")
		must(t, err)
		if len(got) != 8 || got[0].Kind != "sites" || got[0].Name != "zh"+want[0] {
			t.Fatalf("localized additions: %+v", got)
		}
		for i, slug := range want {
			if got[i].Slug != slug {
				t.Fatalf("at %d want %s, got %+v", i, slug, got)
			}
		}
	}
	check([]string{"recent-site-10", "recent-site-9", "recent-game-9", "recent-game-7", "recent-game-6", "recent-game-5", "recent-game-4", "recent-game-3"})
	_, err = database.WithNSFWVisibility(ctx, tx)
	must(t, err)
	check([]string{"recent-site-11", "recent-site-10", "recent-game-10", "recent-site-9", "recent-game-9", "recent-game-7", "recent-game-6", "recent-game-5"})
}
