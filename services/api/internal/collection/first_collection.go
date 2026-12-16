package collection

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func (s *V2Consumer) WakeFirstCollection() {
	select {
	case s.firstWake <- struct{}{}:
	default:
	}
}

// RunFirstCollections only delivers saved editorial intents to Harvest. Harvest
// remains responsible for reusing evidence and scheduling the actual collection.
func (s *V2Consumer) RunFirstCollections(ctx context.Context, report func(string)) {
	q := dbgen.New(s.pool)
	timer := time.NewTimer(0)
	defer timer.Stop()
	cleanup := time.NewTimer(0)
	defer cleanup.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-s.firstWake:
		case <-timer.C:
		case <-cleanup.C:
			check, cancel := context.WithTimeout(ctx, 5*time.Second)
			err := q.RemoveInactiveHarvestFirstCollections(check)
			cancel()
			if err != nil && ctx.Err() == nil {
				report(Diagnostic(err))
			}
			cleanup.Reset(time.Hour)
			continue
		}
		check, cancel := context.WithTimeout(ctx, 25*time.Second)
		processed, err := s.deliverFirstCollection(check, q)
		cancel()
		if err != nil && ctx.Err() == nil {
			report(Diagnostic(err))
		}
		delay := time.Minute
		if processed && check.Err() != context.DeadlineExceeded {
			delay = 0
		}
		timer.Reset(delay)
	}
}

func (s *V2Consumer) deliverFirstCollection(ctx context.Context, q *dbgen.Queries) (bool, error) {
	intent, err := q.ClaimHarvestFirstCollection(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if err := s.submitFirstCollection(ctx, q, intent); err != nil {
		var rejected *firstCollectionRejected
		if errors.As(err, &rejected) {
			return true, errors.Join(err, q.FailHarvestFirstCollection(ctx, dbgen.FailHarvestFirstCollectionParams{
				Provider: intent.Provider, PublicID: intent.PublicID, AvailableAt: intent.AvailableAt, Reason: pgtype.Text{String: Diagnostic(err), Valid: true},
			}))
		}
		retry := min(1800, 30<<min(intent.Attempts-1, 6))
		return true, errors.Join(err, q.DeferHarvestFirstCollection(ctx, dbgen.DeferHarvestFirstCollectionParams{
			Provider: intent.Provider, PublicID: intent.PublicID, AvailableAt: intent.AvailableAt, RetrySeconds: float64(retry),
		}))
	}
	return true, q.CompleteHarvestFirstCollection(ctx, dbgen.CompleteHarvestFirstCollectionParams{
		Provider: intent.Provider, PublicID: intent.PublicID, AvailableAt: intent.AvailableAt,
	})
}

func (s *V2Consumer) submitFirstCollection(ctx context.Context, q *dbgen.Queries, intent dbgen.HarvestFirstCollection) error {
	input := OnDemandInput{Execution: "initial"}
	var err error
	switch intent.Provider {
	case "steam":
		input.SourceKeys, err = q.HarvestFirstSteamSources(ctx, intent.PublicID)
		input.History = true
		input.Kinds = []string{"steam.details", "steam.assets", "steam.events", "steam.players", "steam.price"}
	case "web":
		input.WebContent = true
		// A reused observation may predate the new address claim.
		input.Refresh = true
		var addresses []string
		addresses, err = q.HarvestFirstWebSources(ctx, intent.PublicID)
		input.Kinds = []string{"web.http", "web.dns", "web.rdap"}
		hasTLS := false
		for _, address := range addresses {
			origin, err := catalog.HarvestOrigin(address)
			if err == nil {
				input.SourceKeys = append(input.SourceKeys, origin)
				hasTLS = hasTLS || strings.HasPrefix(origin, "https://")
			}
		}
		slices.Sort(input.SourceKeys)
		input.SourceKeys = slices.Compact(input.SourceKeys)
		if hasTLS {
			input.Kinds = append(input.Kinds, "web.tls")
		}
	}
	if err != nil || len(input.SourceKeys) == 0 {
		return err
	}
	_, err = s.RequestCollection(ctx, intent.Provider, input)
	if status := OnDemandHTTPStatus(err); status == http.StatusBadRequest || status == http.StatusUnprocessableEntity {
		return &firstCollectionRejected{err}
	}
	return err
}

type firstCollectionRejected struct{ error }

func (e *firstCollectionRejected) Unwrap() error { return e.error }
