package collection

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func testNativeV2Web(t *testing.T, pool *pgxpool.Pool) {
	ctx := t.Context()
	require := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		_, err := pool.Exec(ctx, sql, args...)
		require(err)
	}
	count := func(want int, sql string, args ...any) {
		t.Helper()
		var got int
		require(pool.QueryRow(ctx, sql, args...).Scan(&got))
		if got != want {
			t.Fatalf("wanted %d, got %d for %s", want, got, sql)
		}
	}
	const origin = "https://retention.example.org"
	const publicID = "0000000000000043"
	site, address := uuid.NewV7(), uuid.NewV7()
	at := time.Now().UTC().Truncate(time.Second)
	exec("DELETE FROM harvest_v2_result_sync WHERE provider='web'")
	exec(`INSERT INTO sites(id,public_id,slug,status,published_at,content_rating) VALUES($1,$2,'web-fixture','published',now(),'sfw')`, site, publicID)
	exec(`INSERT INTO site_addresses(id,site_id,kind,url) VALUES($1,$2,'primary',$3)`, address, site, origin)
	exec(`UPDATE site_address_periods SET effective_from=$1 WHERE address_id=$2`, at.Add(-120*time.Hour), address)
	exec(`INSERT INTO site_localizations(site_id,locale,name,summary) VALUES($1,'en','Web fixture','')`, site)

	const partial = `{"title":"Prefix","ruleset_version":"web-passive-1"}`
	const complete = `{"title":"Full","ruleset_version":"web-passive-1","technology":[{"id":"astro","category":"framework","confidence":"high","evidence":["generator:astro"]}]}`
	const response = `{"origin":"https://retention.example.org","final_url":"https://retention.example.org/","status":200,"ruleset_version":"web-passive-1"}`
	item := func(position int64, section, op, hash, data string, hours int) v2Result {
		result := v2Result{SourceKey: origin, Section: section, ConditionKey: "{}", Position: position, Operation: op,
			ContentHash: strings.Repeat(hash, 64), EgressRegion: "cn",
			ObservedAt: at.Add(-time.Duration(hours) * time.Hour), ReceivedAt: at}
		if data != "" {
			result.Data = jsontext.Value(data)
		}
		return result
	}
	var step atomic.Int32
	fixture := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer v2-fixture" {
			http.Error(w, "", http.StatusUnauthorized)
			return
		}
		send := func(position int64, cursor, next string, entries ...v2Result) {
			if entries == nil {
				entries = []v2Result{}
			}
			body, err := json.Marshal(v2ResultPage{Entries: entries, Position: position, Cursor: cursor, NextPage: next, MemberVersion: 1})
			if err != nil {
				t.Error(err)
			}
			_, _ = w.Write(body)
		}
		switch r.URL.Path {
		case "/internal/v2/results/web/content":
			http.NotFound(w, r)
		case "/internal/v2/results/web/snapshot":
			switch {
			case step.Load() == 8:
				e := item(10, "html", "current", "f", partial, 1)
				e.Partial = true
				if r.URL.Query().Get("resume") != "confirmed" {
					t.Error("lost the boundary of the failed page")
				}
				if err := json.MarshalWrite(w, v2ResultPage{Entries: []v2Result{e}, Position: 10, Cursor: "rebuilt", MemberVersion: 1,
					RetainedThrough: 8, ResumePosition: 8, ResumeCursor: "after-gap"}); err != nil {
					t.Error(err)
				}
			case step.Load() == 10:
				send(15, "registered", "", item(15, "html", "current", "e", partial, 0))
			case r.URL.Query().Get("page") == "":
				e := item(1, "html", "current", "a", partial, 60)
				e.Partial = true
				send(2, "base", "next", e)
			case step.Load() == 0:
				w.WriteHeader(http.StatusServiceUnavailable)
			case step.Load() == 1:
				send(2, "base", "", item(2, "http", "current", "b", `{"status":999}`, 65))
			default:
				send(2, "base", "", item(2, "http", "current", "b", response, 65))
			}
		case "/internal/v2/results/web":
			switch step.Load() {
			case 3:
				send(3, "partial", "", item(3, "html", "partial", "a", partial, 52))
			case 4:
				send(4, "complete", "", item(4, "html", "updated", "c", complete, 54))
			case 5:
				send(5, "new-partial", "", item(5, "html", "partial", "d", partial, 30))
			case 6:
				send(7, "confirmed", "", item(6, "html", "confirmed", "c", "", 24), item(7, "http", "updated", "b", response, 23))
			case 7:
				send(8, "missing", "", item(8, "html", "confirmed", "e", "", 22))
			case 8:
				send(10, "rebuilt", "")
			case 9:
				send(11, "withdrawn", "", item(11, "html", "updated", "e", partial, 0))
			case 10:
				w.WriteHeader(http.StatusGone)
				body, err := json.Marshal(v2SnapshotRequired{Reason: "registration_changed", RetainedThrough: 12, CurrentPosition: 15})
				if err != nil {
					t.Error(err)
				}
				_, _ = w.Write(body)
			default:
				http.NotFound(w, r)
			}
		default:
			http.NotFound(w, r)
		}
	}))
	defer fixture.Close()
	cfg := V2ConsumerConfig{URL: fixture.URL, ResultsToken: "v2-fixture", PageSize: 4}
	consumer := NewV2Consumer(pool, cfg)
	defer func() { consumer.Close() }()
	tick := func(n int32) error {
		t.Helper()
		step.Store(n)
		_, err := consumer.withProvider(ctx, "web")
		return err
	}
	fail := func(n int32, phase, stage, reason, section string, position int64) {
		t.Helper()
		var f *ResultFailure
		err := tick(n)
		if !errors.As(err, &f) || f.Provider != "web" || f.Phase != phase || f.Stage != stage ||
			f.Reason != reason || f.Section != section || (section != "" && f.Source != origin) || f.Position != position {
			t.Fatalf("unexpected diagnostics for step %d: %+v (%v)", n, f, err)
		}
	}
	checkpoint := func(cursor string, position int64) {
		t.Helper()
		count(1, `SELECT count(*) FROM harvest_v2_result_sync WHERE provider='web' AND cursor=$1 AND position=$2`, cursor, position)
	}
	fail(0, "snapshot", "fetch_page", "Harvest HTTP 503", "", 0)
	count(1, `SELECT count(*) FROM harvest_v2_result_stage WHERE provider='web' AND partial`)
	count(0, `SELECT count(*) FROM harvest_v2_result_current WHERE provider='web'`)
	consumer.Close()
	consumer = NewV2Consumer(pool, cfg)
	fail(1, "snapshot", "project_snapshot_result", "harvest_protocol", "http", 2)
	checkpoint("", 0)
	count(1, `SELECT count(*) FROM harvest_v2_result_stage WHERE provider='web'`)
	count(0, `SELECT count(*) FROM site_web_v2_current WHERE site_id=$1`, site)
	require(tick(2))
	checkpoint("base", 2)
	count(1, `SELECT count(*) FROM harvest_v2_result_sync WHERE provider='web' AND last_success_at IS NOT NULL`)
	count(1, `SELECT count(*) FROM harvest_v2_result_current WHERE provider='web' AND section='html' AND partial`)
	count(1, `SELECT count(*) FROM site_web_v2_coverage WHERE site_id=$1`, site)
	count(0, `SELECT count(*) FROM site_web_v2_current WHERE site_id=$1 AND section='html'`, site)
	q := dbgen.New(pool)
	if _, err := q.ManagementSiteHTML(ctx, publicID); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal("partial observation became an editorial suggestion", err)
	}
	require(tick(3))
	require(tick(4)) // Complete observation predates the newest partial.
	require(tick(5))
	suggestion, err := q.ManagementSiteHTML(ctx, publicID)
	require(err)
	if suggestion.SourceKey != origin || !strings.Contains(string(suggestion.Data), "Full") {
		t.Fatal("a later partial observation replaced the complete site suggestion")
	}
	count(1, `SELECT count(*) FROM harvest_v2_result_current WHERE provider='web' AND section='html' AND position=4 AND NOT partial`)
	count(1, `SELECT count(*) FROM site_web_v2_current WHERE site_id=$1 AND section='html' AND position=4 AND facts ? 'tech.detected.astro'`, site)
	count(1, `SELECT count(*) FROM site_web_v2_coverage WHERE site_id=$1 AND last_result->>'position'='4'`, site)

	exec(`ALTER TABLE site_web_v2_current ADD CONSTRAINT simulated_pg_failure CHECK(position<>7)`)
	fail(6, "incremental", "project_result", "collection_database_or_state", "http", 7)
	checkpoint("new-partial", 5)
	count(0, `SELECT count(*) FROM site_web_v2_coverage WHERE site_id=$1 AND last_result->>'position'='6'`, site)
	exec(`ALTER TABLE site_web_v2_current DROP CONSTRAINT simulated_pg_failure`)
	require(tick(6))
	checkpoint("confirmed", 7)
	count(1, `SELECT count(*) FROM site_web_v2_coverage WHERE site_id=$1 AND last_result->>'position'='6'`, site)
	count(0, `SELECT count(*) FROM harvest_v2_result_history WHERE provider='web' AND operation='confirmed'`)

	fail(7, "incremental", "recover_content", "confirmed_content_missing", "html", 8)
	count(1, `SELECT count(*) FROM harvest_v2_result_sync WHERE provider='web' AND last_reset='confirmed_content_missing' AND resume_cursor='confirmed'`)
	count(1, `SELECT count(*) FROM site_web_v2_current WHERE site_id=$1 AND section='html' AND position=6`, site)
	require(tick(8))
	count(1, `SELECT count(*) FROM harvest_v2_result_gaps WHERE provider='web' AND previous_position=7 AND reason='history_expired' AND retained_through=8`)
	checkpoint("after-gap", 8)
	require(tick(8))
	checkpoint("rebuilt", 10)
	count(1, `SELECT count(*) FROM site_web_v2_current WHERE site_id=$1 AND section='html' AND position=6 AND facts ? 'tech.detected.astro'`, site)
	require(tick(9))
	count(1, `SELECT count(*) FROM site_web_v2_changes WHERE site_id=$1 AND position=11 AND fact_key='tech.detected.astro' AND value='null'`, site)
	detail, err := catalog.New(pool).PublishedSite(ctx, publicID)
	require(err)
	for _, fact := range detail.Technology {
		if fact.Kind == "fingerprint" {
			t.Fatal("a withdrawn signal remained public")
		}
	}
	require(tick(10))
	checkpoint("registered", 15)
	count(1, `SELECT count(*) FROM harvest_v2_result_gaps WHERE provider='web' AND previous_position=11 AND reason='registration_changed'`)

	exec(`INSERT INTO harvest_v2_result_history(id,provider,position,source_key,section,condition_key,content_hash,operation,observed_at,received_at,egress_region,data)
 SELECT uuidv7(),p,1001,$1,'http','{}',repeat('a',64),'updated',$2,$2,'cn','{}'
 FROM unnest(ARRAY['steam','web']) p`, origin, at.AddDate(0, 0, -31))
	removed, err := q.PruneHarvestV2WebHistory(ctx, timestamp(at.AddDate(0, 0, -30)))
	require(err)
	if removed != 1 {
		t.Fatalf("pruned %d rows, expected only the expired Web row", removed)
	}
	count(1, `SELECT count(*) FROM harvest_v2_result_history WHERE provider='steam' AND position=1001`)
	count(1, `SELECT count(*) FROM harvest_v2_result_history WHERE provider='web' AND position=7`)
}
