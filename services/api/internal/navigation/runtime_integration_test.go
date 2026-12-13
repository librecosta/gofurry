//go:build integration

package navigation

import (
	"errors"
	"flag"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var runtimeConfig = flag.String("runtime-config", "", "Disposable catalog fixture with production Runtime grants")

func TestRuntimeInteractions(t *testing.T) {
	if *runtimeConfig == "" {
		t.Skip("requires the provisioned catalog Runtime fixture")
	}
	cfg, err := platform.LoadConfig(*runtimeConfig)
	must(t, err)
	d := cfg.Database
	if d == nil || d.Host != "127.0.0.1" || d.Name != "gofurry_runtime_test" || d.User != "gofurry_runtime" || d.MaxConnections < 2 {
		t.Fatal("expected an isolated Runtime database with at least two connections")
	}
	ctx := t.Context()
	pool, err := database.Open(ctx, *d)
	must(t, err)
	defer pool.Close()
	if !value[bool](t, pool, "SELECT session_user = 'gofurry_runtime' AND current_user = session_user") {
		t.Fatal("interaction checks require a direct Runtime login")
	}

	execute(t, pool, `INSERT INTO sites(id, public_id, slug, status, content_rating, published_at, first_published_at)
 VALUES (uuidv7(),'b004000000000011','visible-site','published','sfw',now(),now());
INSERT INTO sites(id, public_id, slug, content_rating) VALUES (uuidv7(),'b004000000000012','draft-site','sfw');
INSERT INTO sites(id, public_id, slug, content_rating, status, archived_at)
 VALUES (uuidv7(),'b004000000000013','archived-site','sfw','archived',now());
INSERT INTO games(id, public_id, slug, status, content_rating, published_at, first_published_at)
 VALUES (uuidv7(),'b004000000000001','visible-game','published','sfw',now(),now()),
        (uuidv7(),'b004000000000002','hidden-game','published','nsfw',now(),now());
INSERT INTO games(id, public_id, slug, content_rating) VALUES (uuidv7(),'b004000000000003','draft-game','sfw');
INSERT INTO game_published_localizations(game_id,locale,name,summary,revision)
 SELECT id,'en',slug,'',1 FROM games`)
	channel := value[uuid.UUID](t, pool, `INSERT INTO game_sources(id,game_id,platform_code,external_key,source_url)
 SELECT uuidv7(),id,'steam','440','https://store.steampowered.com/app/440/'
 FROM games WHERE slug='visible-game' RETURNING id`)

	tx, err := pool.Begin(ctx)
	must(t, err)
	defer tx.Rollback(ctx)
	q := dbgen.New(tx)
	day := pgDay(time.Now())
	site := func(id string, outbound int32, want int64) {
		t.Helper()
		n, err := q.CountNavigationInteraction(ctx, dbgen.CountNavigationInteractionParams{
			UtcDay: day, PublicID: id, Detail: 1 - outbound, Outbound: outbound,
		})
		must(t, err)
		if n != want {
			t.Fatalf("site %s affected %d rows, want %d", id, n, want)
		}
	}
	game := func(id string, source *uuid.UUID, want int64) {
		t.Helper()
		p := dbgen.CountGameInteractionParams{UtcDay: day, PublicID: id, Detail: 1, ChannelID: source}
		if source != nil {
			p.Detail, p.Outbound = 0, 1
		}
		n, err := q.CountGameInteraction(ctx, p)
		must(t, err)
		if n != want {
			t.Fatalf("game %s affected %d rows, want %d", id, n, want)
		}
	}
	site("b004000000000011", 1, 1)
	game("b004000000000001", nil, 1)
	site("b004000000000011", 0, 1)
	game("b004000000000001", &channel, 1)
	site("b004000000000012", 0, 0)
	site("b004000000000013", 0, 0)
	game("b004000000000002", nil, 0)
	game("b004000000000003", nil, 0)
	invalid := uuid.NewV7()
	game("b004000000000001", &invalid, 0)

	// A second session cannot change publication while the counter holds FOR SHARE.
	for _, lock := range []string{
		"SELECT id FROM sites WHERE slug='visible-site' FOR NO KEY UPDATE NOWAIT",
		"SELECT id FROM games WHERE slug='visible-game' FOR NO KEY UPDATE NOWAIT",
	} {
		_, err := pool.Exec(ctx, lock)
		var pg *pgconn.PgError
		if !errors.As(err, &pg) || pg.Code != "55P03" {
			t.Fatalf("expected a conflicting row lock, got %v", err)
		}
	}
	must(t, tx.Commit(ctx))
	for _, table := range []string{"site_interaction_days", "game_interaction_days"} {
		if !value[bool](t, pool, "SELECT count(*)=1 AND sum(detail_views)=1 AND sum(outbound_clicks)=1 FROM "+table) {
			t.Fatalf("unexpected daily totals in %s", table)
		}
	}
	for _, view := range []string{"site_public_navigation", "game_channel_public"} {
		if !value[bool](t, pool, `SELECT bool_and(has_column_privilege(attrelid,attnum,'UPDATE') = (attname='id'))
 FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped`, view) {
			t.Fatalf("expected UPDATE on id alone for %s", view)
		}
	}
}
