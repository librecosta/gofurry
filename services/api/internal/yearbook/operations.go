package yearbook

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const reconcileBatch = 100
const refreshPeriod = 7 * 24 * time.Hour

type Reconciled struct {
	PublicID  string   `json:"public_id"`
	Year      int32    `json:"year"`
	Eligible  bool     `json:"eligible"`
	Reasons   []string `json:"reasons,omitempty"`
	Revision  int32    `json:"revision,omitempty"`
	Digest    string   `json:"digest,omitempty"`
	Published bool     `json:"published"`
}

type MaintenanceFailure struct {
	PublicID string
	Year     int32
	Stage    string
	Reason   string
}

type candidatePage struct {
	results []Reconciled
	after   dbgen.YearbookCandidatesRow
	more    bool
	failure error
}

func (s *Service) Reconcile(ctx context.Context, year int32, apply bool) ([]Reconciled, error) {
	page, err := s.reconcilePage(ctx, year, apply, false, dbgen.YearbookCandidatesRow{}, nil)
	if err != nil {
		return nil, err
	}
	return page.results, page.failure
}

func (s *Service) reconcilePage(ctx context.Context, year int32, apply, automatic bool, after dbgen.YearbookCandidatesRow,
	report func(MaintenanceFailure)) (candidatePage, error) {
	var page candidatePage
	if s.pool == nil {
		return page, ErrUnavailable
	}
	now := s.now().UTC()
	first, last := int32(2000), catalog.SiteYearbookEligibleThrough(now)
	if year != 0 {
		if !validYear(year) {
			return page, ErrInvalid
		}
		if year > last {
			return page, ErrEarly
		}
		first, last = year, year
	}
	return s.readCandidates(ctx, first, last, now.Add(-refreshPeriod), apply, automatic, false, after, report)
}

func (s *Service) readCandidates(ctx context.Context, first, last int32, recheckBefore time.Time, apply, automatic, current bool,
	after dbgen.YearbookCandidatesRow, report func(MaintenanceFailure)) (candidatePage, error) {
	var page candidatePage
	ctx, cancel := context.WithTimeout(ctx, 80*time.Second)
	defer cancel()
	rows, err := dbgen.New(s.pool).YearbookCandidates(ctx, dbgen.YearbookCandidatesParams{
		FirstYear: first, LastYear: last, Automatic: automatic, BatchSize: reconcileBatch, RecheckBefore: stamp(recheckBefore),
		AfterID: after.PublicID, AfterYear: after.Year, AfterCheckedAt: after.CheckedAt,
	})
	if err != nil {
		return page, known(err)
	}
	page.results = make([]Reconciled, 0, len(rows))
	page.more = len(rows) == reconcileBatch
	for i, row := range rows {
		if ctx.Err() != nil {
			page.more = i < len(rows)
			break
		}
		page.after = row
		var result Assessment
		var err error
		if current {
			err = s.refreshCurrent(ctx, row.PublicID, row.Year)
		} else {
			result, err = s.generate(ctx, row.PublicID, row.Year, apply, automatic)
		}
		if err != nil {
			if page.failure == nil {
				page.failure = err
			}
			if report != nil {
				stage := "read"
				if failure, ok := errors.AsType[*generationError](err); ok {
					stage = failure.stage
				}
				report(MaintenanceFailure{row.PublicID, row.Year, stage, err.Error()})
			}
			continue
		}
		if result.Year != 0 {
			page.results = append(page.results, Reconciled{row.PublicID, row.Year, result.Eligible, result.Reasons, result.Revision, result.Digest, result.Published})
		}
	}
	if page.after.PublicID == "" {
		page.after = after
	}
	return page, nil
}

func (s *Service) Audit(ctx context.Context) ([]dbgen.AuditYearbookReferencesRow, error) {
	if s.pool == nil {
		return nil, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	var result []dbgen.AuditYearbookReferencesRow
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var err error
		result, err = dbgen.New(tx).AuditYearbookReferences(ctx)
		return err
	})
	return result, known(err)
}

