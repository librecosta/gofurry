package management

import (
	"io"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

func TestNativeManagementSnapshot(t *testing.T) {
	if *harvestInventoryFixture == "" {
		t.Skip("requires isolated PostgreSQL")
	}
	cfg, err := platform.LoadConfig(*harvestInventoryFixture)
	if err != nil || !filepath.IsAbs(*harvestInventoryFixture) || cfg.Database == nil || cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_native_test") {
		t.Fatal("management fixture requires a dedicated loopback *_native_test database")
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
	directory := catalog.New(pool)
	game, err := directory.CreateGame(ctx, catalog.GameInput{Editorial: catalog.Editorial{Slug: "revision-snapshot-fixture", Localizations: []catalog.Localization{{Locale: "en", Name: "Before the commit"}}}})
	check(err)

	writer, err := pool.Begin(ctx)
	check(err)
	defer writer.Rollback(ctx)
	_, err = writer.Exec(ctx, "LOCK TABLE game_localizations IN ACCESS EXCLUSIVE MODE")
	check(err)
	type response struct {
		game catalog.GameManagement
		err  error
	}
	reading := make(chan response, 1)
	go func() {
		game, err := directory.ManagementGame(ctx, game.PublicID)
		reading <- response{game, err}
	}()
	for deadline := time.Now().Add(3 * time.Second); ; {
		var waiting bool
		check(pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
AND wait_event_type='Lock' AND query LIKE '-- name: ManagementGameText %')`).Scan(&waiting))
		if waiting {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the reader did not reach the second query")
		}
		time.Sleep(20 * time.Millisecond)
	}
	_, err = writer.Exec(ctx, "UPDATE games SET revision=revision+1 WHERE id=$1", game.ID)
	check(err)
	_, err = writer.Exec(ctx, "UPDATE game_localizations SET name='After the commit' WHERE game_id=$1 AND locale='en'", game.ID)
	check(err)
	check(writer.Commit(ctx))
	first := <-reading
	check(first.err)
	if first.game.Revision != game.Revision || len(first.game.Localizations) != 1 || first.game.Localizations[0].Name != "Before the commit" {
		t.Fatalf("the initial read mixed revisions: %d %+v", first.game.Revision, first.game.Localizations)
	}
	latest, err := directory.ManagementGame(ctx, game.PublicID)
	check(err)
	if latest.Revision != game.Revision+1 || len(latest.Localizations) != 1 || latest.Localizations[0].Name != "After the commit" {
		t.Fatalf("the next read did not see the committed revision: %d %+v", latest.Revision, latest.Localizations)
	}
}
