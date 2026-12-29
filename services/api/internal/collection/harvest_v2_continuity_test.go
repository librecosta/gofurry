package collection

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func TestSnapshotCannotAdvancePastRetainedHistory(t *testing.T) {
	state := dbgen.HarvestV2ResultSync{ResumeCursor: "prior", Position: 20}
	page := v2ResultPage{Cursor: "head", Position: 40, Entries: []v2Result{}}
	if validateV2Page(state, page, 3, true) == nil {
		t.Fatal("accepted a response that ignored resume")
	}
	page.ResumeCursor, page.ResumePosition = "advanced", 30
	if validateV2Page(state, page, 3, true) == nil {
		t.Fatal("accepted a gap without a retention boundary")
	}
}

func TestSteamProgressRequiresCommittedMembershipAndPosition(t *testing.T) {
	center := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/internal/v2/product/steam/collection-requests" {
			_, _ = w.Write([]byte(`{"state":"accepted"}`))
			return
		}
		if r.URL.Query().Get("sources") != "440" {
			t.Error("wrong source")
		}
		_, _ = w.Write([]byte(`[
			{"kind":"steam.assets","state":"completed","added_version":4,"result_position":8},
			{"kind":"steam.price","state":"completed","added_version":4,"result_position":9},
			{"kind":"steam.events","state":"running","history":true,"added_version":4,"result_position":7},
			{"kind":"steam.links","state":"failed","added_version":4,"result_position":0}]`))
	}))
	defer center.Close()
	consumer := NewV2Consumer(nil, V2ConsumerConfig{URL: center.URL})
	defer consumer.Close()
	for _, execution := range []string{"initial", "manual"} {
		if _, err := consumer.RequestCollection(t.Context(), "steam", OnDemandInput{Execution: execution}); err != nil {
			t.Fatal(err)
		}
		select {
		case <-consumer.steamWake:
		default:
			t.Fatal("acceptance did not wake Steam consumption")
		}
	}
	for _, step := range []struct {
		cursor            string
		version, position int64
		assets, price     string
	}{{"old", 3, 10, "syncing", "syncing"}, {"", 4, 10, "syncing", "syncing"}, {"new", 4, 8, "completed", "syncing"}, {"new", 4, 9, "completed", "completed"}} {
		items, err := consumer.SteamProgress(t.Context(), []string{"440"}, dbgen.HarvestV2ResultSync{Cursor: step.cursor, MemberVersion: step.version, Position: step.position})
		if err != nil || len(items) != 4 || items[0].State != step.assets || items[1].State != step.price || items[2].State != "running" || items[3].State != "failed" {
			t.Fatalf("wrong per-item barrier for %+v: %+v %v", step, items, err)
		}
	}
}

