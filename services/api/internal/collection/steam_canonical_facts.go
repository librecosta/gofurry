package collection

import (
	"context"
	json "encoding/json/v2"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type steamCanonicalInput struct {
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
