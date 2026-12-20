//go:build integration

package account

import (
	"context"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
)

type backlog struct {
	first, second string
	failed        bool
	acked         []identity.AccountAcknowledgement
}

func (b *backlog) ListPendingAccounts(_ context.Context, after string) (identity.AccountChangePage, error) {
	if after == "" {
		return identity.AccountChangePage{Items: []identity.AccountChange{
			{ApplicationAccountID: "invalid", State: identity.AccountDeleting, Revision: 2},
			{ApplicationAccountID: b.first, State: identity.AccountDeleting, Revision: 2},
		}, NextCursor: b.first}, nil
	}
	if after != b.first {
		return identity.AccountChangePage{}, errors.New("bad continuation")
	}
	return identity.AccountChangePage{Items: []identity.AccountChange{{ApplicationAccountID: b.second, State: identity.AccountDeleted, Revision: 4}}}, nil
}
func (b *backlog) AcknowledgeAccounts(_ context.Context, items []identity.AccountAcknowledgement) error {
	if !b.failed {
		b.failed = true
		return identity.ErrUncertain
	}
	b.acked = append(b.acked, items...)
	return nil
}

func TestScanAfterUncertainACK(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	id := uuid.NewV7()
	b := &backlog{first: id.String(), second: uuid.NewV7().String()}
	var cursor string
	if s.scan(ctx, b, &cursor) == nil || cursor != "" || len(b.acked) != 1 || b.acked[0].ApplicationAccountID != b.second {
		t.Fatal("failed item or ACK blocked a later page")
	}
	if _, e := s.establish(ctx, sample(id), time.Now().Add(time.Minute), nil); !errors.Is(e, errBlocked) {
		t.Fatal("missing profile was recreated while paused")
	}
	if s.scan(ctx, b, &cursor) == nil || len(b.acked) != 3 || b.acked[1].ApplicationAccountID != b.first || b.acked[1].Revision != 2 {
		t.Fatal("did not retry durable revision")
	}
}

func TestProductClosure(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	q := dbgen.New(s.pool)
	id := uuid.NewV7()
	if _, e := s.establish(ctx, sample(id), time.Now().Add(time.Minute), nil); e != nil {
		t.Fatal(e)
	}
	original, e := q.GetUser(ctx, id)
	if e != nil {
		t.Fatal(e)
	}
	until, e := q.SetClosure(ctx, dbgen.SetClosureParams{ID: id, Requested: true})
	if e != nil || time.Until(until.Time) < 719*time.Hour {
		t.Fatal("grace deadline")
	}
	calls := 0
	closeAccount := func(ctx context.Context, target string) error {
		calls++
		if _, e := q.GetUser(ctx, id); target != id.String() || !errors.Is(e, pgx.ErrNoRows) {
			t.Fatal("cleanup must precede close")
		}
		if calls == 1 {
			return identity.ErrUncertain
		}
		return nil
	}
	if s.closeDue(ctx, id, closeAccount) != nil || calls != 0 {
		t.Fatal("premature close")
	}
	if _, e := s.pool.Exec(ctx, "UPDATE account_lifecycle SET close_at=now() WHERE id=$1", id); e != nil {
		t.Fatal(e)
	}
	if !errors.Is(s.closeDue(ctx, id, closeAccount), identity.ErrUncertain) {
		t.Fatal("lost close response")
	}
	if _, e := s.establish(ctx, sample(id), time.Now().Add(time.Minute), nil); !errors.Is(e, errBlocked) {
		t.Fatal("reopened pending closure")
	}
	if _, e := s.pool.Exec(ctx, "UPDATE account_lifecycle SET retry_at=now() WHERE id=$1", id); e != nil {
		t.Fatal(e)
	}
	if e := s.closeDue(ctx, id, closeAccount); e != nil || calls != 2 {
		t.Fatal("retry failed", e)
	}
	fresh := uuid.NewV7()
	if _, e := s.establish(ctx, sample(fresh), time.Now().Add(time.Minute), nil); e != nil {
		t.Fatal(e)
	}
	if e := s.apply(ctx, identity.AccountChange{ApplicationAccountID: id.String(), Revision: 4, State: identity.AccountDeleted}); e != nil {
		t.Fatal(e)
	}
	current, e := q.GetUser(ctx, fresh)
	if e != nil || current.Uid == original.Uid {
		t.Fatal("disposition crossed generations")
	}
	if n, e := q.ReserveUID(ctx, original.Uid); e != nil || n != 0 {
		t.Fatal("number was released")
	}
	if _, e := s.pool.Exec(ctx, "UPDATE account_lifecycle SET retired_at=now()-interval '11 minutes' WHERE id=$1", id); e != nil {
		t.Fatal(e)
	}
	if e := q.ReleaseFences(ctx); e != nil {
		t.Fatal(e)
	}
	if _, e := s.establish(ctx, sample(id), time.Now().Add(-time.Minute), nil); !errors.Is(e, errBlocked) {
		t.Fatal("expired attempt created a user")
	}
}
