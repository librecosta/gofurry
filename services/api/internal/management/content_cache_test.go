package management

import (
	"context"
	"flag"
	"io"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/wallpaper"
)

var cacheConfig = flag.String("native-content-cache-config", "", "explicit disposable PostgreSQL fixture YAML")

func TestNativeCacheInvalidation(t *testing.T) {
	if *cacheConfig == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	cfg, err := platform.LoadConfig(*cacheConfig)
	siteMust(t, err)
	if !filepath.IsAbs(*cacheConfig) || cfg.Database == nil || cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_native_test") {
		t.Fatal("requires a dedicated loopback fixture")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	siteMust(t, database.Migrate(ctx, *cfg.Database, "../../migrations", "up", io.Discard))
	pool, err := database.Open(ctx, *cfg.Database)
	siteMust(t, err)
	defer pool.Close()
	q := dbgen.New(pool)
	version := func(scope string) uuid.UUID {
		t.Helper()
		v, e := q.MainContentGeneration(ctx, scope)
		siteMust(t, e)
		return v
	}
	games, sites, home, annual := version("games"), version("sites"), version("home"), version("games-yearbook")
	tx, err := pool.Begin(ctx)
	siteMust(t, err)
	siteMust(t, dbgen.New(tx).InvalidateMainContent(ctx, "all"))
	if version("games") != games {
		t.Fatal("uncommitted invalidation leaked")
	}
	siteMust(t, tx.Rollback(ctx))
	if version("sites") != sites {
		t.Fatal("rollback invalidated content")
	}
	for _, sql := range []string{
		"INSERT INTO games(id,public_id,slug,status,content_rating,published_at,first_published_at) VALUES (uuidv7(),'b004000000000099','cache-fixture','published','sfw',now(),now())",
		"UPDATE games SET content_rating='nsfw' WHERE public_id='b004000000000099'",
		"UPDATE games SET status='draft',published_at=NULL WHERE public_id='b004000000000099'",
		"DELETE FROM games WHERE public_id='b004000000000099'",
	} {
		result, err := pool.Exec(ctx, sql)
		siteMust(t, err)
		if result.RowsAffected() != 1 || version("games") == games || version("home") == home || version("games-yearbook") == annual || version("sites") != sites {
			t.Fatal("wrong invalidation scope", sql)
		}
		games, home, annual = version("games"), version("home"), version("games-yearbook")
	}
	logger := platform.NewLogger(io.Discard)
	store := maincache.New(pool, nil, logger)
	defer store.Close()
	actor, token := uuid.NewV7(), uuid.NewV7().String()
	cfg.Management = &platform.ManagementConfig{Token: token}
	app := New(logger, cfg, wallpaper.New(pool, nil, true), &Operations{Pool: pool, Content: store, Catalog: catalog.New(pool)})
	defer app.Shutdown()
	post := func(role, area string, want int) uuid.UUID {
		t.Helper()
		id := uuid.NewV7()
		req := httptest.NewRequest("POST", "/internal/v1/ops/content-cache/invalidate", strings.NewReader(`{"scope":"`+area+`"}`))
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-LC-Actor-ID", actor.String())
		req.Header.Set("X-LC-Actor-Name", "Fixture")
		req.Header.Set("X-LC-Actor-Role", role)
		req.Header.Set("X-Request-ID", id.String())
		resp, err := app.Test(req)
		siteMust(t, err)
		defer resp.Body.Close()
		if resp.StatusCode != want {
			t.Fatalf("scope %s: %d", area, resp.StatusCode)
		}
		return id
	}
	post("developer", "all", 403)
	post("operator", "*", 400)
	if version("games") != games {
		t.Fatal("rejected invalidation committed")
	}
	rid := post("operator", "games-yearbook", 200)
	receipt, err := q.ManagementReceipt(ctx, dbgen.ManagementReceiptParams{RequestID: rid, ActorID: actor})
	siteMust(t, err)
	if receipt.Action != "cache.invalidate" || receipt.Target != "games-yearbook" || version("games") != games || version("games-yearbook") == annual {
		t.Fatal("wrong receipt or invalidation")
	}
	post("owner", "all", 200)
	if version("games") == games || version("sites") == sites || version("home") == home {
		t.Fatal("partial invalidation")
	}
}
