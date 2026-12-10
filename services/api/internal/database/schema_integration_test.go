//go:build integration

package database_test

import (
	"context"
	"flag"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/server"
	"github.com/rs/zerolog"
)

var emptyConfig = flag.String("empty-wallpaper-config", "", "Explicit isolated gofurry_c2_*_empty_test YAML")

func TestExplicitMigrationOnly(t *testing.T) {
	if *emptyConfig == "" {
		t.Skip("requires explicit empty test database")
	}
	cfg, e := platform.LoadConfig(*emptyConfig)
	if e != nil {
		t.Fatal(e)
	}
	if cfg.Database == nil || !strings.HasPrefix(cfg.Database.Name, "gofurry_c2_") || !strings.HasSuffix(cfg.Database.Name, "_empty_test") || cfg.Database.User != "gofurry_c2_test" || cfg.Management != nil {
		t.Fatal("not an isolated empty test configuration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	pool, e := database.Open(ctx, *cfg.Database)
	if e != nil {
		t.Fatal(e)
	}
	defer pool.Close()
	var owner string
	pool.QueryRow(ctx, "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()").Scan(&owner)
	if owner != cfg.Database.User {
		t.Fatal("database ownership mismatch")
	}
	count := func() int {
		var n int
		if e := pool.QueryRow(ctx, "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'").Scan(&n); e != nil {
			t.Fatal(e)
		}
		return n
	}
	if count() != 0 {
		t.Fatal("expected an empty isolated database")
	}
	if e = database.Migrate(ctx, *cfg.Database, "../../migrations", "status", io.Discard); e != nil {
		t.Fatal(e)
	}
	if count() != 0 {
		t.Fatal("status wrote schema")
	}
	app := server.New(zerolog.Nop(), cfg)
	if e = app.Wallpapers.Ready(ctx); e == nil {
		t.Fatal("unmigrated schema reported ready")
	}
	if e = app.App.Shutdown(); e != nil {
		t.Fatal(e)
	}
	if count() != 0 {
		t.Fatal("server automatically migrated")
	}
	if e = database.Migrate(ctx, *cfg.Database, "../../migrations", "up", io.Discard); e != nil {
		t.Fatal(e)
	}
	defer func() {
		// Only objects installed into the verified empty, disposable fixture schema are removed.
		if _, e := pool.Exec(context.Background(), "DROP SCHEMA public CASCADE; CREATE SCHEMA public AUTHORIZATION pg_database_owner"); e != nil {
			t.Errorf("isolated fixture cleanup: %v", e)
		}
	}()
	for _, relation := range []struct {
		name string
		want bool
	}{
		{"start_wallpapers", true}, {"site_web_v2_current", true}, {"game_collection_effective_members", true},
		{"legacy_import_batches", false}, {"steam_discovery_state", false}, {"site_evidence_changes", false},
		{"steam_change_processing", true}, {"steam_game_changes", true}, {"steam_game_daily_facts", true},
		{"game_price_observations", true}, {"game_player_daily", true}, {"collection_bindings", true}, {"harvest_v2_result_sync", true},
		{"steam_change_registry", false}, {"steam_change_checkpoints", false}, {"steam_fact_reset_inputs", false}, {"steam_fact_inputs", false},
		{"collection_plans", false}, {"collection_plan_bindings", false}, {"collection_consumer", false}, {"collection_current", false}, {"collection_gaps", false},
	} {
		var exists bool
		if e := pool.QueryRow(ctx, "SELECT to_regclass($1) IS NOT NULL", "public."+relation.name).Scan(&exists); e != nil {
			t.Fatal(e)
		}
		if exists != relation.want {
			t.Errorf("relation %s exists=%t, want %t", relation.name, exists, relation.want)
		}
	}
}
