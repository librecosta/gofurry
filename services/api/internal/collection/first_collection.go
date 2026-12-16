package collection

import (
	"context"
	"errors"
	"maps"
	"net/http"
	"slices"
	"time"
	"uuid"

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
			// A fixed, non-sliding interval gathers adjacent draft commits.
			// Do not restart it on every incoming save.
			select {
			case <-ctx.Done():
				return
			case <-time.After(2 * time.Second):
			}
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
		if processed && check.Err() != context.DeadlineExceeded && !pauseDelivery(err) {
			delay = 0
		}
		timer.Reset(delay)
	}
}

// At the eight-market Steam plan, 20 keys start 300 Work items. Keep each
// owner's sources together (at most 16) and stay below Center's 40-key cap.
const firstBatchSize = 20

type firstIntent struct {
	dbgen.HarvestFirstCollection
	sources map[string]int64
}

func (s *V2Consumer) deliverFirstCollection(ctx context.Context, q *dbgen.Queries) (bool, error) {
	claims, err := q.ClaimHarvestFirstCollections(ctx, firstBatchSize)
	if err != nil || len(claims) == 0 {
		return false, err
	}
	var result error
	for _, provider := range []string{"steam", "web"} {
		var intents []firstIntent
		var ids []string
		byID := map[string]map[string]int64{}
		for _, claim := range claims {
			if claim.Provider != provider {
				continue
			}
			ids = append(ids, claim.PublicID)
			byID[claim.PublicID] = make(map[string]int64)
			intents = append(intents, firstIntent{claim, byID[claim.PublicID]})
		}
		if len(ids) == 0 {
			continue
		}
		rows, err := q.HarvestFirstSources(ctx, dbgen.HarvestFirstSourcesParams{Provider: provider, Ids: ids})
		if err != nil {
			return true, errors.Join(result, err)
		}
		for _, row := range rows {
			key := row.Key
			if provider == "web" {
				key, err = catalog.HarvestOrigin(key)
				if err != nil {
					// Apply the same eligibility filter as the Web inventory.
					continue
				}
			}
			owned := byID[row.PublicID]
			owned[key] = max(owned[key], row.Version)
		}
		for len(intents) > 0 {
			n := firstBatchLen(intents)
			err := s.deliverFirstBatch(ctx, q, intents[:n])
			result = errors.Join(result, err)
			intents = intents[n:]
			if pauseDelivery(err) {
				// No smaller follow-up requests on quota or transport failure.
				result = errors.Join(result, deferFirst(ctx, q, intents, err))
				break
			}
		}
	}
	return true, result
}

func firstBatchLen(intents []firstIntent) int {
	keys := map[string]bool{}
	for i, intent := range intents {
		for key := range intent.sources {
			keys[key] = true
		}
		if len(keys) > firstBatchSize {
			return max(1, i)
		}
	}
	return len(intents)
}

// A missing per-key acknowledgment defers only that owner. Quota and
// availability failures pause the remaining requests for this provider.
func pauseDelivery(err error) bool {
	return err != nil && !memberError(err) && !errors.Is(err, errProtocol)
}

func memberError(err error) bool {
	switch OnDemandHTTPStatus(err) {
	case http.StatusBadRequest, http.StatusUnprocessableEntity, http.StatusConflict:
		return true
	}
	return false
}

func (s *V2Consumer) deliverFirstBatch(ctx context.Context, q *dbgen.Queries, intents []firstIntent) error {
	provider := intents[0].Provider
	versions := map[string]int64{}
	for _, intent := range intents {
		for key, v := range intent.sources {
			versions[key] = max(versions[key], v)
		}
	}
	in := OnDemandInput{Execution: "initial", SourceKeys: slices.Sorted(maps.Keys(versions)), SourceVersions: versions}
	if provider == "steam" {
		in.History = true
		in.Kinds = []string{"steam.details", "steam.assets", "steam.events", "steam.players", "steam.price"}
	} else {
		// Web evidence must postdate address ownership. Center applies TLS only to HTTPS origins.
		in.WebContent, in.Refresh = true, true
		in.Kinds = []string{"web.http", "web.dns", "web.rdap", "web.tls"}
	}
	var status OnDemandStatus
	var err error
	if len(versions) > 0 {
		status, err = s.RequestCollection(ctx, provider, in)
	}
	if err != nil && memberError(err) && len(intents) > 1 {
		// Center rejected the transaction before admission. Isolate the bad
		// owner without splitting a multi-source game or resending accepted keys.
		mid := len(intents) / 2
		left := s.deliverFirstBatch(ctx, q, intents[:mid])
		if pauseDelivery(left) {
			return errors.Join(left, deferFirst(ctx, q, intents[mid:], left))
		}
		right := s.deliverFirstBatch(ctx, q, intents[mid:])
		if pauseDelivery(right) {
			return right
		}
		return errors.Join(left, right)
	}
	done := dbgen.CompleteHarvestFirstCollectionsParams{Provider: provider}
	var result error
	for _, intent := range intents {
		failure := err
		if len(intent.sources) == 0 {
			failure = nil // Withdrawn while queued.
		} else if err == nil {
			for key := range intent.sources {
				id, parseErr := uuid.Parse(status.InitialRequests[key])
				if status.Execution != "initial" || status.Provider != provider || status.State != "accepted" || parseErr != nil || id == uuid.Nil() {
					failure = errProtocol
					break
				}
			}
		}
		if failure == nil {
			done.Ids = append(done.Ids, intent.PublicID)
			done.Fences = append(done.Fences, intent.AvailableAt)
		} else {
			if result == nil {
				result = failure
			}
			if opErr := deferFirst(ctx, q, []firstIntent{intent}, failure); opErr != nil {
				return errors.Join(opErr, result)
			}
		}
	}
	if len(done.Ids) > 0 {
		result = errors.Join(result, q.CompleteHarvestFirstCollections(ctx, done))
	}
	return result
}

func deferFirst(ctx context.Context, q *dbgen.Queries, intents []firstIntent, cause error) error {
	status := OnDemandHTTPStatus(cause)
	for _, intent := range intents {
		var err error
		if status == http.StatusBadRequest || status == http.StatusUnprocessableEntity {
			err = q.FailHarvestFirstCollection(ctx, dbgen.FailHarvestFirstCollectionParams{
				Provider: intent.Provider, PublicID: intent.PublicID, AvailableAt: intent.AvailableAt, Reason: pgtype.Text{String: Diagnostic(cause), Valid: true},
			})
		} else {
			retry := min(1800, 30<<min(intent.Attempts-1, 6))
			err = q.DeferHarvestFirstCollection(ctx, dbgen.DeferHarvestFirstCollectionParams{
				Provider: intent.Provider, PublicID: intent.PublicID, AvailableAt: intent.AvailableAt, RetrySeconds: float64(retry),
			})
		}
		if err != nil {
			return err
		}
	}
	return nil
}
