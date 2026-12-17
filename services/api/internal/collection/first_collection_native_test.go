package collection

import (
	json "encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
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
		case "/internal/v2/product/steam/collection-requests":
			if down.Load() {
				w.WriteHeader(http.StatusServiceUnavailable)
				return
			}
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
			_, _ = io.WriteString(w, `{"execution":"initial","provider":"steam","state":"accepted","initial_requests":{"4080000003":"019565ce-5e82-77cb-9f1f-f0f956c9b3ca"}}`)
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
		t.Fatal("the unavailable Center must not accept work")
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
	leased, err := q.ClaimHarvestFirstCollections(ctx, 1)
	check(err)
	if len(leased) != 1 || leased[0].PublicID != game.PublicID || leased[0].Attempts != 2 {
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
	if input.Execution != "initial" || input.Refresh || !slices.Equal(input.SourceKeys, []string{"4080000003"}) ||
		!input.History || !slices.Equal(input.Kinds, []string{"steam.details", "steam.assets", "steam.events", "steam.players", "steam.price"}) {
		t.Fatalf("unexpected first collection: %+v", input)
	}
	if processed, err := collector.deliverFirstCollection(ctx, q); processed || err != nil {
		t.Fatalf("completed intent must be removed, got %v %v", processed, err)
	}
	verifyQuoteEgress(t, pool, game.PublicID)
	verifyInitialEvidence(t, pool, game.PublicID)
	check(q.EnqueueHarvestFirstCollection(ctx, intent))
	_, err = pool.Exec(ctx, "UPDATE game_sources SET active=false WHERE external_key='4080000003'")
	check(err)
	if processed, err := restarted.deliverFirstCollection(ctx, q); !processed || err != nil || len(requests) != 0 {
		t.Fatalf("unbound source must not be submitted: %v %v", processed, err)
	}
	if _, err := q.ReadHarvestFirstCollection(ctx, dbgen.ReadHarvestFirstCollectionParams(intent)); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("unbound source must release the obsolete intent: %v", err)
	}
	verifyBatchedDelivery(t, pool)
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

func verifyBatchedDelivery(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	ctx := t.Context()
	q := dbgen.New(pool)
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	var owners []dbgen.EnqueueHarvestFirstCollectionParams
	for n := range 42 {
		key := fmt.Sprint(4010000000 + n)
		source := func(k string) catalog.Source {
			return catalog.Source{PlatformCode: "steam", ExternalKey: k, SourceURL: "https://store.steampowered.com/app/" + k + "/"}
		}
		sources := []catalog.Source{source(key)}
		if n == 0 {
			sources = append(sources, source("4020000000"))
		}
		game, err := catalog.New(pool).CreateGame(ctx, catalog.GameInput{
			Editorial: catalog.Editorial{Slug: "batch-" + key, Localizations: []catalog.Localization{{Locale: "en", Name: key}}}, Sources: sources,
		})
		check(err)
		owner := dbgen.EnqueueHarvestFirstCollectionParams{Provider: "steam", PublicID: game.PublicID}
		owners = append(owners, owner)
		check(q.EnqueueHarvestFirstCollection(ctx, owner))
	}
	var code atomic.Int32
	var calls atomic.Int32
	var omit atomic.Bool
	var seen sync.Map
	center := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		var input OnDemandInput
		if err := json.UnmarshalRead(r.Body, &input); err != nil || len(input.SourceKeys) > firstBatchSize || len(input.SourceKeys) != len(input.SourceVersions) {
			t.Error("invalid batch", err)
			w.WriteHeader(400)
			return
		}
		if code.Load() != 0 {
			w.WriteHeader(int(code.Load()))
			return
		}
		if slices.Contains(input.SourceKeys, "4010000041") {
			w.WriteHeader(400)
			return
		}
		coverage := map[string]string{}
		for _, key := range input.SourceKeys {
			if input.SourceVersions[key] <= 0 {
				t.Error("missing activation")
			}
			if prior, ok := seen.LoadOrStore(key, input.SourceVersions[key]); ok && prior != input.SourceVersions[key] {
				t.Error("unstable delivery")
			}
			if !omit.Load() || key != "4020000000" {
				coverage[key] = uuid.NewV7().String()
			}
		}
		w.WriteHeader(202)
		if err := json.MarshalWrite(w, OnDemandStatus{Provider: "steam", Execution: "initial", State: "accepted", InitialRequests: coverage}); err != nil {
			t.Error(err)
		}
	}))
	defer center.Close()
	c := NewV2Consumer(pool, V2ConsumerConfig{URL: center.URL})
	defer c.Close()
	makeDue := func() {
		_, err := pool.Exec(ctx, "UPDATE harvest_first_collection SET available_at=clock_timestamp() WHERE failed_reason IS NULL")
		check(err)
	}
	code.Store(429)
	if ok, err := c.deliverFirstCollection(ctx, q); !ok || OnDemandHTTPStatus(err) != 429 || calls.Load() != 1 {
		t.Fatalf("split a rate limit: %v", err)
	}
	code.Store(0)
	makeDue()
	// A stale completion after a replacement must not erase the new intent.
	old, err := q.ClaimHarvestFirstCollections(ctx, 1)
	check(err)
	check(q.EnqueueHarvestFirstCollection(ctx, dbgen.EnqueueHarvestFirstCollectionParams{Provider: "steam", PublicID: old[0].PublicID}))
	check(q.CompleteHarvestFirstCollections(ctx, dbgen.CompleteHarvestFirstCollectionsParams{Provider: "steam", Ids: []string{old[0].PublicID}, Fences: []pgtype.Timestamptz{old[0].AvailableAt}}))
	_, err = q.ReadHarvestFirstCollection(ctx, dbgen.ReadHarvestFirstCollectionParams{Provider: "steam", PublicID: old[0].PublicID})
	check(err)
	omit.Store(true)
	var wg sync.WaitGroup
	for range 2 {
		wg.Go(func() {
			for {
				ok, err := c.deliverFirstCollection(ctx, q)
				if err != nil && !errors.Is(err, errProtocol) && !memberError(err) {
					t.Error(err)
					return
				}
				if !ok {
					return
				}
			}
		})
	}
	wg.Wait()
	var total, failed int
	check(pool.QueryRow(ctx, "SELECT count(*),count(failed_reason) FROM harvest_first_collection").Scan(&total, &failed))
	if total != 2 || failed != 1 {
		t.Fatalf("partial and bad owners: %d/%d", total, failed)
	}
	rejected, err := q.ReadHarvestFirstCollection(ctx, dbgen.ReadHarvestFirstCollectionParams(owners[41]))
	check(err)
	if !rejected.Valid {
		t.Fatal("wrong owner rejected")
	}
	omit.Store(false)
	makeDue()
	ok, err := c.deliverFirstCollection(ctx, q)
	check(err)
	if !ok {
		t.Fatal("lost multi-source owner")
	}
	if _, err := q.ReadHarvestFirstCollection(ctx, dbgen.ReadHarvestFirstCollectionParams(owners[0])); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal("fully covered owner retained")
	}
	if calls.Load() >= 42 {
		t.Fatal("delivery was not batched")
	}
}

