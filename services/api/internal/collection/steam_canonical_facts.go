package collection

import (
	"context"
	json "encoding/json/v2"
	"uuid"

	"github.com/gofurry/steam-go/api/storebrowseservice"
	"github.com/gofurry/steam-go/web/storefront"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type steamCanonicalInput struct {
	Initial                 bool
	BindingID               uuid.UUID
	Locale, Market, Egress  string
	ObservationID           uuid.UUID
	ObservedAt, ConfirmedAt pgtype.Timestamptz
	Payload                 []byte
}

func saveSteamCanonicalInput(ctx context.Context, q *dbgen.Queries, row steamCanonicalInput) error {
	var input catalog.SteamRichSource
	if err := json.Unmarshal(row.Payload, &input); err != nil {
		return err
	}
	facts, available, err := catalog.SteamFactValues(input)
	if err != nil {
		return err
	}
	if row.Initial {
		if len(input.Invalid) > 0 || len(input.Truncated) > 0 {
			return nil
		}
		for _, fact := range facts {
			if err := q.SeedSteamDisplayFact(ctx, dbgen.SeedSteamDisplayFactParams{
				BindingID: row.BindingID, ObservedAt: row.ObservedAt, ObservationID: row.ObservationID,
				Egress: row.Egress, Kind: fact.Kind, Value: fact.Value,
			}); err != nil {
				return err
			}
		}
		return nil
	}
	if available && row.Locale == "en" && row.Market == "us" {
		if err := q.PutSteamFirstObserved(ctx, dbgen.PutSteamFirstObservedParams{BindingID: row.BindingID, ObservedAt: row.ObservedAt, ObservationID: row.ObservationID}); err != nil {
			return err
		}
	}
	for _, fact := range facts {
		if err := q.PutSteamDailyFact(ctx, dbgen.PutSteamDailyFactParams{BindingID: row.BindingID, Locale: row.Locale, Market: row.Market,
			Egress: row.Egress, Kind: fact.Kind, Value: fact.Value, ObservationID: row.ObservationID, ObservedAt: row.ObservedAt, ConfirmedAt: row.ConfirmedAt}); err != nil {
			return err
		}
	}
	return nil
}

// The request locale is evidence, not the identity of any language in the table.
func projectV2SteamLanguages(ctx context.Context, q *dbgen.Queries, id uuid.UUID, e v2Result, app uint32, locale, market, egress string, bindings []dbgen.V2SteamGameBindingsRow) error {
	var input struct {
		AppID  uint32                                 `json:"app_id"`
		Source string                                 `json:"source_surface"`
		Items  []storebrowseservice.SupportedLanguage `json:"items"`
	}
	if json.Unmarshal(e.Data, &input, json.RejectUnknownMembers(true)) != nil ||
		input.AppID != app || input.Source != "store_browse" || len(input.Items) == 0 || len(input.Items) > 128 {
		return errProtocol
	}
	fact := catalog.SteamLanguagesFact{Source: input.Source, Items: make([]catalog.SteamLanguageFact, len(input.Items))}
	seen := make(map[string]bool, len(input.Items))
	for i, row := range input.Items {
		lang, ok := storefront.StoreBrowseLanguage(row)
		if !ok || seen[lang.SteamName] || lang.Interface == nil || lang.Subtitles == nil || lang.FullAudio == nil {
			return errProtocol
		}
		seen[lang.SteamName] = true
		fact.Items[i] = catalog.SteamLanguageFact{LanguageSupport: lang, SortOrder: i}
	}
	value, err := json.Marshal(fact)
	if err != nil {
		return err
	}
	at := timestamp(e.ObservedAt)
	for _, b := range bindings {
		if e.ObservedAt.Before(b.EffectiveFrom.Time) {
			continue
		}
		if err := q.PutSteamDailyFact(ctx, dbgen.PutSteamDailyFactParams{BindingID: b.BindingID, Locale: locale, Market: market,
			Egress: egress, Kind: "languages", Value: value, ObservationID: id, ObservedAt: at, ConfirmedAt: at}); err != nil {
			return err
		}
	}
	return nil
}
