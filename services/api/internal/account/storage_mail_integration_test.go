//go:build integration

package account

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
)

func storageMailFixture(t *testing.T) storageTest {
	t.Helper()
	a := newStorageTest(t)
	a.week(t, 0, 0)
	a.setUsed(t, 2e9+1)
	reviewMail(t, a)
	return a
}

func reviewMail(t *testing.T, a storageTest) {
	t.Helper()
	if err := dbgen.New(a.pool).ReviewRetention(t.Context(), dbgen.ReviewRetentionParams{Owner: a.id, ForceReview: true}); err != nil {
		t.Fatal(err)
	}
}

// Other tests share the isolated cluster. Act only on this fixture's messages.
func checkStorageMail(t *testing.T, a storageTest) {
	t.Helper()
	rows, err := dbgen.New(a.pool).DueStorageMail(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range rows {
		if r.UserID == a.id {
			if err := a.submitStorageMail(t.Context(), r); err != nil {
				t.Fatal(err)
			}
		}
	}
}

func mailState(t *testing.T, a storageTest, want string, calls int) {
	t.Helper()
	var state string
	var n int
	var accepted, scheduled bool
	err := a.pool.QueryRow(t.Context(), `SELECT mail_state,attempts,email_accepted_at IS NOT NULL,retry_at IS NOT NULL
 FROM storage_reminders r JOIN storage_overages o ON r.episode_id=o.id
 WHERE o.user_id=$1 AND day_number=0 ORDER BY started_at DESC LIMIT 1`, a.id).Scan(&state, &n, &accepted, &scheduled)
	if err != nil || state != want || n != calls || accepted != (want == "accepted") || scheduled != (want == "retry" || want == "reconciling") {
		t.Fatal(want, state, n, accepted, scheduled, err)
	}
}

func TestStorageMailClaim(t *testing.T) {
	a := storageMailFixture(t)
	var calls atomic.Int32
	entered, finish := make(chan struct{}), make(chan struct{})
	a.notifyStorage = func(ctx context.Context, n identity.StorageNotice) (identity.Submission, error) {
		if calls.Add(1) != 1 || n.ApplicationAccountID != a.id.String() || n.Event != identity.StorageStarted || n.UsedBytes != 2e9+1 || n.LimitBytes != 2e9 || n.ReviewAt.Sub(n.OccurredAt) != 180*24*time.Hour || n.Attempt != 1 || n.Locale != identity.MailDefault {
			t.Error("wrong or duplicate mail claim")
		} else {
			close(entered)
			select {
			case <-finish:
			case <-ctx.Done():
				return identity.Submission{}, ctx.Err()
			}
		}
		return identity.Submission{Outcome: identity.Accepted, Reason: identity.Submitted}, nil
	}
	var row dbgen.DueStorageMailRow
	row.UserID = a.id
	if err := a.pool.QueryRow(t.Context(), `SELECT message_id FROM storage_reminders r JOIN storage_overages o ON r.episode_id=o.id WHERE o.user_id=$1 AND r.day_number=0`, a.id).Scan(&row.MessageID); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- a.submitStorageMail(ctx, row) }()
	select {
	case <-entered:
	case err := <-done:
		t.Fatal("no claim", err)
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	if err := a.submitStorageMail(ctx, row); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal(err)
	}
	// The application lock is available while Identity is responding.
	if err := a.locked(ctx, a.id, false, func(*dbgen.Queries, dbgen.AccountLifecycle) error { return nil }); err != nil {
		t.Fatal(err)
	}
	close(finish)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	reviewMail(t, a)
	checkStorageMail(t, a)
	mailState(t, a, "accepted", 1)
	var n int
	if err := a.pool.QueryRow(t.Context(), "SELECT count(*) FROM inbox_visible($1) WHERE topic='storage'", a.id).Scan(&n); err != nil || n != 1 || calls.Load() != 1 {
		t.Fatal("independent inbox", n, calls.Load(), err)
	}
}

func TestStorageMailRecovery(t *testing.T) {
	a := storageMailFixture(t)
	var first identity.StorageNotice
	calls := 0
	a.notifyStorage = func(_ context.Context, n identity.StorageNotice) (identity.Submission, error) {
		calls++
		if calls == 1 {
			first = n
			return identity.Submission{}, identity.ErrUncertain
		}
		if calls == 2 && n == first {
			return identity.Submission{Outcome: identity.Deferred, Reason: identity.Budget}, nil
		}
		if calls == 3 && n == first {
			return identity.Submission{Outcome: identity.Retry, Reason: identity.Throttled}, nil
		}
		first.Attempt = 2
		if calls == 4 && n == first {
			return identity.Submission{Outcome: identity.Accepted, Reason: identity.Submitted}, nil
		}
		t.Fatal("invalid reconciliation or attempt")
		return identity.Submission{}, nil
	}
	for i, state := range []string{"reconciling", "retry", "retry", "accepted"} {
		checkStorageMail(t, a)
		checkStorageMail(t, a)
		mailState(t, a, state, i+1)
		a.execStorage(t, `UPDATE storage_reminders SET retry_at=now() WHERE episode_id IN (SELECT id FROM storage_overages WHERE user_id=$1) AND retry_at IS NOT NULL`)
	}
	a.setUsed(t, 1)
	mailState(t, a, "accepted", 4)
	a.setUsed(t, 2e9+1)
	reviewMail(t, a)
	a.notifyStorage = func(_ context.Context, n identity.StorageNotice) (identity.Submission, error) {
		if n.MessageID == first.MessageID {
			t.Fatal("reused episode")
		}
		return identity.Submission{Outcome: identity.Unknown, Reason: identity.Unconfirmed}, nil
	}
	checkStorageMail(t, a)
	checkStorageMail(t, a)
	mailState(t, a, "unknown", 1)
}

