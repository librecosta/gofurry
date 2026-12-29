package account

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
)

var storageEvents = map[int16]identity.StorageEvent{
	0: identity.StorageStarted, 90: identity.StorageOngoing, 150: identity.StoragePreview,
	173: identity.StorageApproaching, 180: identity.StorageReview, 203: identity.StorageRecovery, 209: identity.StorageFinal,
}

// Includes reconciliations of lost responses. Identity only accepts three
// distinct attempts, and only advances after a definite retry decision.
const maxMailCalls = 6

func (s *Service) deliverStorageMail(ctx context.Context) error {
	rows, err := dbgen.New(s.pool).DueStorageMail(ctx)
	if err != nil {
		return err
	}
	var result error
	for _, row := range rows {
		if deadline, ok := ctx.Deadline(); ctx.Err() != nil || ok && time.Until(deadline) < 16*time.Second {
			break
		}
		if err := s.submitStorageMail(ctx, row); err != nil && !errors.Is(err, pgx.ErrNoRows) {
			result = errors.Join(result, err)
		}
	}
	return result
}

func (s *Service) submitStorageMail(ctx context.Context, row dbgen.DueStorageMailRow) error {
	var notice identity.StorageNotice
	var calls int32
	var recovering bool
	err := s.locked(ctx, row.UserID, false, func(q *dbgen.Queries, a dbgen.AccountLifecycle) error {
		r, err := q.InspectStorageMail(ctx, dbgen.InspectStorageMailParams(row))
		if err != nil {
			return err
		}
		// A retry must never silently change the intent bound to this message.
		reason := ""
		switch {
		case a.State != "active" || a.CloseAt.Valid:
			reason = "inactive"
		case !r.CurrentNotice:
			reason = "stale"
		case r.Attempts >= maxMailCalls:
			reason = "exhausted"
		case r.Attempts > 0 && (r.MailUsed.Int64 != r.UsedBytes || r.MailLimit.Int64 != r.LimitBytes || !r.MailReviewAt.Time.Equal(r.Review.Time)):
			reason = "changed"
		}
		recovering = r.MailState == "submitting" || r.MailState == "reconciling"
		if reason != "" {
			state := "cancelled"
			if recovering {
				state = "unknown"
			}
			return q.StopStorageMail(ctx, dbgen.StopStorageMailParams{MessageID: row.MessageID, MailState: state, BlockedReason: pgtype.Text{String: reason, Valid: true}})
		}
		calls = r.Attempts + 1
		notice = identity.StorageNotice{
			ApplicationAccountID: row.UserID.String(), MessageID: row.MessageID.String(), Attempt: int(r.MailAttempt),
			Event: storageEvents[r.DayNumber], Locale: identity.MailDefault,
			UsedBytes: r.UsedBytes, LimitBytes: r.LimitBytes, OccurredAt: r.DueAt.Time, ReviewAt: r.Review.Time,
		}
		return q.ClaimStorageMail(ctx, dbgen.ClaimStorageMailParams{
			MessageID: row.MessageID, MailUsed: pgtype.Int8{Int64: r.UsedBytes, Valid: true},
			MailLimit: pgtype.Int8{Int64: r.LimitBytes, Valid: true}, MailReviewAt: r.Review,
		})
	})
	if err != nil || calls == 0 {
		return err
	}

	// No lifecycle lock or database connection held across the network.
	decision, err := s.notifyStorage(ctx, notice)
	finish := mailResult(calls, int16(notice.Attempt), decision, err)
	// A new admission error cannot clarify a previously lost reply.
	if recovering && err != nil {
		if finish.DelaySeconds > 0 {
			finish.Result = "reconciling"
		} else {
			finish.Result = "unknown"
		}
	}
	finish.MessageID = row.MessageID
	// A late completion cannot overwrite a newer lease or resurrect a retry.
	save, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	return dbgen.New(s.pool).FinishStorageMail(save, finish)
}

func mailResult(calls int32, attempt int16, d identity.Submission, err error) dbgen.FinishStorageMailParams {
	f := dbgen.FinishStorageMailParams{Attempts: calls, NextAttempt: attempt, Result: "failed"}
	reason := string(d.Reason)
	switch {
	case errors.Is(err, context.Canceled) && !errors.Is(err, identity.ErrUncertain):
		reason = "not_started"
		f.Result = "retry"
	case errors.Is(err, identity.ErrRateLimited):
		reason = "throttled"
		f.Result = "retry"
	case errors.Is(err, identity.ErrUncertain) || errors.Is(err, identity.ErrUnavailable):
		// Reconcile only with the same message and attempt. An explicit
		// unknown decision from Identity is terminal.
		reason = "response_lost"
		f.Result = "reconciling"
	case err != nil:
		reason = "denied"
	case d.Outcome == identity.Accepted:
		f.Result = "accepted"
		return f
	case d.Outcome == identity.Unknown:
		f.Result = "unknown"
	case d.Outcome == identity.Deferred:
		f.Result = "retry"
	case d.Outcome == identity.Retry && attempt < 3 && calls < maxMailCalls:
		f.Result = "retry"
		f.NextAttempt++
	}
	f.Reason = pgtype.Text{String: reason, Valid: true}
	if f.Result == "retry" || f.Result == "reconciling" {
		switch {
		case calls >= maxMailCalls:
			if f.Result == "reconciling" {
				f.Result = "unknown"
			} else {
				f.Result = "failed"
			}
		case d.Reason == identity.Budget:
			f.DelaySeconds = 4 * 3600
		default:
			f.DelaySeconds = 300 << (calls - 1)
		}
	}
	return f
}
