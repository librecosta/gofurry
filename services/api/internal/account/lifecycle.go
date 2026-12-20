package account

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
	"github.com/rs/zerolog"
)

func (s *Service) apply(ctx context.Context, item identity.AccountChange) error {
	id, err := uuid.Parse(item.ApplicationAccountID)
	if err != nil {
		return err
	}
	return s.locked(ctx, id, true, func(q *dbgen.Queries, a dbgen.AccountLifecycle) error {
		if a.Revision >= item.Revision {
			return nil
		}
		if a.State == "deleted" && item.State != identity.AccountDeleted {
			return errBlocked
		}
		switch item.State {
		case identity.AccountDeleting:
			if err := q.SuspendSessions(ctx, id); err != nil {
				return err
			}
		case identity.AccountDeleted:
			// Profiles are the only private product data today. The FK also deletes
			// all Vaults. The number remains allocated without any owner reference.
			if err := q.RemoveUser(ctx, id); err != nil {
				return err
			}
		case identity.AccountActive:
		// Do not reset close_at or recreate a profile or session.
		default:
			return errInvalid
		}
		return q.ApplyLifecycle(ctx, dbgen.ApplyLifecycleParams{ID: id, State: string(item.State), Revision: item.Revision})
	})
}

type synchronization interface {
	ListPendingAccounts(context.Context, string) (identity.AccountChangePage, error)
	AcknowledgeAccounts(context.Context, []identity.AccountAcknowledgement) error
}

// The cursor is only a fairness hint. A failed ACK leaves work visible on
// the next scan. Each committed item is independently replayable.
func (s *Service) scan(ctx context.Context, client synchronization, cursor *string) error {
	var failed bool
	for range 10 {
		page, err := client.ListPendingAccounts(ctx, *cursor)
		if err != nil {
			return err
		}
		ack := make([]identity.AccountAcknowledgement, 0, len(page.Items))
		for _, item := range page.Items {
			if err := ctx.Err(); err != nil {
				return err
			}
			itemCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
			err := s.apply(itemCtx, item)
			cancel()
			if err != nil {
				failed = true
				continue
			}
			ack = append(ack, identity.AccountAcknowledgement{ApplicationAccountID: item.ApplicationAccountID, Revision: item.Revision})
		}
		*cursor = page.NextCursor
		if len(ack) > 0 && client.AcknowledgeAccounts(ctx, ack) != nil {
			failed = true
		}
		if *cursor == "" {
			break
		}
	}
	if failed {
		return errors.New("account synchronization incomplete")
	}
	return nil
}

// Commit irreversible local disposition first. Due rows stay fenced through
// uncertainty, until Identity publishes the corresponding deleted target.
func (s *Service) closeDue(ctx context.Context, id uuid.UUID, closeAccount func(context.Context, string) error) error {
	claimed := false
	err := s.locked(ctx, id, false, func(q *dbgen.Queries, _ dbgen.AccountLifecycle) error {
		n, err := q.ClaimClosure(ctx, id)
		if err != nil || n == 0 {
			return err
		}
		claimed = true
		return q.RemoveUser(ctx, id)
	})
	if err != nil || !claimed {
		return err
	}
	return closeAccount(ctx, id.String())
}

func (s *Service) maintain(ctx context.Context) error {
	q := dbgen.New(s.pool)
	var result error
	ids, err := q.ClosuresDue(ctx)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if e := s.closeDue(ctx, id, s.client.CloseAccount); e != nil {
			result = e
		}
	}
	sessions, err := q.PendingRevocations(ctx)
	if err != nil {
		return err
	}
	for _, row := range sessions {
		if e := s.revoke(ctx, row); e != nil {
			result = e
		}
	}
	return result
}

func (s *Service) Run(ctx context.Context, log zerolog.Logger) {
	timer := time.NewTicker(time.Minute)
	defer timer.Stop()
	var cursor string
	q := dbgen.New(s.pool)
	for ctx.Err() == nil {
		pass, cancel := context.WithTimeout(ctx, 30*time.Second)
		if s.scan(pass, s.client, &cursor) != nil && ctx.Err() == nil {
			log.Warn().Msg("account sync deferred")
		}
		cancel()
		work, stop := context.WithTimeout(ctx, 20*time.Second)
		if err := errors.Join(q.ExpireSessions(work), q.ReleaseFences(work), s.maintain(work)); err != nil && ctx.Err() == nil {
			log.Warn().Msg("account maintenance deferred")
		}
		stop()
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
	}
}
