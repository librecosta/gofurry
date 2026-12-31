package account

import (
	"context"
	"errors"
	"sync"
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
	var retire bool
	err = s.locked(ctx, id, true, func(q *dbgen.Queries, a dbgen.AccountLifecycle) error {
		retire = item.State == identity.AccountDeleted && (a.Revision < item.Revision || a.State == "deleted")
		if a.Revision >= item.Revision {
			return nil
		}
		if a.State == "deleted" && item.State != identity.AccountDeleted {
			return errBlocked
		}
		switch item.State {
		case identity.AccountDeleting, identity.AccountDeleted:
			if err := q.InvalidateAvatarUploads(ctx, id); err != nil {
				return err
			}
			if err := q.SuspendSessions(ctx, id); err != nil {
				return err
			}
		case identity.AccountActive:
		// Do not reset close_at or recreate a profile or session.
		default:
			return errInvalid
		}
		return q.ApplyLifecycle(ctx, dbgen.ApplyLifecycleParams{ID: id, State: string(item.State), Revision: item.Revision})
	})
	if err != nil || !retire {
		return err
	}
	// Commit the final fence independently. The surviving profile and work
	// queues are the checkpoint even when a subsequent batch times out.
	var pending bool
	err = s.locked(ctx, id, false, func(q *dbgen.Queries, a dbgen.AccountLifecycle) error {
		if a.State != "deleted" {
			return errBlocked
		}
		if err := disposeProfile(ctx, q, id); err != nil {
			return err
		}
		var e error
		pending, e = q.MediaWorkExists(ctx, id)
		return e
	})
	if err != nil {
		return err
	}
	if pending {
		return errDisposing
	}
	return nil
}

var errDisposing = errors.New("media disposition pending")

func disposeProfile(ctx context.Context, q *dbgen.Queries, id uuid.UUID) error {
	done, err := q.RetireGallery(ctx, id)
	if err != nil || !done {
		return err
	}
	if err := retireAvatar(ctx, q, id); err != nil {
		return err
	}
	return q.RemoveUser(ctx, id)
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
				if !errors.Is(err, errDisposing) {
					failed = true
				}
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
		if err := disposeProfile(ctx, q, id); err != nil {
			return err
		}
		pending, err := q.MediaWorkExists(ctx, id)
		claimed = !pending
		return err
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

func (s *Service) expireGallery(ctx context.Context) error {
	ids, err := dbgen.New(s.pool).GalleryExpiryOwners(ctx)
	if err != nil {
		return err
	}
	var result error
	for _, id := range ids {
		if e := s.locked(ctx, id, false, func(q *dbgen.Queries, _ dbgen.AccountLifecycle) error {
			return q.ExpireGalleryUploads(ctx, id)
		}); e != nil {
			result = e
		}
	}
	return result
}

func (s *Service) reconcileStorage(ctx context.Context) error {
	ids, err := dbgen.New(s.pool).StorageDrift(ctx)
	if err != nil {
		return err
	}
	for _, id := range ids {
		if err := s.locked(ctx, id, false, func(q *dbgen.Queries, _ dbgen.AccountLifecycle) error {
			return q.ReconcileStorage(ctx, id)
		}); err != nil {
			return err
		}
	}
	return nil
}

// The only automatic purge is user trash. Over-quota reviews never
// authorize deletion, even after the last reminder becomes due.
func (s *Service) maintainRetention(ctx context.Context) error {
	ids, err := dbgen.New(s.pool).RetentionOwners(ctx)
	if err != nil {
		return err
	}
	var result error
	for _, id := range ids {
		if err := s.locked(ctx, id, false, func(q *dbgen.Queries, a dbgen.AccountLifecycle) error {
			if a.CloseAt.Valid || a.State != "active" {
				return nil
			}
			if s.galleryEnvironment != "" {
				changed, err := q.ExpireTrash(ctx, dbgen.ExpireTrashParams{Owner: id, Environment: s.galleryEnvironment})
				if err != nil {
					return err
				}
				if changed {
					return q.GalleryChanged(ctx, id)
				}
			}
			return q.ReviewRetention(ctx, dbgen.ReviewRetentionParams{Owner: id, ForceReview: true})
		}); err != nil {
			result = errors.Join(result, err)
		}
	}
	return result
}

func (s *Service) Run(ctx context.Context, log zerolog.Logger) {
	var workers sync.WaitGroup
	workers.Go(func() { s.runGallery(ctx, log) })
	defer workers.Wait()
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
		if err := errors.Join(q.ExpireSessions(work), q.ReleaseFences(work), s.maintain(work), s.expireGallery(work), s.reconcileStorage(work), s.maintainRetention(work), q.MaintainPublications(work)); err != nil && ctx.Err() == nil {
			log.Warn().Msg("account maintenance deferred")
		}
		stop()
		mail, finish := context.WithTimeout(ctx, 25*time.Second)
		if err := s.deliverStorageMail(mail); err != nil && ctx.Err() == nil {
			log.Warn().Msg("storage mail maintenance deferred")
		}
		finish()
		if s.avatars != nil && ctx.Err() == nil {
			publish, end := context.WithTimeout(ctx, 12*time.Second)
			if s.retryPublications(publish) != nil && ctx.Err() == nil {
				log.Warn().Msg("profile publication deferred")
			}
			end()
			sweep, done := context.WithTimeout(ctx, 10*time.Second)
			if err := s.cleanAvatars(sweep, log); err != nil && ctx.Err() == nil {
				log.Warn().Msg("avatar cleanup deferred")
			}
			done()
		}
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
	}
}
