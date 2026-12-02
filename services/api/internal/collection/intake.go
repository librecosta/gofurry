package collection

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

var (
	ErrIntakeInput    = errors.New("invalid intake input")
	ErrIntakeCapacity = errors.New("intake candidate capacity reached")
	ErrIntakeState    = errors.New("intake candidate missing or state changed")
)

type Intake struct {
	pool    *pgxpool.Pool
	queries *dbgen.Queries
	catalog *catalog.Service
}

func NewIntake(pool *pgxpool.Pool) *Intake {
	return &Intake{pool: pool, queries: dbgen.New(pool), catalog: catalog.New(pool)}
}

func (s *Intake) transact(ctx context.Context, f func(context.Context, *dbgen.Queries) error) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { return f(ctx, dbgen.New(tx)) })
}

func affected(count int64, err error) error {
	if err == nil && count != 1 {
		return ErrIntakeState
	}
	return err
}

func (s *Intake) submit(ctx context.Context, q *dbgen.Queries, source catalog.Source, via string) (dbgen.GameIntakeCandidate, error) {
	var row dbgen.GameIntakeCandidate
	if err := q.LockIntakeAdmission(ctx); err != nil {
		return row, err
	}
	row, err := q.IntakeCandidate(ctx, dbgen.IntakeCandidateParams{PlatformCode: source.PlatformCode, ExternalKey: source.ExternalKey})
	if err == nil && via == "operator" && row.DiscoveredVia == "discovery" {
		promoted, err := q.PromoteIntakeOperator(ctx, row.ID)
		if !errors.Is(err, pgx.ErrNoRows) {
			return promoted, err
		}
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return row, err
	}
	row, err = q.InsertIntakeCandidate(ctx, dbgen.InsertIntakeCandidateParams{
		ID: uuid.NewV7(), PlatformCode: source.PlatformCode, ExternalKey: source.ExternalKey, DiscoveredVia: via,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return row, ErrIntakeCapacity
	}
	return row, err
}

// SubmitSteam is shared by the local command and future bounded discovery.
func (s *Intake) SubmitSteam(ctx context.Context, key, via string) (CandidateStatus, error) {
	source, err := intakeSource("steam", key)
	if err != nil || via != "operator" && via != "discovery" {
		return CandidateStatus{}, ErrIntakeInput
	}
	var row dbgen.GameIntakeCandidate
	err = s.transact(ctx, func(ctx context.Context, q *dbgen.Queries) error {
		var err error
		row, err = s.submit(ctx, q, source, via)
		return err
	})
	return candidateStatus(row), err
}

// SubmitSteamBatch admits up to 100 independent AppIDs atomically.
func (s *Intake) SubmitSteamBatch(ctx context.Context, keys []string) ([]CandidateStatus, error) {
	return s.submitSteamBatch(ctx, keys, nil)
}

func (s *Intake) ManageIntakeBatch(ctx context.Context, keys []string, audit dbgen.RecordManagementOperationParams) ([]CandidateStatus, error) {
	audit.Target = "steam"
	return s.submitSteamBatch(ctx, keys, &audit)
}

func (s *Intake) submitSteamBatch(ctx context.Context, keys []string, audit *dbgen.RecordManagementOperationParams) ([]CandidateStatus, error) {
	if len(keys) < 1 || len(keys) > 100 {
		return nil, ErrIntakeInput
	}
	sources := make([]catalog.Source, 0, len(keys))
	for _, key := range keys {
		source, err := intakeSource("steam", key)
		if err != nil {
			return nil, ErrIntakeInput
		}
		sources = append(sources, source)
	}
	slices.SortFunc(sources, func(a, b catalog.Source) int { return strings.Compare(a.ExternalKey, b.ExternalKey) })
	sources = slices.CompactFunc(sources, func(a, b catalog.Source) bool { return a.ExternalKey == b.ExternalKey })
	statuses := make([]CandidateStatus, 0, len(sources))
	err := s.transact(ctx, func(ctx context.Context, q *dbgen.Queries) error {
		for _, source := range sources {
			row, err := s.submit(ctx, q, source, "operator")
			if err != nil {
				return err
			}
			statuses = append(statuses, candidateStatus(row))
		}
		if audit != nil {
			return q.RecordManagementOperation(ctx, *audit)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return statuses, nil
}

func (s *Intake) claim(ctx context.Context, discoveryOnly bool) (dbgen.GameIntakeCandidate, error) {
	var row dbgen.GameIntakeCandidate
	err := s.transact(ctx, func(ctx context.Context, q *dbgen.Queries) error {
		locked, err := q.TryIntakeDispatch(ctx)
		if err != nil || !locked {
			return err
		}
		lease := uuid.NewV7()
		row, err = q.ClaimIntake(ctx, dbgen.ClaimIntakeParams{LeaseID: &lease, DiscoveryOnly: discoveryOnly})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	})
	return row, err
}

// Tick processes one candidate using only regional business data.
func (s *Intake) Tick(ctx context.Context) (CandidateStatus, error) {
	return s.tick(ctx, false)
}

func (s *Intake) tick(ctx context.Context, discoveryOnly bool) (CandidateStatus, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	row, err := s.claim(ctx, discoveryOnly)
	if err != nil {
		return CandidateStatus{}, err
	}
	if row.LeaseID == nil {
		_, err = s.queries.PruneIntakeAbandoned(ctx)
		return CandidateStatus{}, err
	}
	if err = s.process(ctx, row); err != nil {
		return candidateStatus(row), err
	}
	return s.Inspect(ctx, row.PlatformCode, row.ExternalKey)
}

func (s *Intake) process(ctx context.Context, c dbgen.GameIntakeCandidate) error {
	if c.PlatformCode != "steam" || c.DiscoveredVia != "discovery" {
		return s.resolve(ctx, c, intakeObservation{}, "")
	}
	if _, err := s.queries.ExistingIntakeSource(ctx, dbgen.ExistingIntakeSourceParams{PlatformCode: c.PlatformCode, ExternalKey: c.ExternalKey}); err == nil {
		return s.resolve(ctx, c, intakeObservation{}, "")
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	o, scope, err := s.localIntakeDetails(ctx, c.ExternalKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return s.resolve(ctx, c, intakeObservation{}, "")
	}
	if err != nil {
		return err
	}
	return s.resolve(ctx, c, o, scope)
}

func releaseIntake(ctx context.Context, q *dbgen.Queries, c dbgen.GameIntakeCandidate, state, reason string, delay, failures int32) error {
	return affected(q.ReleaseIntake(ctx, dbgen.ReleaseIntakeParams{
		ID: c.ID, LeaseID: c.LeaseID, State: state, Reason: reason, DelaySeconds: delay, Failures: failures,
	}))
}

func (s *Intake) Run(ctx context.Context, report func()) {
	timer := time.NewTimer(0)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
		if _, err := s.tick(ctx, true); err != nil && ctx.Err() == nil {
			report()
		}
		timer.Reset(5 * time.Second)
	}
}

func (s *Intake) Retry(ctx context.Context, platform, key string) error {
	source, err := intakeSource(platform, key)
	if err != nil {
		return err
	}
	return s.transact(ctx, func(ctx context.Context, q *dbgen.Queries) error {
		return retryIntake(ctx, q, source)
	})
}

func retryIntake(ctx context.Context, q *dbgen.Queries, source catalog.Source) error {
	row, err := lockIntakeCandidate(ctx, q, source)
	if err != nil {
		return err
	}
	if row.State != "deferred" || row.NextAt.Valid {
		return ErrIntakeState
	}
	return q.WakeIntake(ctx, row.ID)
}

func (s *Intake) Dismiss(ctx context.Context, platform, key string) error {
	source, err := intakeSource(platform, key)
	if err != nil {
		return ErrIntakeInput
	}
	return s.transact(ctx, func(ctx context.Context, q *dbgen.Queries) error {
		row, err := lockIntakeCandidate(ctx, q, source)
		if err != nil {
			return err
		}
		return affected(q.DismissIntake(ctx, row.ID))
	})
}
