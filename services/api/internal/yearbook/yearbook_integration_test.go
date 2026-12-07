//go:build integration

package yearbook

import (
	json "encoding/json/v2"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var (
	yearbookCN      = flag.String("yearbook-cn-config", "", "Explicit disposable D1 CN YAML")
	yearbookINTL    = flag.String("yearbook-intl-config", "", "Explicit disposable D1 INTL YAML")
	yearbookForward = flag.String("yearbook-forward-config", "", "Explicit empty loopback upgrade YAML")
	yearbookMeasure = flag.Bool("yearbook-measure", false, "Measure archive preview CPU")
)

const (
	publishedSite = "000000000000000a"
	annualSite    = "0000000000000010"
	migratingSite = "0000000000000011"
)

var siteScope = strings.Repeat("a", 64)

func checked(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func moment(value string) time.Time {
	parsed, err := time.Parse(time.RFC3339, value)
	if err != nil {
		panic(err)
	}
	return parsed
}

func execFixture(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	_, err := pool.Exec(t.Context(), sql, args...)
	checked(t, err)
}

func scalarFixture[T any](t *testing.T, pool *pgxpool.Pool, sql string, args ...any) T {
	t.Helper()
	var value T
	checked(t, pool.QueryRow(t.Context(), sql, args...).Scan(&value))
	return value
}

func fixture(t *testing.T, yaml, region, name string) (platform.DatabaseConfig, *pgxpool.Pool) {
	t.Helper()
	cfg, err := platform.LoadConfig(yaml)
	checked(t, err)
	d := cfg.Database
	if cfg.Deployment.Region != region || d == nil || d.Host != "127.0.0.1" || d.Name != name || d.Port == 5432 ||
		cfg.Storage != nil || cfg.Redis != nil || cfg.Harvest != nil || cfg.Management != nil {
		t.Fatal("not a disposable yearbook fixture")
	}
	pool, err := database.Open(t.Context(), *d)
	checked(t, err)
	t.Cleanup(pool.Close)
	return *d, pool
}

func newSite(t *testing.T, pool *pgxpool.Pool, publicID string) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	execFixture(t, pool, `INSERT INTO sites (id,public_id,slug,status,published_at,content_rating,primary_category)
 VALUES ($1,$2,'evidence-site','published','2024-01-01 UTC','sfw','community')`, id, publicID)
	execFixture(t, pool, "INSERT INTO site_localizations (site_id,locale,name,summary) VALUES ($1,'en','Evidence Site','Editorial summary')", id)
	return id
}

func addAddress(t *testing.T, pool *pgxpool.Pool, site uuid.UUID, host string, from time.Time, until *time.Time) addressFixture {
	t.Helper()
	address := uuid.NewV7()
	origin := "https://" + host
	execFixture(t, pool, "INSERT INTO site_addresses (id,site_id,url,kind,active) VALUES ($1,$2,$3,'primary',$4)", address, site, origin, until == nil)
	if until == nil {
		execFixture(t, pool, "UPDATE site_address_periods SET effective_from=$2 WHERE address_id=$1", address, stamp(from))
	} else {
		execFixture(t, pool, "INSERT INTO site_address_periods VALUES ($1,'primary',$2,$3)", address, stamp(from), stamp(*until))
	}
	return addressFixture{site, address, origin, from}
}

type addressFixture struct {
	site, address uuid.UUID
	origin        string
	from          time.Time
}

func (a addressFixture) http(destination string) string {
	return fmt.Sprintf(`{"origin":%q,"final_url":%q,"status":200}`, a.origin, "https://"+destination+"/?fixture=PRIVATE-FIXTURE")
}

func observe(t *testing.T, pool *pgxpool.Pool, addr addressFixture, when time.Time, scope, section, key, raw, previous string, change bool) {
	t.Helper()
	position := when.Unix()
	const rules = "gofurry-evidence-1"
	capability := "web." + section
	if section == "html" {
		capability = "web.http"
	}
	dimensions := jsontextScope(section)
	observation := uuid.NewV7()
	var record []byte
	if key != "" {
		record = fmt.Appendf(nil, `{"observed_at":%q,"received_at":%q,"position":%d,"scope":%s,"ruleset":%q,"content_hash":%q,"observation_id":%q,"facts":{%q:%s}}`,
			instant(when), instant(when), position, dimensions, rules, siteScope, observation.String(), key, raw)
	}
	q := dbgen.New(pool)
	checked(t, q.PutSiteWebV2Coverage(t.Context(), dbgen.PutSiteWebV2CoverageParams{SiteID: addr.site, AddressID: addr.address,
		SourceKey: addr.origin, Capability: capability, ScopeKey: scope, ObservedAt: stamp(when), LastResult: record, AddressFrom: stamp(addr.from)}))
	if !change {
		return
	}
	operation, priorRules := "baseline", ""
	var prior []byte
	if previous != "" {
		operation, priorRules, prior = "change", rules, []byte(previous)
	}
	_, err := q.AddSiteWebV2Change(t.Context(), dbgen.AddSiteWebV2ChangeParams{ID: uuid.NewV7(), SiteID: addr.site, AddressID: addr.address,
		AddressFrom: stamp(addr.from), Purpose: "primary", SourceKey: addr.origin, Capability: capability, ScopeKey: scope,
		Scope: dimensions, FactKey: key, EventKind: operation, PriorValue: prior, Value: []byte(raw), Ruleset: rules, PriorRuleset: priorRules,
		ObservationID: observation, Position: position, ContentHash: siteScope, ObservedAt: stamp(when), ReceivedAt: stamp(when)})
	checked(t, err)
}

func jsontextScope(section string) []byte {
	return fmt.Appendf(nil, `{"egress_region":"CN","dimensions":{"section":%q,"rrtype":"a"}}`, section)
}

func TestYearbookPostgreSQL(t *testing.T) {
	if *yearbookForward == "" {
		t.Skip("explicit disposable upgrade fixture required")
	}
	ctx := t.Context()
	cfg, pool := fixture(t, *yearbookForward, "CN", "gofurry_d1_forward_test")
	if n := scalarFixture[int](t, pool, "SELECT count(*) FROM pg_tables WHERE schemaname='public'"); n != 0 {
		t.Fatal("upgrade fixture must be empty")
	}
	const migrations = "../../migrations"
	preCutover := t.TempDir()
	files, err := filepath.Glob(migrations + "/*.sql")
	checked(t, err)
	for _, file := range files {
		if strings.HasPrefix(filepath.Base(file), "202612070002") {
			break
		}
		raw, err := os.ReadFile(file)
		checked(t, err)
		checked(t, os.WriteFile(filepath.Join(preCutover, filepath.Base(file)), raw, 0600))
	}
	checked(t, database.Migrate(ctx, cfg, preCutover, "up", io.Discard))
	legacySite := newSite(t, pool, migratingSite)
	seedLegacy(t, pool, legacySite)
	checked(t, database.Migrate(ctx, cfg, migrations, "up", io.Discard))
	if count := scalarFixture[int](t, pool, "SELECT count(*) FROM site_web_v2_changes WHERE site_id=$1", legacySite); count != 1 {
		t.Fatal("legacy fact was not migrated")
	}
	if count := scalarFixture[int](t, pool, "SELECT count(*) FROM site_daily_coverage WHERE site_id=$1", legacySite); count != 14 {
		t.Fatal("legacy records used by other readers were changed")
	}
	svc := New(pool)
	svc.now = func() time.Time { return moment("2026-01-08T00:00:00Z") }
	leap, err := svc.Generate(ctx, migratingSite, 2024)
	checked(t, err)
	if !leap.Published || leap.Document.Coverage.PeriodDays != 366 || leap.Document.Coverage.Days != 14 ||
		leap.Document.Coverage.Months[1]&(1<<28) == 0 || len(leap.Document.YearEnd) != 1 ||
		leap.Document.YearEnd[0].Observed != "2024-02-02T12:00:00Z" {
		t.Fatalf("legacy coverage was used as a fact confirmation: %+v", leap)
	}

	site := newSite(t, pool, annualSite)
	start, moved := moment("2025-11-11T12:00:00Z"), moment("2025-11-23T12:00:00Z")
	old := addAddress(t, pool, site, "old.example.org", start.Add(-time.Hour), &moved)
	current := addAddress(t, pool, site, "new.example.org", moved, nil)
	execFixture(t, pool, "UPDATE site_addresses SET active=true,kind='primary' WHERE id=$1", current.address)
	if rows := scalarFixture[int](t, pool, "SELECT count(*) FROM site_address_periods WHERE address_id=$1", current.address); rows != 1 {
		t.Fatal("saving an unchanged address created a lifecycle event")
	}
	quiet := "old.example.org"
	for i := range 13 {
		addr := old
		when := start.AddDate(0, 0, 2*i)
		if !when.Before(moved) {
			addr, quiet = current, "new.example.org"
		}
		observe(t, pool, addr, when, siteScope, "http", "http.response", addr.http(quiet), "", i == 0 || when.Equal(moved))
	}
	checkEligibility(t, svc, annualSite, 2025, false, "insufficient_evidence")
	week28 := start.AddDate(0, 0, 27)
	observe(t, pool, current, week28, siteScope, "http", "http.response", current.http("store.example.org"), current.http("new.example.org"), true)
	confirm := moment("2025-12-31T23:00:00Z")
	observe(t, pool, current, confirm, siteScope, "http", "http.response", current.http("store.example.org"), "", false)
	observe(t, pool, current, moment("2026-01-01T01:00:00Z"), siteScope, "http", "http.response", current.http("wrong-year.example.org"), "", false)
	// Bare coverage and a different detector scope do not advance the HTTP observation.
	observe(t, pool, current, confirm.Add(time.Minute), siteScope, "http", "", "", "", false)
	techScope := strings.Repeat("c", 64)
	techValue := `{"id":"astro","confidence":"high","evidence":["generator_meta"]}`
	observe(t, pool, current, week28, techScope, "html", "tech.detected.astro", techValue, "", true)
	emptyScope := strings.Repeat("d", 64)
	observe(t, pool, current, week28, emptyScope, "html", "tech.detected.vue", strings.Replace(techValue, "astro", "vue", 1), "", true)
	execFixture(t, pool, `UPDATE site_web_v2_coverage SET last_result=last_result || jsonb_build_object('facts','{}'::jsonb)
 WHERE address_id=$1 AND scope_key=$2`, current.address, emptyScope)
	svc.now = func() time.Time { return moment("2026-01-07T23:59:59Z") }
	checkEligibility(t, svc, annualSite, 2025, false, "grace_period_open")
	if _, err := svc.Generate(ctx, annualSite, 2025); !errors.Is(err, ErrEarly) {
		t.Fatal("open year was writable")
	}
	svc.now = func() time.Time { return moment("2026-01-08T00:00:00Z") }
	checkEligibility(t, svc, annualSite, 2025, true, "")
	var group sync.WaitGroup
	errs := make(chan error, 2)
	for range 2 {
		group.Go(func() { _, err := svc.reconcile(ctx, 2025, true, true); errs <- err })
	}
	group.Wait()
	close(errs)
	for err := range errs {
		checked(t, err)
	}
	pub, err := svc.Public(ctx, annualSite, 2025)
	checked(t, err)
	if pub.Revision != 1 || pub.Document.Coverage.Days != 15 || len(pub.Document.Timeline) != 2 || len(pub.Document.YearEnd) != 2 {
		t.Fatalf("wrong year closure: %+v", pub.Document)
	}
	http := pub.Document.YearEnd[slices.IndexFunc(pub.Document.YearEnd, func(f Fact) bool { return f.Kind == "http" })]
	if http.Value != "store.example.org" || http.Host != "new.example.org" || http.Observed != instant(confirm) || http.Detected != instant(moved) {
		t.Fatalf("wrong observation or source at year end: %+v", http)
	}
	if event := pub.Document.Timeline[0]; event.Kind != "domain" || event.Previous != "old.example.org" || event.Detected != instant(moved) {
		t.Fatalf("wrong migration: %+v", event)
	}
	raw, err := json.Marshal(pub)
	checked(t, err)
	if strings.Contains(string(raw), "PRIVATE-FIXTURE") || strings.Contains(string(raw), current.address.String()) {
		t.Fatal("private evidence reached public document")
	}
	original, err := svc.Generate(ctx, annualSite, 2025)
	checked(t, err)
	if original.Revision != 1 || !original.Published {
		t.Fatal("repeat generation made a new revision")
	}
	execFixture(t, pool, "UPDATE sites SET slug='renamed-evidence-site' WHERE id=$1", site)
	execFixture(t, pool, "UPDATE site_localizations SET name='Current name' WHERE site_id=$1", site)
	corrected, err := svc.Generate(ctx, annualSite, 2025)
	checked(t, err)
	still, err := svc.Public(ctx, annualSite, 2025)
	checked(t, err)
	if corrected.Revision != 2 || corrected.Published || still.Revision != 1 || still.Slug != "renamed-evidence-site" ||
		still.Document.Names[0].Name == still.CurrentNames[0].Name {
		t.Fatal("unpublished correction replaced archive identity")
	}
	if err := svc.Publish(ctx, annualSite, 2025, 2, strings.Repeat("f", 64)); !errors.Is(err, ErrConflict) {
		t.Fatal("mismatched revision digest could be published")
	}
	checked(t, svc.Publish(ctx, annualSite, 2025, 2, corrected.Digest))
	if year, err := svc.Public(ctx, annualSite, 2025); err != nil || year.Revision != 2 {
		t.Fatalf("reviewed revision unavailable: %v", err)
	}
	if *yearbookMeasure {
		measurePreviewCPU(t, svc, annualSite, 2025)
	}
	checked(t, svc.Hide(ctx, annualSite, 2025))
	if _, err := svc.Public(ctx, annualSite, 2025); !errors.Is(err, ErrMissing) {
		t.Fatal("hidden revision remained publicly readable")
	}
	audit, err := svc.Audit(ctx)
	checked(t, err)
	if slices.ContainsFunc(audit, func(row dbgen.AuditYearbookReferencesRow) bool { return row.Mismatches != 0 }) {
		t.Fatalf("orphan references: %+v", audit)
	}

	for _, target := range []struct{ path, region, name string }{
		{*yearbookCN, "CN", "gofurry_d1_cn_test"}, {*yearbookINTL, "INTL", "gofurry_d1_intl_test"},
	} {
		if target.path == "" {
			continue
		}
		_, db := fixture(t, target.path, target.region, target.name)
		seedPublicYearbook(t, db)
	}
}

func checkEligibility(t *testing.T, svc *Service, id string, year int32, want bool, reason string) {
	t.Helper()
	result, err := svc.Preview(t.Context(), id, year)
	checked(t, err)
	if result.Eligible != want || (reason != "" && !slices.Contains(result.Reasons, reason)) {
		t.Fatalf("eligibility %s %d: %v %v", id, year, result.Eligible, result.Reasons)
	}
}

func seedLegacy(t *testing.T, pool *pgxpool.Pool, site uuid.UUID) {
	t.Helper()
	address, source, binding, target := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	execFixture(t, pool, "INSERT INTO site_addresses (id,site_id,url,kind) VALUES ($1,$2,'https://old-layout.example.org','primary')", address, site)
	execFixture(t, pool, `INSERT INTO collection_sources (id,namespace,provider,resource_type,external_key,target_id)
 VALUES ($1,'fixture','web','origin','https://old-layout.example.org',$2)`, source, target)
	execFixture(t, pool, `INSERT INTO collection_bindings (id,source_id,resource_type,site_id,address_id,purpose,effective_from)
 VALUES ($1,$2,'origin',$3,$4,'primary','2024-01-01 UTC')`, binding, source, site, address)
	q := dbgen.New(pool)
	start := moment("2024-02-02T12:00:00Z")
	obs := uuid.NewV7()
	checked(t, q.AddSiteEvidenceChange(t.Context(), dbgen.AddSiteEvidenceChangeParams{
		ID: uuid.NewV7(), SiteID: site, BindingID: binding, TargetID: target, Epoch: uuid.NewV7(), Position: 1,
		Capability: "web.http", OutputSchema: 1, ScopeKey: siteScope, Scope: jsontextScope("http"),
		FactKey: "http.response", EventKind: "baseline",
		Value:   []byte(`{"origin":"https://old-layout.example.org","final_url":"https://old-layout.example.org/site"}`),
		Ruleset: "gofurry-evidence-1", SourceObservationID: &obs, ContentHash: siteScope, Evidence: "verified_observation",
		FirstObservedAt: stamp(start), SourceObservedAt: stamp(start), ReceivedAt: stamp(start),
	}))
	for i := range 14 {
		ago := 2 * i
		if i == 13 {
			ago = 27
		}
		checked(t, q.PutSiteDailyCoverage(t.Context(), dbgen.PutSiteDailyCoverageParams{
			SiteID: site, SourceID: source, BindingID: binding, Capability: "web.http", OutputSchema: 1, ScopeKey: siteScope,
			ConfirmedAt: stamp(start.AddDate(0, 0, ago)), EvidenceState: "present", ObservationID: uuid.NewV7(),
		}))
	}
}

func seedPublicYearbook(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	site := scalarFixture[uuid.UUID](t, pool, "SELECT id FROM sites WHERE public_id=$1", publishedSite)
	start := moment("2025-11-11T10:00:00Z")
	addr := addressFixture{site, uuid.NewV7(), "https://public-yearbook.example.com", start}
	execFixture(t, pool, "INSERT INTO site_addresses (id,site_id,url,kind,active) VALUES ($1,$2,$3,'alternate',false)", addr.address, site, addr.origin)
	execFixture(t, pool, "INSERT INTO site_address_periods (address_id,kind,effective_from,effective_until) VALUES ($1,'alternate',$2,'2026-01-01 UTC')", addr.address, stamp(start))
	for i := range 14 {
		observe(t, pool, addr, start.AddDate(0, 0, i*3), siteScope, "http", "http.response", addr.http("public-yearbook.example.com"), "", i == 0)
	}
}
