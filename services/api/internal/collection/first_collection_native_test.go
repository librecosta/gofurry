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

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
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
	var rejected atomic.Bool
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
			if rejected.Load() {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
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
	intent := dbgen.EnqueueHarvestFirstCollectionParams{Provider: "steam", PublicID: game.PublicID}
	check(q.EnqueueHarvestFirstCollection(ctx, intent))
	_, err = pool.Exec(ctx, "UPDATE harvest_first_collection SET available_at = clock_timestamp()-interval '36 hours' WHERE public_id = $1", game.PublicID)
	check(err)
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

	makeDue := func() {
		t.Helper()
		_, err := pool.Exec(ctx, "UPDATE harvest_first_collection SET available_at = clock_timestamp() WHERE public_id = $1", game.PublicID)
		check(err)
	}
	makeDue()
	leased, err := q.ClaimHarvestFirstCollection(ctx)
	check(err)
	if leased.PublicID != game.PublicID || leased.Attempts != 2 {
		t.Fatalf("the next attempt did not recover the previous intent: %+v", leased)
	}
	restarted := NewV2Consumer(pool, V2ConsumerConfig{URL: center.URL})
	defer restarted.Close()
	if processed, err := restarted.deliverFirstCollection(ctx, q); processed || err != nil {
		t.Fatalf("the restarted process must honor the lease: %v %v", processed, err)
	}
	makeDue()
	down.Store(false)
	rejected.Store(true)
	if processed, err := restarted.deliverFirstCollection(ctx, q); !processed || OnDemandHTTPStatus(err) != http.StatusBadRequest {
		t.Fatalf("expected an identifiable rejection: %v %v", processed, err)
	}
	failure, err := q.ReadHarvestFirstCollection(ctx, dbgen.ReadHarvestFirstCollectionParams(intent))
	check(err)
	if !failure.Valid {
		t.Fatal("the rejection must remain readable")
	}
	makeDue()
	if processed, err := restarted.deliverFirstCollection(ctx, q); processed || err != nil {
		t.Fatalf("a rejected intent must not be retried without a new request: %v %v", processed, err)
	}
	check(q.EnqueueHarvestFirstCollection(ctx, intent))
	rejected.Store(false)
	processed, err := restarted.deliverFirstCollection(ctx, q)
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
	verifyQuoteEgress(t, pool, game.PublicID)
	check(q.EnqueueHarvestFirstCollection(ctx, intent))
	_, err = pool.Exec(ctx, "UPDATE game_sources SET active=false WHERE external_key='4080000003'")
	check(err)
	if processed, err := restarted.deliverFirstCollection(ctx, q); processed || err != nil {
		t.Fatalf("unbound source must not be submitted: %v %v", processed, err)
	}
	if _, err := q.ReadHarvestFirstCollection(ctx, dbgen.ReadHarvestFirstCollectionParams(intent)); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("unbound source must release the obsolete intent: %v", err)
	}
}

func verifyQuoteEgress(t *testing.T, pool *pgxpool.Pool, gameID string) {
	t.Helper()
	ctx := t.Context()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	_, err = tx.Exec(ctx, `
INSERT INTO harvest_v2_result_sync (provider) VALUES ('steam') ON CONFLICT DO NOTHING;
INSERT INTO harvest_v2_result_current
(id,provider,source_key,section,condition_key,content_hash,position,observed_at,received_at,egress_region,data)
SELECT uuidv7(),'steam','4080000003','price',
       jsonb_build_object('market',market,'language','english','region',egress)::text,
       repeat('a',64),position,now()-make_interval(hours=>age),now(),egress,
       jsonb_build_object('app_id','4080000003','tier','observed_storefront',
           'source_url','https://store.steampowered.com/api/appdetails','state','priced',
           'amounts',jsonb_build_object('currency',currency,'final_minor',amount))
FROM (VALUES ('cn','CNY','us',1,2,1200),('cn','CNY','cn',2,5,1300),
             ('us','USD','cn',3,3,799),('hk','HKD','hk',4,47,1999),('hk','HKD','us',5,49,900))
     AS sample(market,currency,egress,position,age,amount)`)
	if err != nil {
		t.Fatal(err)
	}
	for _, sample := range []struct {
		market, currency, egress string
		amount                   int
	}{{"cn", "CNY", "us", 1200}, {"us", "USD", "cn", 799}, {"hk", "HKD", "hk", 1999}} {
		var egress, currency string
		var amount int
		err := tx.QueryRow(ctx, `SELECT price->>'egress_region', price#>>'{amounts,currency}', (price#>>'{amounts,final_minor}')::int
 FROM game_channel_quotes($1,$2,'cn') JOIN games ON games.id=game_id WHERE public_id=$3`, sample.market, sample.currency, gameID).Scan(&egress, &currency, &amount)
		if err != nil || egress != sample.egress || currency != sample.currency || amount != sample.amount {
			t.Fatalf("market %s selected %s %s %d: %v", sample.market, egress, currency, amount, err)
		}
	}
}
