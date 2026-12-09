package management

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"github.com/librecosta/gofurry/services/api/internal/wallpaper"
)

func TestNativeManagedImageReclamation(t *testing.T) {
	if *harvestInventoryFixture == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	cfg, err := platform.LoadConfig(*harvestInventoryFixture)
	if err != nil || !filepath.IsAbs(*harvestInventoryFixture) || cfg.Database == nil || cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_native_test") {
		t.Fatal("asset fixture requires a dedicated loopback *_native_test database")
	}
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	ctx := t.Context()
	check(database.Migrate(ctx, *cfg.Database, "../../migrations", "up", io.Discard))
	pool, err := database.Open(ctx, *cfg.Database)
	check(err)
	defer pool.Close()
	q := dbgen.New(pool)
	key := storage.GameImagePrefix + strings.Repeat("a", 64) + ".webp"
	owner, err := q.ReserveGameImage(ctx, dbgen.ReserveGameImageParams{ObjectKey: key, Width: 10, Height: 10})
	check(err)
	check(q.MarkGameImageReady(ctx, key))
	var exists, storageDown atomic.Bool
	exists.Store(true)
	var deletes atomic.Int32
	objects := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/fixture/"+key || !exists.Load() {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		switch r.Method {
		case http.MethodHead:
			w.Header().Set("ETag", `"fixture"`)
			w.Header().Set("X-Amz-Meta-Owner", owner.String())
		case http.MethodDelete:
			deletes.Add(1)
			if storageDown.Load() {
				w.WriteHeader(http.StatusServiceUnavailable)
				return
			}
			if r.Header.Get("If-Match") != `"fixture"` {
				w.WriteHeader(http.StatusPreconditionFailed)
				return
			}
			exists.Store(false)
			w.WriteHeader(http.StatusNoContent)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	}))
	defer objects.Close()
	assets := storage.New(platform.StorageConfig{Endpoint: objects.URL, Bucket: "fixture", Region: "auto", AccessKeyID: "fixture", SecretAccessKey: "fixture", PublicBaseURL: objects.URL})
	defer assets.Close()
	const token = "asset_fixture_management_token_000000000000"
	cfg.Management = &platform.ManagementConfig{Token: token}
	directory := catalog.New(pool).WithAssets(assets)
	ops := &Operations{Pool: pool, Catalog: directory, Region: cfg.Deployment.Region, Assets: assets}
	address := siteListen(t, New(platform.NewLogger(io.Discard), cfg, wallpaper.New(pool, nil, true), ops))
	remove := func(want int) {
		t.Helper()
		req, err := http.NewRequestWithContext(ctx, http.MethodDelete, address+"/internal/v1/ops/storage/object?key="+url.QueryEscape(key), nil)
		check(err)
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("X-Request-ID", uuid.NewV7().String())
		req.Header.Set("X-LC-Region", cfg.Deployment.Region)
		req.Header.Set("X-LC-Actor-ID", uuid.NewV7().String())
		req.Header.Set("X-LC-Actor-Name", "Asset fixture")
		req.Header.Set("X-LC-Actor-Role", "owner")
		res, err := http.DefaultClient.Do(req)
		check(err)
		defer res.Body.Close()
		if res.StatusCode != want {
			body, _ := io.ReadAll(res.Body)
			t.Fatalf("delete returned %d, wanted %d: %s", res.StatusCode, want, body)
		}
	}
	exec := func(statement string, args ...any) {
		t.Helper()
		_, err := pool.Exec(ctx, statement, args...)
		check(err)
	}
	createReference := func(slug string) error {
		_, err := directory.CreateGame(ctx, catalog.GameInput{Editorial: catalog.Editorial{Slug: slug, Localizations: []catalog.Localization{
			{Locale: "en", Name: slug, Description: "![Fixture](" + key + ")"},
		}}})
		return err
	}
	for _, slug := range []string{"asset-reference-one", "asset-reference-two"} {
		check(createReference(slug))
	}
	remove(http.StatusConflict)
	exec(`UPDATE game_localizations SET description='' WHERE game_id=(SELECT id FROM games WHERE slug='asset-reference-one')`)
	remove(http.StatusConflict)
	exec(`UPDATE game_localizations SET description='' WHERE game_id=(SELECT id FROM games WHERE slug='asset-reference-two')`)

	exec(`CREATE FUNCTION fixture_reject_asset_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture commit failure'; END $$;
CREATE CONSTRAINT TRIGGER fixture_reject_asset_commit AFTER UPDATE ON managed_game_images DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.deletion_pending) EXECUTE FUNCTION fixture_reject_asset_commit()`)
	remove(http.StatusServiceUnavailable)
	row, err := q.ReadGameImage(ctx, key)
	check(err)
	if row.DeletionPending || !exists.Load() || deletes.Load() != 0 {
		t.Fatal("a failed database commit must leave the object and registry untouched")
	}
	exec(`DROP TRIGGER fixture_reject_asset_commit ON managed_game_images; DROP FUNCTION fixture_reject_asset_commit()`)
	storageDown.Store(true)
	remove(http.StatusServiceUnavailable)
	row, err = q.ReadGameImage(ctx, key)
	check(err)
	if !row.DeletionPending || !exists.Load() || deletes.Load() == 0 {
		t.Fatal("a failed storage deletion must leave a recoverable registry marker")
	}
	if err := createReference("asset-reference-retry"); !errors.Is(err, catalog.ErrGameDescriptionImage) {
		t.Fatalf("a pending image must be unavailable for new references: %v", err)
	}
	storageDown.Store(false)
	remove(http.StatusOK)
	remove(http.StatusOK)
	if exists.Load() {
		t.Fatal("the repeated request must finish pending reclamation")
	}
}