func verifyInitialEvidence(t *testing.T, pool *pgxpool.Pool, publicID string) {
	t.Helper()
	ctx := t.Context()
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	tx, err := pool.Begin(ctx)
	check(err)
	defer tx.Rollback(ctx)
	q := dbgen.New(tx)
	const app = "4080000003"
	bindings, err := v2SteamBindings(ctx, q, app)
	check(err)
	b := bindings[0]
	count := func(want int, stmt string, args ...any) {
		t.Helper()
		var n int
		check(tx.QueryRow(ctx, stmt, args...).Scan(&n))
		if n != want {
			t.Fatalf("expected %d, got %d: %s", want, n, stmt)
		}
	}
	// Backdate only the fixture activation to test both sides of its fence.
	at := time.Now().UTC().Truncate(time.Second).Add(-time.Minute)
	_, err = tx.Exec(ctx, "UPDATE collection_bindings SET effective_from=$2 WHERE id=$1", b.BindingID, at)
	check(err)
	observed := at.Add(-time.Minute)
	const rich = `{"app_id":4080000003,"tier":"observed_storefront","source_url":"https://store.steampowered.com/api/appdetails","release":{"coming_soon":false,"date_text":"Jan 1, 2025"},"platforms":{"windows":true}}`
	const english = `{"language":"english","market":"US"}`
	e := v2Result{SourceKey: app, Section: "rich_details", ConditionKey: english, ContentHash: strings.Repeat("a", 64), Operation: "current", Position: 1,
		EgressRegion: "us", Data: []byte(rich), ObservedAt: observed, ReceivedAt: observed}
	project := func(item v2Result) uuid.UUID {
		t.Helper()
		id := uuid.NewV7()
		check(new(steamProjection).project(ctx, q, "steam", id, item, true))
		return id
	}
	invalid := e
	invalid.Partial = true
	project(invalid)
	invalid = e
	invalid.ObservedAt = at.Add(-7 * time.Hour)
	project(invalid)
	invalid = e
	invalid.ConditionKey = `{"language":"schinese","market":"CN"}`
	project(invalid)
	count(0, "SELECT count(*) FROM steam_initial_facts")
	seed := project(e)
	project(e)
	count(2, "SELECT count(*) FROM steam_initial_facts WHERE observation_id=$1 AND observed_at=$2 AND confirmed_at=$2", seed, observed)
	count(1, `SELECT count(*) FROM game_channel_facts($1,NULL,'en','us','us') WHERE release_state='released' AND release->>'first_observed_available_on' IS NULL`, b.GameID)
	rows, err := q.CurrentSteamDailyFacts(ctx, []uuid.UUID{b.BindingID})
	check(err)
	if len(rows) != 2 || rows[0].ObservationID != seed {
		t.Fatal("missing initial display evidence", rows)
	}
	price := e
	price.Section = "price"
	price.Data = []byte(`{"app_id":4080000003,"tier":"observed_storefront","source_url":"https://store.steampowered.com/api/appdetails","state":"free"}`)
	project(price)
	sample := e
	sample.Section = "players"
	sample.Data = []byte(`{"app_id":4080000003,"tier":"official_api","source_url":"https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/","player_count":7,"result":1}`)
	project(sample)
	count(0, `SELECT (SELECT count(*) FROM steam_game_daily_facts)+(SELECT count(*) FROM steam_change_days)
     +(SELECT count(*) FROM steam_game_availability_evidence)+(SELECT count(*) FROM game_price_observations)+(SELECT count(*) FROM game_player_daily)`)
	later := e
	later.ObservedAt = at.Add(time.Second)
	later.ReceivedAt = later.ObservedAt
	later.Position++
	later.Data = []byte(strings.Replace(strings.Replace(rich, "false", "true", 1), `,"platforms":{"windows":true}`, "", 1))
	real := project(later)
	project(e)
	rows, err = q.CurrentSteamDailyFacts(ctx, []uuid.UUID{b.BindingID})
	check(err)
	if len(rows) != 2 || rows[0].ObservationID != real || rows[1].ObservationID != seed {
		t.Fatal("missing fields or stale replacement", rows)
	}
	count(1, "SELECT count(*) FROM steam_game_daily_facts WHERE observation_id=$1", real)
	count(1, `SELECT count(*) FROM game_channel_facts($1,NULL,'en','us','us') WHERE release_state='upcoming'`, b.GameID)
	count(1, `SELECT count(*) FROM games g JOIN game_localizations l ON l.game_id=g.id WHERE g.public_id=$1 AND g.status='draft' AND l.name='Collection Fixture'`, publicID)
	_, err = tx.Exec(ctx, "UPDATE collection_bindings SET effective_until=transaction_timestamp() WHERE id=$1", b.BindingID)
	check(err)
	project(e)
	next, err := v2SteamBindings(ctx, q, app)
	check(err)
	if next[0].BindingID == b.BindingID {
		t.Fatal("rebound to old identity")
	}
	count(0, "SELECT count(*) FROM steam_display_facts WHERE binding_id=$1", next[0].BindingID)
}
