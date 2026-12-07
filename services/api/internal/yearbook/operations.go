package yearbook

import (
	"context"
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

func (s *Service) Reconcile(ctx context.Context, year int32, apply bool) ([]Reconciled, error) {
	return s.reconcile(ctx, year, apply, false)
}

func (s *Service) reconcile(ctx context.Context, year int32, apply, automatic bool) ([]Reconciled, error) {
	if s.pool == nil {
		return nil, ErrUnavailable
	}
	now := s.now().UTC()
	first, last := int32(2000), eligibleThrough(now)
	if year != 0 {
		if !validYear(year) {
			return nil, ErrInvalid
		}
		if year > last {
			return nil, ErrEarly
		}
		first, last = year, year
	}
	ctx, cancel := context.WithTimeout(ctx, 80*time.Second)
	defer cancel()
	rows, err := dbgen.New(s.pool).YearbookCandidates(ctx, dbgen.YearbookCandidatesParams{
		FirstYear: first, LastYear: last, Automatic: automatic, BatchSize: reconcileBatch, RecheckBefore: stamp(now.AddDate(0, 0, -7)),
	})
	if err != nil {
		return nil, known(err)
	}
	results := make([]Reconciled, 0, len(rows))
	var failure error
	for _, row := range rows {
		result, err := s.generate(ctx, row.PublicID, row.Year, apply, automatic)
		if err != nil {
			if failure == nil {
				failure = err
			}
			if ctx.Err() != nil {
				break
			}
			continue
		}
		if result.Year != 0 {
			results = append(results, Reconciled{row.PublicID, row.Year, result.Eligible, result.Reasons, result.Revision, result.Digest, result.Published})
		}
	}
	return results, failure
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

func (s *Service) Run(ctx context.Context, report func(error)) {
	for ctx.Err() == nil {
		_, closeErr := s.reconcile(ctx, 0, true, true)
		if ctx.Err() != nil {
			return
		}
		if closeErr != nil {
			report(closeErr)
		}
		now := s.now()
		timer := time.NewTimer(nextDay(now).Sub(now))
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}