func (s *Service) refreshCurrent(ctx context.Context, publicID string, year int32) error {
	now := s.now().UTC()
	if !validYear(year) || year != int32(now.Year()) {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	stage := "read"
	err := pgx.BeginTxFunc(ctx, s.pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead}, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		site, err := q.LockYearbookSite(ctx, publicID)
		if err != nil || site.Status != "published" {
			return err
		}
		head, err := q.YearbookHead(ctx, dbgen.YearbookHeadParams{SiteID: site.ID, Year: year})
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if head.Status == "hidden" || head.PublishedRevision.Valid || (head.CheckedAt.Valid && head.CheckedAt.Time.After(now)) {
			return nil
		}
		doc, _, err := readDocument(ctx, q, site, year, now, true)
		if err != nil {
			return err
		}
		stage = "persist"
		if err := q.RecordYearbookCheck(ctx, dbgen.RecordYearbookCheckParams{
			SiteID: site.ID, Year: year, PublicID: publicID, StoredSlug: site.Slug, CheckedAt: stamp(now),
		}); err != nil {
			return err
		}
		if doc.Coverage.Days == 0 || len(doc.Names) == 0 {
			return q.DeleteCurrentYearbook(ctx, dbgen.DeleteCurrentYearbookParams{SiteID: site.ID, Year: year})
		}
		raw, digest, err := documentBytes(doc)
		if err != nil {
			return err
		}
		return q.UpsertCurrentYearbook(ctx, dbgen.UpsertCurrentYearbookParams{
			SiteID: site.ID, Year: year, Digest: digest, Document: raw, GeneratedAt: stamp(now), RecordedThrough: date(now.Truncate(24 * time.Hour)),
		})
	})
	if err != nil {
		return &generationError{stage: stage, cause: known(err)}
	}
	return nil
}

type yearbookJob int

const (
	publishLastYear yearbookJob = iota
	refreshCurrentYear
	fillHistoricalYears
	idleYearbook
)

func nextYearbookJob(now time.Time, schedule dbgen.YearbookScheduleRow) (yearbookJob, time.Time) {
	if catalog.SiteYearbookEligibleThrough(now) > schedule.LastPublicationYear {
		return publishLastYear, now
	}
	if !now.Before(schedule.NextCurrentAt.Time) {
		return refreshCurrentYear, now
	}
	if !now.Before(schedule.NextHistoryAt.Time) {
		return fillHistoricalYears, now
	}
	annual := time.Date(now.Year(), 1, 8, 0, 0, 0, 0, time.UTC)
	if !annual.After(now) {
		annual = annual.AddDate(1, 0, 0)
	}
	wake := annual
	for _, next := range []time.Time{schedule.NextCurrentAt.Time, schedule.NextHistoryAt.Time} {
		if next.Before(wake) {
			wake = next
		}
	}
	return idleYearbook, wake
}

func (s *Service) Run(ctx context.Context, report func(MaintenanceFailure)) {
	s.run(ctx, time.Minute, report)
}

func (s *Service) run(ctx context.Context, batchInterval time.Duration, report func(MaintenanceFailure)) {
	if s.pool == nil {
		return
	}
	q := dbgen.New(s.pool)
	var passes [idleYearbook]struct {
		year    int32
		started time.Time
		after   dbgen.YearbookCandidatesRow
	}
	for ctx.Err() == nil {
		now := s.now().UTC()
		schedule, err := q.YearbookSchedule(ctx)
		delay := batchInterval
		if err == nil {
			job, wake := nextYearbookJob(now, schedule)
			if job == idleYearbook {
				delay = wake.Sub(now)
			} else {
				last := catalog.SiteYearbookEligibleThrough(now)
				first := int32(2000)
				recheck := now.Add(-refreshPeriod)
				switch job {
				case publishLastYear:
					first = last
					recheck = time.Date(int(last)+1, 1, 8, 0, 0, 0, 0, time.UTC).Add(-time.Microsecond)
				case refreshCurrentYear:
					last = int32(now.Year())
					first = last
				case fillHistoricalYears:
					publication := time.Date(int(last)+1, 1, 8, 0, 0, 0, 0, time.UTC)
					if now.Before(publication.Add(refreshPeriod)) {
						last--
					}
				}
				pass := &passes[job]
				if pass.year != last || pass.started.IsZero() {
					pass.year, pass.started, pass.after = last, now, dbgen.YearbookCandidatesRow{}
				}
				page, readErr := s.readCandidates(ctx, first, last, recheck, true, true, job == refreshCurrentYear, pass.after, report)
				err = readErr
				if err == nil && page.more {
					pass.after = page.after
				} else if err == nil && ctx.Err() == nil {
					advance := dbgen.AdvanceYearbookScheduleParams{}
					next := stamp(maxTime(pass.started.Add(refreshPeriod), s.now().UTC().Add(batchInterval)))
					switch job {
					case publishLastYear:
						advance.PublicationYear = last
					case refreshCurrentYear:
						advance.CurrentAt = next
					case fillHistoricalYears:
						advance.HistoryAt = next
					}
					err = q.AdvanceYearbookSchedule(ctx, advance)
					if err == nil {
						pass.started = time.Time{}
						continue
					}
				}
			}
		}
		if err != nil && report != nil && ctx.Err() == nil {
			report(MaintenanceFailure{Stage: "schedule", Reason: known(err).Error()})
		}
		timer := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

func maxTime(a, b time.Time) time.Time {
	if a.Before(b) {
		return b
	}
	return a
}
