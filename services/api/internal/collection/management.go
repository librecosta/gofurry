package collection

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func (s *Intake) ManageIntake(ctx context.Context, key string, retry bool, audit dbgen.RecordManagementOperationParams) error {
	source, err := intakeSource("steam", key)
	if err != nil || source.ExternalKey != key {
		return ErrIntakeInput
	}
	return s.transact(ctx, func(ctx context.Context, q *dbgen.Queries) error {
		if retry {
			err = retryIntake(ctx, q, source)
		} else {
			_, err = s.submit(ctx, q, source, "operator")
		}
		if err != nil {
			return err
		}
		audit.Target = key
		return q.RecordManagementOperation(ctx, audit)
	})
}

func (d *Discovery) ManagePause(ctx context.Context, paused bool, expected *bool, audit dbgen.RecordManagementOperationParams) error {
	return d.locked(ctx, func(conn *pgxpool.Conn, _ *dbgen.Queries, s dbgen.SteamDiscoveryState) error {
		if expected == nil || s.Paused != *expected {
			return ErrIntakeState
		}
		return write(ctx, conn.Conn(), func(q *dbgen.Queries) error {
			if err := q.ConfigureSteamDiscovery(ctx, dbgen.ConfigureSteamDiscoveryParams{Namespace: s.Namespace, Paused: paused}); err != nil {
				return err
			}
			audit.Target = "steam_discovery"
			return q.RecordManagementOperation(ctx, audit)
		})
	})
}

func (d *Discovery) Budgets() map[string]int32 {
	if d == nil {
		return nil
	}
	return map[string]int32{"daily_candidates": d.config.CandidatesPerDay, "daily_explore": d.config.ExplorePerDay}
}

func ManagementBusy(err error) bool { return errors.Is(err, errBusy) }
