package yearbook

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const reconcileBatch = 96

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
	first, last := int32(2000), eligibleThrough(now)
	if year != 0 {
		if !validYear(year) {
			return page, ErrInvalid
		}
		if year > last {
			return page, ErrEarly
		}
		first, last = year, year
	}
	ctx, cancel := context.WithTimeout(ctx, 80*time.Second)
	defer cancel()
	rows, err := dbgen.New(s.pool).YearbookCandidates(ctx, dbgen.YearbookCandidatesParams{
		FirstYear: first, LastYear: last, Automatic: automatic, BatchSize: reconcileBatch, RecheckBefore: stamp(now.AddDate(0, 0, -7)),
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
		result, err := s.generate(ctx, row.PublicID, row.Year, apply, automatic)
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

func nextDay(now time.Time) time.Time {
	now = now.UTC()
	return time.Date(now.Year(), now.Month(), now.Day()+1, 0, 0, 0, 0, time.UTC)
}

func (s *Service) Run(ctx context.Context, report func(MaintenanceFailure)) {
	s.run(ctx, time.Minute, report)
}

func (s *Service) run(ctx context.Context, batchInterval time.Duration, report func(MaintenanceFailure)) {
	var after dbgen.YearbookCandidatesRow
	for ctx.Err() == nil {
		page, err := s.reconcilePage(ctx, 0, true, true, after, report)
		if ctx.Err() != nil {
			return
		}
		delay := batchInterval
		switch {
		case err != nil:
			report(MaintenanceFailure{Stage: "candidates", Reason: err.Error()})
		case page.more:
			// Keep moving through this pass even when an individual candidate fails.
			// Failed candidates are eligible again at the next daily pass.
			after = page.after
		default:
			after = dbgen.YearbookCandidatesRow{}
			now := s.now()
			delay = nextDay(now).Sub(now)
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
