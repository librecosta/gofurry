//go:build integration

package account

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
)

type counter struct{ calls atomic.Int32 }

func (c *counter) Refresh(_ context.Context, t identity.Tokens, _ identity.Secret) (identity.Tokens, error) {
	c.calls.Add(1)
	t.RefreshToken = identity.NewRefreshKey()
	t.RefreshExpiresAt = time.Now().Add(720 * time.Hour)
	return t, nil
}
func (*counter) RecoverRefresh(context.Context, identity.Tokens, identity.Secret, time.Time) (identity.Tokens, error) {
	return identity.Tokens{}, errors.New("unexpected recovery")
}

func TestConcurrentRotationAndExpiry(t *testing.T) {
	s, peer := fixture(t), fixture(t)
	ctx := t.Context()
	q := dbgen.New(s.pool)
	id := uuid.NewV7()
	tokens := sample(id)
	tokens.AuthenticatedAt = time.Now().Add(-400 * 24 * time.Hour)
	tokens.RefreshExpiresAt = time.Now().Add(time.Hour)
	handle, e := s.establish(ctx, tokens, time.Now().Add(time.Minute), nil)
	if e != nil {
		t.Fatal(e)
	}
	row, e := q.GetSession(ctx, digest(handle))
	if e != nil {
		t.Fatal(e)
	}
	v, e := s.decrypt(row)
	if e != nil {
		t.Fatal(e)
	}
	client := &counter{}
	done := make(chan error, 2)
	for _, instance := range []*Service{s, peer} {
		go func() {
			local := row
			_, e := instance.rotate(ctx, client, &local, v)
			done <- e
		}()
	}
	a, b := <-done, <-done
	if client.calls.Load() != 1 || !(a == nil && errors.Is(b, errBusy) || b == nil && errors.Is(a, errBusy)) {
		t.Fatal("competing rotations", a, b)
	}
	after, e := q.GetSession(ctx, row.Digest)
	if e != nil {
		t.Fatal(e)
	}
	next, e := s.decrypt(after)
	if e != nil || next.Key != "" || !next.Tokens.AuthenticatedAt.Equal(tokens.AuthenticatedAt) || next.Tokens.AbsoluteExpiresAt != nil || time.Until(next.Tokens.RefreshExpiresAt) < 719*time.Hour {
		t.Fatal("bad persisted rotation")
	}
	next.Tokens.RefreshExpiresAt = time.Now()
	if _, e := s.rotate(ctx, client, &after, next); !errors.Is(e, identity.ErrInactive) || client.calls.Load() != 1 {
		t.Fatal("idle boundary")
	}
	if _, e := s.pool.Exec(ctx, "UPDATE user_sessions SET expires_at=now()-interval '1 minute' WHERE digest=$1", row.Digest); e != nil {
		t.Fatal(e)
	}
	if e := q.ExpireSessions(ctx); e != nil {
		t.Fatal(e)
	}
	if _, e := q.GetSession(ctx, row.Digest); !errors.Is(e, pgx.ErrNoRows) {
		t.Fatal("expired vault retained")
	}
}

func TestLoginRaceWithDeletion(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	id := uuid.NewV7()
	login := make(chan error, 1)
	go func() { _, e := s.establish(ctx, sample(id), time.Now().Add(time.Minute), nil); login <- e }()
	if e := s.apply(ctx, identity.AccountChange{ApplicationAccountID: id.String(), State: identity.AccountDeleted, Revision: 2}); e != nil {
		t.Fatal(e)
	}
	if e := <-login; e != nil && !errors.Is(e, errBlocked) {
		t.Fatal(e)
	}
	if _, e := dbgen.New(s.pool).GetUser(ctx, id); !errors.Is(e, pgx.ErrNoRows) {
		t.Fatal("login resurrected deleted profile")
	}
}
