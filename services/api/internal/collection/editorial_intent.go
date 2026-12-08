package collection

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type SteamGameExists string

func (e SteamGameExists) Error() string { return "steam_game_exists:" + string(e) }

// CreateSteamDraft records the product source and editable Draft together.
func CreateSteamDraft(ctx context.Context, cat *catalog.Service, q *dbgen.Queries, in catalog.GameManagementEdit) (catalog.ManagementResult, error) {
	if !steamID(in.SteamAppID) || in.Revision != 0 || len(in.Localizations) == 0 || len(in.TextAdoptions) != 0 {
		return catalog.ManagementResult{}, ErrIntakeInput
	}
	source, err := intakeSource("steam", in.SteamAppID)
	if err != nil {
		return catalog.ManagementResult{}, err
	}
	existing, err := q.ExistingSteamGame(ctx, source.ExternalKey)
	if err == nil {
		return catalog.ManagementResult{}, SteamGameExists(existing)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return catalog.ManagementResult{}, err
	}
	slug := catalog.NewGameSlug(in.Localizations)
	game, err := cat.CreateGame(ctx, catalog.GameInput{
		Editorial: catalog.Editorial{Slug: slug, Localizations: in.Localizations}, Sources: append([]catalog.Source{source}, in.Sources...), Information: in.Information, ShowcaseEligible: in.ShowcaseEligible != nil && *in.ShowcaseEligible,
	})
	return catalog.ManagementResult{Target: game.PublicID, Revision: game.Revision}, err
}
