//go:build integration

package yearbook

import (
	"context"
	"flag"
	"io"
	"testing"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

var backlogConfig = flag.String("yearbook-backlog-config", "", "Explicit empty loopback Yearbook backlog YAML")

func TestYearbookBacklog(t *testing.T) {
	if *backlogConfig == "" {
		t.Skip("requires an isolated loopback PostgreSQL database")
	}
	cfg, pool := fixture(t, *backlogConfig, "INTL", "gofurry_yearbook_batch_native_test")
	ctx := t.Context()
	checked(t, database.Migrate(ctx, cfg, "../../migrations", "up", io.Discard))
	if scalarFixture[int](t, pool, "SELECT count(*) FROM sites") != 0 {
		t.Fatal("expected an empty fixture")
	}
	execFixture(t, pool, `INSERT INTO sites(id,public_id,slug,status,published_at,content_rating)
 SELECT uuidv7(),lpad(to_hex(n),16,'0'),'batch-site','published','2024-01-01 UTC','sfw' FROM generate_series(1,1002) n;
 INSERT INTO site_localizations(site_id,locale,name,summary) SELECT id,'en','Backlog site','' FROM sites;
 INSERT INTO site_addresses(id,site_id,kind,url)
 SELECT uuidv7(),id,'primary','https://site-'||public_id||'.example.org' FROM sites;
 UPDATE site_address_periods SET effective_from='2024-01-01 UTC';
 INSERT INTO site_web_v2_coverage(site_id,address_id,source_key,capability,scope_key,month,
   day_mask,first_confirmed_at,last_confirmed_at,address_from,last_result)
 SELECT a.site_id,a.id,a.url,'web.http',repeat('a',64),'2025-11-01',
   CASE WHEN s.public_id='0000000000000002' THEN 1 ELSE
    (SELECT bit_or(1::bigint << (CASE WHEN n=13 THEN 27 ELSE n*2 END)) FROM generate_series(0,13) n) END,
   '2025-11-01 UTC','2025-11-28 UTC',p.effective_from,
   jsonb_build_object('observed_at','2025-11-28T00:00:00Z','received_at','2025-11-28T01:00:00Z','position',1,
    'scope','{"egress_region":"cn","dimensions":{"section":"http"}}'::jsonb,'ruleset','web-passive-1',
    'content_hash',repeat('a',64),'observation_id',uuidv7(),'facts',jsonb_build_object(
      'http.response',jsonb_build_object('origin',a.url,'final_url',a.url,'status',200)))
 FROM sites s JOIN site_addresses a ON a.site_id=s.id JOIN site_address_periods p ON p.address_id=a.id;
 ALTER TABLE site_yearbooks ADD CONSTRAINT fixture_failed_write CHECK (public_id <> '0000000000000001') NOT VALID;`)

	svc := New(pool)
	now := moment("2026-01-08T12:00:00Z")
	svc.now = func() time.Time { return now }
	started := time.Now()
	candidates, err := dbgen.New(pool).YearbookCandidates(ctx, dbgen.YearbookCandidatesParams{
		FirstYear: 2025, LastYear: 2025, Automatic: true, RecheckBefore: stamp(now.AddDate(0, 0, -7)), BatchSize: reconcileBatch,
	})
	checked(t, err)
	if len(candidates) != reconcileBatch {
		t.Fatalf("first page contained %d candidates", len(candidates))
	}
	t.Logf("candidate selection: %s", time.Since(started))
	started = time.Now()
	assessment, err := svc.Preview(ctx, "0000000000000003", 2025)
	checked(t, err)
	if !assessment.Eligible {
		t.Fatal("backlog fixture did not qualify")
	}
	t.Logf("single preview: %s", time.Since(started))
	started = time.Now()
	preview, err := svc.Reconcile(ctx, 2025, false)
	checked(t, err)
	t.Logf("first %d assessments: %s", len(preview), time.Since(started))
	started = time.Now()
	first, err := svc.Generate(ctx, "0000000000000003", 2025)
	checked(t, err)
	if !first.Published {
		t.Fatal("fixture could not publish")
	}
	t.Logf("first publish: %s", time.Since(started))

	workerCtx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	failed := make(chan MaintenanceFailure, 4)
	done := make(chan struct{})
	started = time.Now()
	go func() {
		defer close(done)
		svc.run(workerCtx, 10*time.Millisecond, func(event MaintenanceFailure) { failed <- event })
	}()
	ticker := time.NewTicker(20 * time.Millisecond)
	defer ticker.Stop()
	for {
		if scalarFixture[int](t, pool, "SELECT count(*) FROM site_yearbooks WHERE status='published'") == 1000 {
			break
		}
		select {
		case <-ticker.C:
		case <-workerCtx.Done():
			t.Fatal("a persistent write failure starved the publishing backlog")
		}
	}
	t.Logf("1000 released editions with a persistent failure, 10ms test batch interval: %s", time.Since(started))
	cancel()
	<-done
	select {
	case failure := <-failed:
		if failure.PublicID != "0000000000000001" || failure.Stage != "persist" {
			t.Fatalf("unexpected maintenance failure: %+v", failure)
		}
	default:
		t.Fatal("missing diagnostic for the failed candidate")
	}
	if len(failed) != 0 {
		t.Fatal("failed candidate was repeatedly processed in the same pass")
	}
	if n := scalarFixture[int](t, pool, "SELECT count(*) FROM site_yearbooks WHERE public_id='0000000000000002' AND latest_revision=0"); n != 1 {
		t.Fatal("ineligible candidate was not marked as checked")
	}
	execFixture(t, pool, "ALTER TABLE site_yearbooks DROP CONSTRAINT fixture_failed_write")
	final, err := svc.reconcilePage(ctx, 2025, true, true, dbgen.YearbookCandidatesRow{}, nil)
	checked(t, err)
	checked(t, final.failure)
	if len(final.results) != 1 || !final.results[0].Published {
		t.Fatal("failed candidate could not publish in the next pass")
	}
	started = time.Now()
	empty, err := svc.reconcilePage(ctx, 2025, true, true, dbgen.YearbookCandidatesRow{}, nil)
	checked(t, err)
	if len(empty.results) != 0 || empty.more {
		t.Fatal("the completed annual range still had eligible work")
	}
	t.Logf("empty maintenance pass: %s", time.Since(started))
}
