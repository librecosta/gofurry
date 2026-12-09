package catalog

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

type Service struct {
	pool             *pgxpool.Pool
	gameInteractions bool
	publicID         func() string
	assets           *storage.Store
	transaction      *dbgen.Queries
	management       *dbgen.RecordManagementOperationParams
}

func New(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool, publicID: newPublicID}
}

// InTransaction binds a domain service to an explicitly owned pgx transaction.
func (s *Service) InTransaction(q *dbgen.Queries) *Service {
	bound := *s
	bound.transaction = q
	return &bound
}

func (s *Service) WithAssets(assets *storage.Store) *Service {
	s.assets = assets
	return s
}

func write[T any](ctx context.Context, s *Service, operation func(context.Context, *dbgen.Queries) (T, error)) (result T, err error) {
	return withTransaction(ctx, s, pgx.TxOptions{}, operation)
}

func readManagementSnapshot[T any](ctx context.Context, s *Service, operation func(context.Context, *dbgen.Queries) (T, error)) (T, error) {
	return withTransaction(ctx, s, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, operation)
}

func withTransaction[T any](ctx context.Context, s *Service, opts pgx.TxOptions, operation func(context.Context, *dbgen.Queries) (T, error)) (result T, err error) {
	if s.transaction != nil {
		result, err = operation(ctx, s.transaction)
		return result, classify(err)
	}
	if s.pool == nil {
		return result, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	tx, err := s.pool.BeginTx(ctx, opts)
	if err != nil {
		return result, ErrUnavailable
	}
	defer tx.Rollback(context.Background())
	result, err = operation(ctx, dbgen.New(tx))
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		var empty T
		return empty, classify(err)
	}
	return result, nil
}

func classify(err error) error {
	switch {
	case errors.Is(err, ErrGameDescriptionImage):
		return err
	case err == nil, errors.Is(err, ErrInvalid), errors.Is(err, ErrGamePublicationIdentity), errors.Is(err, ErrGamePublicationText), errors.Is(err, ErrGamePublicationReview), errors.Is(err, ErrGamePreviewChanged), errors.Is(err, ErrConflict), errors.Is(err, ErrNotFound):
		return err
	case errors.Is(err, pgx.ErrNoRows):
		return ErrNotFound
	default:
		return ErrUnavailable
	}
}

func create[T any](s *Service, insert func(string) (T, error)) (row T, err error) {
	for range 8 {
		row, err = insert(s.publicID())
		if !errors.Is(err, pgx.ErrNoRows) {
			return row, err
		}
	}
	return row, ErrUnavailable
}

func editable(expected, current int64, status string) error {
	if expected <= 0 {
		return ErrInvalid
	}
	if expected != current || status == Archived {
		return ErrConflict
	}
	return nil
}

func canChange(current, desired string) error {
	switch desired {
	case Published:
		if current == Draft {
			return nil
		}
	case Archived:
		return nil // The revision check already excludes archived rows.
	default:
		return ErrInvalid
	}
	return ErrConflict
}
