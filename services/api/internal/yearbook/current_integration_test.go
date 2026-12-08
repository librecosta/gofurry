//go:build integration

package yearbook

import (
	"context"
	"errors"
	"flag"
	"io"
	"testing"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

var yearbookCurrent = flag.String("yearbook-current-config", "", "Explicit empty loopback Yearbook snapshot YAML")

func TestCurrentYearbookLifecycle(t *testing.T) {
	if *yearbookCurrent == "" {
		t.Skip("requires an isolated loopback PostgreSQL database")
	}
	ctx := t.Context()
	cfg, pool := fixture(t, *yearbookCurrent, "CN", "gofurry_d1_forward_test")
	checked(t, database.Migrate(ctx, cfg, "../../migrations", "up", io.Discard))
	const id = "0000000000000001"
	const shortID = "0000000000000002"
	site := newSite(t, pool, id)
	short := newSite(t, pool, shortID)
	start := moment("2024-01-01T00:00:00Z")
	a := addAddress(t, pool, site, "calendar.example.org", start, nil)
	b := addAddress(t, pool, short, "brief.example.org", start, nil)
	first := moment("2024-02-28T10:00:00Z")
	leap := moment("2024-02-29T10:00:00Z")
	for _, entry := range []addressFixture{a, b} {
		observe(t, pool, entry, first, siteScope, "http", "http.response", entry.http("archive.example.org"), "", true)
	}
	observe(t, pool, a, leap, siteScope, "http", "http.response", a.http("archive.example.org"), "", false)
	execFixture(t, pool, `INSERT INTO site_operating_history (site_id,previous_status,operating_status,effective_on,confirmed_at,actor)
  VALUES ($1,'active','closed','2024-03-01','2024-02-28 UTC','fixture')`, site)
	svc := New(pool)
	now := first.Add(time.Hour)
	svc.now = func() time.Time { return now }
	checked(t, svc.refreshCurrent(ctx, id, 2024))
	checked(t, svc.refreshCurrent(ctx, shortID, 2024))
	initial, err := svc.Public(ctx, id, 2024)
	checked(t, err)
	if initial.Edition != "current" || initial.Revision != 0 || initial.RecordedThrough != "2024-02-28" ||
		initial.Document.Coverage.PeriodDays != 59 || initial.Document.Coverage.Days != 1 || len(initial.Document.Timeline) != 0 {
		t.Fatalf("unexpected first snapshot: %+v", initial)
	}
	now = now.Add(time.Hour)
	checked(t, svc.refreshCurrent(ctx, id, 2024))
	repeated, err := svc.Public(ctx, id, 2024)
	checked(t, err)
	if repeated.UpdatedAt != initial.UpdatedAt {
		t.Fatal("identical snapshot was rewritten")
	}
	now = leap.Add(time.Hour)
	checked(t, svc.refreshCurrent(ctx, id, 2024))
	refreshed, err := svc.Public(ctx, id, 2024)
	checked(t, err)
	if refreshed.Document.Coverage.Days != 2 || refreshed.Document.Coverage.PeriodDays != 60 || refreshed.Document.Coverage.Months[1]&(1<<28) == 0 {
		t.Fatal("UTC leap day did not enter the next snapshot")
	}
	now = now.Add(refreshPeriod)
	execFixture(t, pool, "UPDATE site_yearbook_schedule SET last_publication_year=2023,next_current_at=$1,next_history_at=$2",
		stamp(now), stamp(now.Add(refreshPeriod)))
	worker, cancel := context.WithTimeout(ctx, 5*time.Second)
	done := make(chan struct{})
	started := time.Now()
	go func() {
		defer close(done)
		svc.run(worker, time.Millisecond, nil)
	}()
	for !scalarFixture[bool](t, pool, "SELECT next_current_at=$1 FROM site_yearbook_schedule", stamp(now.Add(refreshPeriod))) && worker.Err() == nil {
		time.Sleep(5 * time.Millisecond)
	}
	cancel()
	<-done
	refreshed, err = svc.Public(ctx, id, 2024)
	checked(t, err)
	if refreshed.Document.Coverage.PeriodDays != 67 || refreshed.UpdatedAt != instant(now) {
		t.Fatal("the scheduled refresh did not replace the leap-year snapshot")
	}
	t.Logf("two scheduled snapshot refreshes with PostgreSQL and persisted next due time: %s", time.Since(started))
	execFixture(t, pool, "UPDATE sites SET operating_status='closed' WHERE id=$1", site)
	_, err = svc.Public(ctx, id, 2024)
	checked(t, err)
	for _, update := range []string{
		"status='draft'", "status='archived',archived_at=now()", "status='published',archived_at=NULL,content_rating='adult'",
	} {
		execFixture(t, pool, "UPDATE sites SET "+update+" WHERE id=$1", site)
		if _, err = svc.Public(ctx, id, 2024); !errors.Is(err, ErrMissing) {
			t.Fatalf("unexpected visibility: %v", err)
		}
	}
	execFixture(t, pool, "UPDATE sites SET status='published',content_rating='sfw',operating_status='active' WHERE id=$1", site)
	years, err := svc.Years(ctx, id)
	checked(t, err)
	if len(years) != 1 || years[0].Edition != "current" || years[0].UpdatedAt != refreshed.UpdatedAt {
		t.Fatalf("unexpected list: %+v", years)
	}
	now = moment("2025-01-07T23:59:59Z")
	if _, err = svc.Generate(ctx, id, 2024); !errors.Is(err, ErrEarly) {
		t.Fatalf("publication escaped grace: %v", err)
	}
	_, err = svc.Public(ctx, id, 2024)
	checked(t, err)
	// The finished year gets facts that arrived after the published snapshot cutoff.
	for i := range 14 {
		at := moment("2024-12-03T12:00:00Z").AddDate(0, 0, 2*i)
		observe(t, pool, a, at, siteScope, "http", "http.response", a.http("archive.example.org"), "", false)
	}
	now = moment("2025-01-08T00:00:00Z")
	result, err := svc.Generate(ctx, id, 2024)
	checked(t, err)
	finished, err := svc.Public(ctx, id, 2024)
	checked(t, err)
	if !result.Published || finished.Edition != "published" || finished.Revision != 1 ||
		finished.Document.Coverage.PeriodDays != 366 || finished.Document.Coverage.Days != 16 {
		t.Fatalf("unexpected formal edition: %+v", finished)
	}
	_, err = svc.Generate(ctx, shortID, 2024)
	checked(t, err)
	if _, err = svc.Public(ctx, shortID, 2024); !errors.Is(err, ErrMissing) {
		t.Fatalf("ineligible finished year stayed public: %v", err)
	}
	if n := scalarFixture[int](t, pool, "SELECT count(*) FROM site_yearbook_current"); n != 0 {
		t.Fatal("ended snapshots were retained")
	}
	if n := scalarFixture[int](t, pool, "SELECT count(*) FROM site_yearbook_revisions"); n != 1 {
		t.Fatal("snapshots accumulated revisions")
	}
	checked(t, svc.Hide(ctx, id, 2024))
	if _, err = svc.Public(ctx, id, 2024); !errors.Is(err, ErrMissing) {
		t.Fatalf("hidden edition visible: %v", err)
	}
}

func TestYearbookDueTimes(t *testing.T) {
	before := moment("2027-01-07T23:59:59Z")
	jan8 := before.Add(time.Second)
	schedule := dbgen.YearbookScheduleRow{LastPublicationYear: 2025,
		NextCurrentAt: stamp(jan8.AddDate(0, 0, 3)), NextHistoryAt: stamp(jan8.AddDate(0, 0, 5))}
	if job, wake := nextYearbookJob(before, schedule); job != idleYearbook || !wake.Equal(jan8) {
		t.Fatalf("idle wake: %v %s", job, wake)
	}
	if job, _ := nextYearbookJob(jan8, schedule); job != publishLastYear {
		t.Fatalf("Jan 8 was delayed: %v", job)
	}
	schedule.LastPublicationYear = 2026
	if job, wake := nextYearbookJob(jan8, schedule); job != idleYearbook || !wake.Equal(schedule.NextCurrentAt.Time) {
		t.Fatalf("restart should use the stored due time: %v %s", job, wake)
	}
	now := schedule.NextHistoryAt.Time
	if job, _ := nextYearbookJob(now, schedule); job != refreshCurrentYear {
		t.Fatalf("current work did not outrank history: %v", job)
	}
	schedule.NextCurrentAt = stamp(now.Add(refreshPeriod))
	if job, _ := nextYearbookJob(now, schedule); job != fillHistoricalYears {
		t.Fatalf("history did not resume: %v", job)
	}
}