func testMembershipContinuity(t *testing.T, pool *pgxpool.Pool) {
	ctx := t.Context()
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	exec := func(sql string) { t.Helper(); _, err := pool.Exec(ctx, sql); check(err) }
	count := func(want int, sql string) {
		t.Helper()
		var n int
		check(pool.QueryRow(ctx, sql).Scan(&n))
		if n != want {
			t.Fatalf("wanted %d got %d: %s", want, n, sql)
		}
	}
	exec(`WITH game AS (INSERT INTO games(id,public_id,slug) VALUES(uuidv7(),'1919191919191919','continuity-fixture') RETURNING id)
 INSERT INTO game_sources(id,game_id,platform_code,external_key,source_url)
 SELECT uuidv7(interval '-6 days'),id,'steam','777777','https://store.steampowered.com/app/777777/' FROM game`)
	exec(`UPDATE harvest_v2_result_sync SET cursor='prior',position=100,member_version=10 WHERE provider='steam'`)
	exec(`INSERT INTO harvest_v2_result_current(id, provider, source_key, section, condition_key, content_hash, position, observed_at, received_at, egress_region, data)
	VALUES(uuidv7(),'steam','888888','price','{}',repeat('f',64),95,now(),now(),'us','{}')`)
	// Two minutes across midnight exercise both adjacent UTC hours and daily facts.
	observed := time.Now().UTC().Truncate(24 * time.Hour).Add(-24*time.Hour - time.Minute)
	facts := func(pos int64, at time.Time, current bool) []v2Result {
		var rows []v2Result
		add := func(section, condition, op, data string) {
			if current {
				op = "current"
			}
			rows = append(rows, v2Result{SourceKey: "777777", Section: section, ConditionKey: condition, ContentHash: fmt.Sprintf("%064x", pos), Position: pos, ObservedAt: at, ReceivedAt: at, EgressRegion: "us", Operation: op, Data: jsontext.Value(data)})
			pos++
		}
		const market = `{"language":"english","market":"US"}`
		const store = `{"app_id":777777,"tier":"observed_storefront","source_url":"https://store.steampowered.com/api/appdetails",`
		add("players", "{}", "sample", `{"app_id":777777,"tier":"official_api","source_url":"https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/","player_count":0,"result":1}`)
		add("price", market, "updated", store+`"state":"priced","amounts":{"currency":"USD","initial":200,"final":100,"discount_percent":50}}`)
		add("rich_details", market, "updated", store+`"release":{"coming_soon":false,"date_text":"Jan 1, 2025"},"platforms":{"windows":true}}`)
		return rows
	}
	// Keep the same content at two different observation times.
	old := facts(101, observed, false)
	newer := facts(104, observed.Add(2*time.Minute), true)
	for i := range old {
		old[i].ContentHash = newer[i].ContentHash
	}
	var snapshots atomic.Int32
	center := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		args := r.URL.Query()
		reset := func() {
			w.WriteHeader(410)
			_, _ = w.Write([]byte(`{"reason":"membership_changed","current_position":106}`))
		}
		out := map[string]any{"member_version": 12, "cursor": "head", "position": 106, "entries": []v2Result{}}
		switch {
		case args.Get("after") == "prior" || args.Get("page") == "invalidated":
			reset()
			return
		case strings.HasSuffix(r.URL.Path, "/snapshot"):
			if args.Get("additions") != "1" {
				t.Error("expected additive Steam recovery")
			}
			out["additions_since"] = 10
			out["entries"] = newer
			if snapshots.Add(1) == 1 {
				out["entries"] = newer[:1]
				out["member_version"] = 11
				out["next_page"] = "invalidated"
			}
			if args.Get("resume") == "prior" {
				out["resume_position"] = 100
				out["resume_cursor"] = "authorized"
			}
		case args.Get("after") == "authorized":
			out["collection_active"] = true
			out["entries"] = old
			out["position"] = 103
			out["cursor"] = "middle"
		case args.Get("after") == "middle":
			out["entries"] = facts(104, observed.Add(2*time.Minute), false)
		case args.Get("after") != "head":
			t.Error("unexpected cursor")
			w.WriteHeader(400)
			return
		}
		if err := json.MarshalWrite(w, out); err != nil {
			t.Error(err)
		}
	}))
	defer center.Close()
	tick := func(ctx context.Context) error {
		// New process-local state on each call. Only committed progress survives.
		consumer := NewV2Consumer(pool, V2ConsumerConfig{URL: center.URL, PageSize: 3})
		defer consumer.Close()
		_, err := consumer.withProvider(ctx, "steam")
		return err
	}
	check(tick(ctx))
	count(1, `SELECT count(*) FROM harvest_v2_result_current WHERE source_key='888888'`)
	const hours = `SELECT count(*) FROM game_player_daily d JOIN game_sources s ON s.id=d.game_source_id
    CROSS JOIN LATERAL jsonb_each(d.samples) j(k,v) WHERE s.external_key='777777' AND k IN ('46','0') AND v->>0='0'`
	count(1, hours)
	exec(`ALTER TABLE harvest_v2_result_history ADD CONSTRAINT reject_second CHECK(provider<>'steam' OR position<>102) NOT VALID`)
	if err := tick(ctx); err == nil {
		t.Fatal("never attempted the retained historical interval")
	}
	count(1, hours)
	count(0, `SELECT count(*) FROM harvest_v2_result_history WHERE source_key='777777'`)
	count(1, `SELECT count(*) FROM harvest_v2_result_sync WHERE provider='steam' AND cursor='authorized' AND position=100 AND history_target=106`)
	exec(`ALTER TABLE harvest_v2_result_history DROP CONSTRAINT reject_second`)
	check(tick(ctx))
	count(2, hours)
	// Replay an already committed interval on the disposable fixture.
	exec(`UPDATE harvest_v2_result_sync SET cursor='authorized',position=100,history_target=106 WHERE provider='steam'`)
	check(tick(ctx))
	count(2, hours)
	count(6, `SELECT count(*) FROM harvest_v2_result_history WHERE source_key='777777'`)
	count(2, `SELECT count(*) FROM game_price_observations p JOIN game_sources s ON s.id=p.game_source_id WHERE s.external_key='777777'`)
	count(2, `SELECT count(*) FROM steam_game_daily_facts f JOIN collection_bindings b ON b.id=f.binding_id JOIN game_sources s ON s.id=b.game_source_id WHERE s.external_key='777777' AND f.kind='release'`)
	count(3, `SELECT count(*) FROM harvest_v2_result_current WHERE source_key='777777' AND position>=104`)
	count(1, `SELECT count(*) FROM harvest_v2_result_sync WHERE provider='steam' AND cursor='head' AND position=106 AND history_target=0`)

	// No Admin calls. Hold the history run open while a price arrives just
	// after the first read. Keep the idle poll outside the test's lifetime.
	web, err := dbgen.New(pool).GetHarvestV2ResultSync(ctx, "web")
	check(err)
	var reads atomic.Int32
	checkpoint := make(chan string, 1)
	stream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		page := v2ResultPage{Entries: []v2Result{}, Cursor: web.Cursor, Position: web.Position, MemberVersion: web.MemberVersion}
		if strings.HasSuffix(r.URL.Path, "/steam") {
			page.Cursor, page.Position, page.MemberVersion, page.CollectionActive = "head", 106, 12, true
			n := reads.Add(1)
			if n == 3 {
				checkpoint <- r.URL.Query().Get("after")
			}
			if n > 1 {
				page.Cursor, page.Position = "next", 107
				if r.URL.Query().Get("after") == "head" {
					page.Entries = facts(106, observed.Add(3*time.Minute), false)[1:2]
				}
			}
		}
		_ = json.MarshalWrite(w, page)
	}))
	defer stream.Close()
	background, stop := context.WithCancel(ctx)
	consumer := NewV2Consumer(pool, V2ConsumerConfig{URL: stream.URL, PageSize: 3, PollInterval: 24 * time.Hour})
	defer consumer.Close()
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		consumer.Run(background, func(f *ResultFailure) {
			t.Errorf("background sync: %v", f)
			stop()
		})
	}()
	defer func() { stop(); <-finished }()
	// The third request must resume from the committed price, independent of runner speed.
	select {
	case cursor := <-checkpoint:
		if cursor != "next" {
			t.Fatalf("consumer resumed from %q before committing the price", cursor)
		}
	case <-finished:
		t.Fatal("consumer stopped before committing the price")
	}
	count(1, `SELECT count(*) FROM harvest_v2_result_sync WHERE provider='steam' AND position=107`)
	count(3, `SELECT count(*) FROM game_price_observations p JOIN game_sources s ON s.id=p.game_source_id WHERE s.external_key='777777'`)
}
