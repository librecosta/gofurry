package catalog

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func (s *Service) RunSteamChanges(ctx context.Context, report func(error)) {
	timer := time.NewTimer(0)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
			tick, cancel := context.WithTimeout(ctx, 12*time.Second)
			more, err := s.reconcileSteamChanges(tick)
			cancel()
			if err != nil && ctx.Err() == nil {
				report(err)
			}
			delay := time.Minute
			if more {
				delay = 0
			}
			timer.Reset(delay)
		}
	}
}

func (s *Service) reconcileSteamChanges(ctx context.Context) (bool, error) {
	var failed error
	for range 32 {
		var item dbgen.SteamChangeDay
		err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
			q := dbgen.New(tx)
			var err error
			item, err = q.NextSteamChangeDay(ctx)
			if err != nil {
				return err
			}
			_, err = projectSteamChanges(ctx, q, item.BindingID, item.Day, false)
			return err
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return false, failed
		}
		if err != nil {
			if item.BindingID == uuid.Nil() {
				return false, err
			}
			failed = errors.Join(failed, err)
			if err := dbgen.New(s.pool).DelaySteamChangeDay(ctx, dbgen.DelaySteamChangeDayParams{BindingID: item.BindingID, Day: item.Day}); err != nil {
				return false, errors.Join(failed, err)
			}
		}
	}
	return true, failed
}

func steamChangeInputs(ctx context.Context, q *dbgen.Queries, binding uuid.UUID, day pgtype.Date) ([]dbgen.PutSteamChangeParams, error) {
	events := []dbgen.PutSteamChangeParams{}
	appendEvents := func(event dbgen.PutSteamChangeParams, codes []string) {
		for _, code := range codes {
			event.Code = code
			events = append(events, event)
		}
	}
	facts, err := q.SteamDailyPairs(ctx, dbgen.SteamDailyPairsParams{BindingID: binding, Day: day})
	if err != nil {
		return nil, err
	}
	for _, fact := range facts {
		codes, err := steamFactRules[fact.Kind].factCodes(fact.BeforeValue, fact.AfterValue)
		if err != nil {
			return nil, err
		}
		codes = slices.DeleteFunc(codes, func(code string) bool { return fact.Plan != (code == steamReleasePlanChanged) })
		appendEvents(dbgen.PutSteamChangeParams{BindingID: binding, Day: day, Market: fact.Market, Locale: fact.Locale,
			Egress: fact.Egress, ComparisonEgress: fact.ComparisonEgress, BeforeValue: fact.BeforeValue, AfterValue: fact.AfterValue,
			ObservationID: fact.ObservationID, ObservedAt: fact.ObservedAt, PreviousObservedAt: fact.PreviousObservedAt}, codes)
	}
	prices, err := q.SteamPriceDailyPairs(ctx, dbgen.SteamPriceDailyPairsParams{BindingID: binding, Day: day})
	if err != nil {
		return nil, err
	}
	for _, p := range prices {
		before := priceFact(p.Currency, p.BeforeState, p.BeforeOriginal, p.BeforeFinal, p.BeforeDiscount)
		after := priceFact(p.Currency, p.State, p.Original, p.Final, p.Discount)
		codes := priceChangeCodes(before, after)
		if len(codes) == 0 {
			continue
		}
		a, err := json.Marshal(before)
		if err != nil {
			return nil, err
		}
		b, err := json.Marshal(after)
		if err != nil {
			return nil, err
		}
		appendEvents(dbgen.PutSteamChangeParams{BindingID: binding, Day: day, Market: p.StoreCountry, Locale: p.Locale,
			Currency: p.Currency, Egress: p.EgressRegion, ComparisonEgress: p.ComparisonEgress, BeforeValue: a, AfterValue: b,
			ObservationID: p.ObservationID, ObservedAt: p.ObservedAt, PreviousObservedAt: p.PreviousObservedAt}, codes)
	}
	return events, nil
}

func projectSteamChanges(ctx context.Context, q *dbgen.Queries, binding uuid.UUID, day pgtype.Date, dryRun bool) (int, error) {
	events, err := steamChangeInputs(ctx, q, binding, day)
	if err != nil || dryRun {
		return len(events), err
	}
	kept := make([]uuid.UUID, 0, len(events))
	for _, event := range events {
		id, err := q.PutSteamChange(ctx, event)
		if err != nil {
			return 0, err
		}
		kept = append(kept, id)
	}
	if err := q.RemoveSupersededSteamChanges(ctx, dbgen.RemoveSupersededSteamChangesParams{BindingID: binding, Day: day, Kept: kept}); err != nil {
		return 0, err
	}
	if err := q.ClearSteamChangeDay(ctx, dbgen.ClearSteamChangeDayParams{BindingID: binding, Day: day}); err != nil {
		return 0, err
	}
	return len(events), q.RecordSteamChangeSuccess(ctx)
}
