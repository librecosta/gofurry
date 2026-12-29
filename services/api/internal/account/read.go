package account

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

var errNeedsLock = errors.New("account requires a locked transaction")

// Read the page, tags and media descriptions from one snapshot. A snapshot
// cannot observe revocation committed during the read, so revalidate on a
// fresh statement before releasing the result. Never run mutations here.
func (s *Service) readSnapshot(ctx context.Context, mode sessionMode, session dbgen.UserSession, until time.Time, run func(*dbgen.Queries, dbgen.AccountLifecycle) error) error {
	check := func(q *dbgen.Queries) (dbgen.ReadAccessRow, error) {
		r, err := q.ReadAccess(ctx, dbgen.ReadAccessParams{Owner: session.UserID, Digest: session.Digest, Generation: session.Generation})
		if err != nil {
			return r, err
		}
		a := r.AccountLifecycle
		now := time.Now()
		if a.State != "active" || a.CloseAt.Valid && (mode != readProfile || !now.Before(a.CloseAt.Time)) {
			return r, errBlocked
		}
		if !r.Valid || !now.Before(until) {
			return r, errBusy
		}
		if mode != readProfile && r.ReviewDue {
			return r, errNeedsLock
		}
		return r, nil
	}
	var first dbgen.ReadAccessRow
	opts := pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
	err := pgx.BeginTxFunc(ctx, s.pool, opts, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		var err error
		first, err = check(q)
		if err != nil {
			return err
		}
		if mode == readUploads {
			due, err := q.GalleryExpiryDue(ctx, session.UserID)
			if err != nil {
				return err
			}
			if due {
				return errNeedsLock
			}
		}
		return run(q, first.AccountLifecycle)
	})
	if err != nil {
		return err
	}
	last, err := check(dbgen.New(s.pool))
	if err != nil {
		return err
	}
	if last.AccountLifecycle.Revision != first.AccountLifecycle.Revision || last.AccountLifecycle.CloseAt != first.AccountLifecycle.CloseAt {
		return errBusy
	}
	if mode != readProfile && last.GalleryVersion != first.GalleryVersion {
		return errNeedsLock
	}
	return nil
}
