package collection

import (
	json "encoding/json/v2"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

func TestNativeFirstCollectionDelivery(t *testing.T) {
	if *nativeV2ResultsConfig == "" {
		t.Skip("requires a dedicated loopback PostgreSQL fixture")
	}
	cfg, err := platform.LoadConfig(*nativeV2ResultsConfig)
	if err != nil || !filepath.IsAbs(*nativeV2ResultsConfig) || cfg.Database == nil ||
		cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_native_test") {
		t.Fatal("expected an absolute fixture YAML and a loopback *_native_test database")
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

	var down atomic.Bool
	down.Store(true)
	requests := make(chan OnDemandInput, 2)
	center := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/internal/v2/product/steam/sync":
			if down.Load() {
				w.WriteHeader(http.StatusServiceUnavailable)
			} else {
				w.WriteHeader(http.StatusNoContent)
			}
		case "/internal/v2/product/steam/collection-requests":
			var input OnDemandInput
			if err := json.UnmarshalRead(r.Body, &input); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			requests <- input
			w.WriteHeader(http.StatusAccepted)
			_, _ = io.WriteString(w, `{"id":"fixture","state":"pending"}`)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer center.Close()

	game, err := catalog.New(pool).CreateGame(ctx, catalog.GameInput{
		Editorial: catalog.Editorial{Slug: "first-collection-fixture", Localizations: []catalog.Localization{{Locale: "en", Name: "Collection Fixture"}}},
		Sources:   []catalog.Source{{PlatformCode: "steam", ExternalKey: "4080000003", SourceURL: "https://store.steampowered.com/app/4080000003/"}},
	})
	check(err)
	q := dbgen.New(pool)
	check(q.EnqueueHarvestFirstCollection(ctx, dbgen.EnqueueHarvestFirstCollectionParams{Provider: "steam", PublicID: game.PublicID}))
	collector := NewV2Consumer(pool, V2ConsumerConfig{URL: center.URL})
	defer collector.Close()
	var status remoteStatus
	if processed, err := collector.deliverFirstCollection(ctx, q); !processed || !errors.As(err, &status) || int(status) != http.StatusServiceUnavailable {
		t.Fatalf("expected transient failure, got %v %v", processed, err)
	}
	if len(requests) != 0 {
		t.Fatal("attempted collection before synchronizing the source")
	}
	if processed, err := collector.deliverFirstCollection(ctx, q); processed || err != nil {
		t.Fatalf("failed delivery must be deferred, got %v %v", processed, err)
	}

	_, err = pool.Exec(ctx, "UPDATE harvest_first_collection SET available_at = clock_timestamp() WHERE public_id = $1", game.PublicID)
	check(err)
	down.Store(false)
	processed, err := collector.deliverFirstCollection(ctx, q)
	check(err)
	if !processed || len(requests) != 1 {
		t.Fatal("did not deliver the saved intent")
	}
	input := <-requests
	if input.Execution != "manual" || input.Refresh || !slices.Equal(input.SourceKeys, []string{"4080000003"}) ||
		!slices.Equal(input.Kinds, []string{"steam.details", "steam.assets", "steam.events", "steam.players"}) {
		t.Fatalf("unexpected first collection: %+v", input)
	}
	if processed, err := collector.deliverFirstCollection(ctx, q); processed || err != nil {
		t.Fatalf("completed intent must be removed, got %v %v", processed, err)
	}
}