func TestStorageMailCancellation(t *testing.T) {
	for _, reason := range []string{"resolved", "closing", "changed", "expired lease", "during submission"} {
		t.Run(reason, func(t *testing.T) {
			a := storageMailFixture(t)
			a.notifyStorage = func(_ context.Context, n identity.StorageNotice) (identity.Submission, error) {
				if reason == "during submission" {
					a.setUsed(t, 1)
				}
				return identity.Submission{Outcome: identity.Retry, Reason: identity.Unavailable}, nil
			}
			checkStorageMail(t, a)
			switch reason {
			case "resolved":
				a.setUsed(t, 1)
			case "closing":
				a.execStorage(t, "UPDATE account_lifecycle SET close_at=now() WHERE id=$1")
			case "changed":
				a.setUsed(t, 2e9+2)
			case "expired lease":
				a.execStorage(t, "UPDATE storage_reminders SET mail_state='submitting' WHERE episode_id IN (SELECT id FROM storage_overages WHERE user_id=$1) AND day_number=0")
				a.setUsed(t, 1)
			}
			a.execStorage(t, "UPDATE storage_reminders SET retry_at=now() WHERE retry_at IS NOT NULL AND episode_id IN (SELECT id FROM storage_overages WHERE user_id=$1)")
			checkStorageMail(t, a)
			want := "cancelled"
			if reason == "expired lease" {
				want = "unknown"
			}
			mailState(t, a, want, 1)
		})
	}
}

func TestStorageMailMilestones(t *testing.T) {
	events := map[int]identity.StorageEvent{
		0: identity.StorageStarted, 90: identity.StorageOngoing, 150: identity.StoragePreview, 173: identity.StorageApproaching,
		180: identity.StorageReview, 203: identity.StorageRecovery, 209: identity.StorageFinal,
	}
	for day, event := range events {
		t.Run(string(event), func(t *testing.T) {
			a := newStorageTest(t)
			item := a.publish(t, "a", "")
			a.setUsed(t, 2e9+1)
			a.execStorage(t, `UPDATE storage_overages SET started_at=now()-$2*interval '24 hours' WHERE user_id=$1`, day)
			a.execStorage(t, `UPDATE storage_reminders r SET due_at=o.started_at+r.day_number*interval '24 hours'
 FROM storage_overages o WHERE o.user_id=$1 AND r.episode_id=o.id`)
			reviewMail(t, a)
			var count int
			a.notifyStorage = func(_ context.Context, n identity.StorageNotice) (identity.Submission, error) {
				count++
				if n.Event != event || n.OccurredAt.After(time.Now()) || time.Since(n.OccurredAt) > time.Minute {
					t.Fatal("wrong milestone")
				}
				if day < 180 && n.ReviewAt.Sub(n.OccurredAt) != time.Duration(180-day)*24*time.Hour {
					t.Fatal("transition date")
				}
				if day >= 180 && n.ReviewAt.Sub(n.OccurredAt) < 30*24*time.Hour {
					t.Fatal("shortened recovery window")
				}
				return identity.Submission{Outcome: identity.Accepted, Reason: identity.Submitted}, nil
			}
			checkStorageMail(t, a)
			checkStorageMail(t, a)
			var intact bool
			if err := a.pool.QueryRow(t.Context(), `SELECT EXISTS(SELECT FROM gallery_images WHERE user_id=$1 AND id=$2)`, a.id, item.Image).Scan(&intact); err != nil || !intact || count != 1 {
				t.Fatal("candidate or backlog", count, err)
			}
			a.setUsed(t, 1200)
		})
	}
}

func TestStorageMailExpiredClaim(t *testing.T) {
	a := storageMailFixture(t)
	var previous identity.StorageNotice
	a.notifyStorage = func(_ context.Context, n identity.StorageNotice) (identity.Submission, error) {
		previous = n
		return identity.Submission{}, identity.ErrUncertain
	}
	checkStorageMail(t, a)
	a.execStorage(t, `UPDATE storage_reminders SET retry_at=now(),mail_state='submitting' WHERE episode_id IN
 (SELECT id FROM storage_overages WHERE user_id=$1) AND day_number=0`)
	a.notifyStorage = func(_ context.Context, n identity.StorageNotice) (identity.Submission, error) {
		if n != previous {
			t.Fatal("changed intent after restart")
		}
		return identity.Submission{}, identity.ErrForbidden
	}
	checkStorageMail(t, a)
	mailState(t, a, "unknown", 2)
}
