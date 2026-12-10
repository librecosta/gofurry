package catalog

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type SteamChangeRebuild struct {
	TrackingID uuid.UUID `json:"tracking_id"`
	From       string    `json:"from"`
	Through    string    `json:"through"`
	DryRun     bool      `json:"dry_run"`
}

func RebuildSteamChanges(ctx context.Context, q *dbgen.Queries, id string, in SteamChangeRebuild) (ManagementResult, error) {
	from, e1 := parseSteamDay(in.From)
	through, e2 := parseSteamDay(in.Through)
	if e1 != nil || e2 != nil || in.TrackingID[6]>>4 != 7 || in.TrackingID[8]>>6 != 2 || through.Time.Before(from.Time) {
		return ManagementResult{}, ErrInvalid
	}
	allowed, err := q.CanRebuildSteamBinding(ctx, dbgen.CanRebuildSteamBindingParams{
		PublicID: id, BindingID: in.TrackingID, FromDay: from, ThroughDay: through,
	})
	if err != nil {
		return ManagementResult{}, err
	}
	if !allowed {
		return ManagementResult{}, ErrInvalid
	}
	bounds, err := q.SteamChangeEvidenceBounds(ctx, &in.TrackingID)
	if err != nil {
		return ManagementResult{}, err
	}
	if !bounds.FirstDay.Valid || from.Time.Before(bounds.FirstDay.Time) || through.Time.After(bounds.LastDay.Time) {
		return ManagementResult{}, ErrInvalid
	}
	days, err := q.QueueSteamChangeRebuild(ctx, dbgen.QueueSteamChangeRebuildParams{
		BindingID: in.TrackingID, FromDay: from, ThroughDay: through, DryRun: in.DryRun,
	})
	if err != nil {
		return ManagementResult{}, err
	}
	n := int(days)
	return ManagementResult{Target: id, Revision: 1, Affected: &n}, nil
}

type SteamChangeStatus struct {
	Pending     int64      `json:"pending"`
	Failed      int64      `json:"failed"`
	RetryAfter  *time.Time `json:"retry_after,omitempty"`
	LastSuccess *time.Time `json:"last_success_at,omitempty"`
	Oldest      string     `json:"oldest_pending,omitempty"`
	FirstDay    string     `json:"first_evidence_day,omitempty"`
	LastDay     string     `json:"last_evidence_day,omitempty"`
}

func (s *Service) SteamChangeStatus(ctx context.Context) (SteamChangeStatus, error) {
	var out SteamChangeStatus
	if s.pool == nil {
		return out, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	pending, err := q.SteamPendingStatus(ctx)
	if err != nil {
		return out, err
	}
	out.Pending, out.Failed = pending.Pending, pending.Failed
	if pending.RetryAfter.Valid {
		out.RetryAfter = &pending.RetryAfter.Time
	}
	if pending.OldestPending.Valid {
		out.Oldest = dayString(pending.OldestPending)
	}
	last, err := q.SteamChangeProcessingStatus(ctx)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return out, err
	}
	if last.Valid {
		out.LastSuccess = &last.Time
	}
	bounds, err := q.SteamChangeEvidenceBounds(ctx, nil)
	if err != nil {
		return out, err
	}
	if bounds.FirstDay.Valid {
		out.FirstDay, out.LastDay = dayString(bounds.FirstDay), dayString(bounds.LastDay)
	}
	return out, classify(tx.Commit(ctx))
}
