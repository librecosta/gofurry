package collection

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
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
	delay := time.Duration(0)
	for {
		timer := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-s.firstWake:
			timer.Stop()
		case <-timer.C:
		}
		delay = 5 * time.Second
		check, cancel := context.WithTimeout(ctx, 25*time.Second)
		processed, err := s.deliverFirstCollection(check, q)
		cancel()
		if err != nil && ctx.Err() == nil {
			report(Diagnostic(err))
		}
		if processed {
			delay = 0
		}
	}
}

func (s *V2Consumer) deliverFirstCollection(ctx context.Context, q *dbgen.Queries) (bool, error) {
	if err := q.PruneHarvestFirstCollections(ctx); err != nil {
		return false, err
	}
	intent, err := q.ClaimHarvestFirstCollection(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if err := s.submitFirstCollection(ctx, q, intent); err != nil {
		retry := min(1800, 30<<min(intent.Attempts-1, 6))
		return true, errors.Join(err, q.DeferHarvestFirstCollection(ctx, dbgen.DeferHarvestFirstCollectionParams{
			Provider: intent.Provider, PublicID: intent.PublicID, Attempts: intent.Attempts, RetrySeconds: float64(retry),
		}))
	}
	return true, q.CompleteHarvestFirstCollection(ctx, dbgen.CompleteHarvestFirstCollectionParams{
		Provider: intent.Provider, PublicID: intent.PublicID, Attempts: intent.Attempts,
	})
}

func (s *V2Consumer) submitFirstCollection(ctx context.Context, q *dbgen.Queries, intent dbgen.HarvestFirstCollection) error {
	input := OnDemandInput{Execution: "manual"}
	var err error
	switch intent.Provider {
	case "steam":
		input.SourceKeys, err = q.HarvestFirstSteamSources(ctx, intent.PublicID)
		input.Kinds = []string{"steam.details", "steam.assets", "steam.events", "steam.players"}
	case "web":
		input.WebContent = true
		var addresses []string
		addresses, err = q.HarvestFirstWebSources(ctx, intent.PublicID)
		input.Kinds = []string{"web.http", "web.dns", "web.robots", "web.sitemap", "web.rdap", "web.assets"}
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
		if len(input.SourceKeys) > 0 {
			if attachErr := AttachCurrentWeb(ctx, s.pool, input.SourceKeys); attachErr != nil {
				return attachErr
			}
		}
	}
	if err != nil || len(input.SourceKeys) == 0 {
		return err
	}
	if err := s.SyncInventory(ctx, intent.Provider); err != nil {
		return err
	}
	_, err = s.RequestCollection(ctx, intent.Provider, input)
	return err
}
