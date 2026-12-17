package catalog

import (
	"bytes"
	"context"
	json "encoding/json/v2"
	"errors"
	"slices"
	"uuid"

	"github.com/gofurry/steam-go/web/storefront"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

var gameRuntimePlatforms = []string{"windows", "macos", "linux", "android", "ios", "web", "nintendo_switch", "playstation", "xbox"}
var gameDistributionPlatforms = []string{"steam", "itch_io", "epic", "gog", "google_play", "app_store", "roblox", "website", "other"}

type GameInformation struct {
	Classification     *GameClassification `json:"classification,omitempty"`
	RuntimePlatforms   []string            `json:"runtime_platforms,omitempty"`
	SupportedLanguages []string            `json:"supported_languages,omitempty"`
	OfficialLinks      []SiteOfficialLink  `json:"official_links,omitempty"`
	DevelopmentEnded   bool                `json:"development_ended,omitzero"`
	ServiceEnded       bool                `json:"service_ended,omitzero"`
}

func normalizeGameInformation(ctx context.Context, q *dbgen.Queries, in GameInformation) ([]byte, error) {
	var err error
	in.Classification, err = normalizeGameClassification(ctx, q, in.Classification)
	if err != nil {
		return nil, err
	}
	selected := in.RuntimePlatforms
	if slices.ContainsFunc(selected, func(code string) bool {
		return code != "mac" && !slices.Contains(gameRuntimePlatforms, code)
	}) {
		return nil, ErrInvalid
	}
	in.RuntimePlatforms = nil
	for _, code := range gameRuntimePlatforms {
		if slices.Contains(selected, code) || code == "macos" && slices.Contains(selected, "mac") {
			in.RuntimePlatforms = append(in.RuntimePlatforms, code)
		}
	}
	in.SupportedLanguages, err = SiteLanguages(in.SupportedLanguages)
	if err != nil {
		return nil, err
	}
	in.OfficialLinks, err = normalizeOfficialLinks(in.OfficialLinks)
	if err != nil {
		return nil, err
	}
	return json.Marshal(in, json.Deterministic(true))
}

func gameDraftDistribution(ctx context.Context, q *dbgen.Queries, game dbgen.Game) ([]Source, error) {
	raw := game.DraftDistribution
	if len(raw) == 0 {
		var err error
		raw, err = q.GameDistribution(ctx, game.ID)
		if err != nil {
			return nil, err
		}
	}
	var sources []Source
	err := json.Unmarshal(raw, &sources)
	return sources, err
}

func saveGameEditorial(ctx context.Context, q *dbgen.Queries, game dbgen.Game, in GameManagementEdit, previousRevision int64) (dbgen.Game, error) {
	information, distribution := game.DraftInformation, game.DraftDistribution
	if in.Information != nil {
		current, err := decodeGameInformation(information)
		if err != nil {
			return game, err
		}
		information, err = normalizeGameInformation(ctx, q, *in.Information)
		if err != nil {
			return game, err
		}
		old, err := normalizeGameInformation(ctx, q, current)
		if err != nil {
			return game, err
		}
		if bytes.Equal(old, information) {
			information = game.DraftInformation
		}
	}
	sourcesChanged := false
	var sources []Source
	if in.Sources != nil {
		var err error
		sources, err = normalizeSources(in.Sources)
		if err != nil {
			return game, err
		}
		currentRaw, err := q.GameDistribution(ctx, game.ID)
		if err != nil {
			return game, err
		}
		var current []Source
		if err = json.Unmarshal(currentRaw, &current); err != nil {
			return game, err
		}
		current, err = normalizeSources(current)
		if err != nil {
			return game, err
		}
		if !slices.Equal(sources, current) {
			if err = checkGameDistribution(ctx, q, game.ID, sources); err != nil {
				return game, err
			}
			if game.Status == Draft {
				if err = replaceGameDistribution(ctx, q, game.ID, sources); err != nil {
					return game, err
				}
				sourcesChanged = true
				distribution = nil
			} else {
				var saved []Source
				if len(distribution) > 0 {
					if err = json.Unmarshal(distribution, &saved); err != nil {
						return game, err
					}
				}
				if !slices.Equal(sources, saved) || len(distribution) == 0 {
					distribution, err = json.Marshal(sources, json.Deterministic(true))
					if err != nil {
						return game, err
					}
				}
			}
		} else {
			distribution = nil
		}
	}
	if !sourcesChanged && bytes.Equal(information, game.DraftInformation) && bytes.Equal(distribution, game.DraftDistribution) {
		return game, nil
	}
	if err := q.SetGameDraftInformation(ctx, dbgen.SetGameDraftInformationParams{ID: game.ID, DraftInformation: information, DraftDistribution: distribution}); err != nil {
		return game, err
	}
	if game.Revision != previousRevision {
		return game, nil
	}
	return q.UpdateGameDraft(ctx, dbgen.UpdateGameDraftParams{GameID: game.ID, EditSlug: gameEditSlug(game)})
}

func decodeGameInformation(raw []byte) (GameInformation, error) {
	var out GameInformation
	err := json.Unmarshal(raw, &out)
	return out, err
}

func checkGameDistribution(ctx context.Context, q *dbgen.Queries, id uuid.UUID, sources []Source) error {
	seen := make(map[[2]string]bool, len(sources))
	for _, source := range sources {
		identity, err := q.GameDistributionIdentity(ctx, dbgen.GameDistributionIdentityParams{Platform: source.PlatformCode, Address: source.SourceURL, ExternalID: source.ExternalKey})
		if err != nil {
			return err
		}
		key := [2]string{source.PlatformCode, identity}
		if seen[key] {
			return ErrInvalid
		}
		seen[key] = true
		owner, err := q.GameDistributionOwner(ctx, dbgen.GameDistributionOwnerParams{PlatformCode: source.PlatformCode, DistributionKey: pgtype.Text{String: identity, Valid: true}})
		if err == nil && owner != id {
			return ErrConflict
		}
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
	}
	return nil
}

func replaceGameDistribution(ctx context.Context, q *dbgen.Queries, id uuid.UUID, sources []Source) error {
	if err := saveGameSources(ctx, q, id, sources); err != nil {
		return err
	}
	return q.CloseRemovedGameBindings(ctx, &id)
}

func SteamEditorialSuggestions(details SteamDetails) GameInformation {
	out := GameInformation{Classification: steamClassificationSuggestions(details)}
	if p := details.Platforms; p != nil {
		for _, platform := range []struct {
			code      string
			supported *bool
		}{{"windows", p.Windows}, {"macos", p.Mac}, {"linux", p.Linux}} {
			if platform.supported != nil && *platform.supported {
				out.RuntimePlatforms = append(out.RuntimePlatforms, platform.code)
			}
		}
	}
	for _, lang := range storefront.ParseSupportedLanguages(details.SupportedLanguages) {
		if lang.Known {
			out.SupportedLanguages = append(out.SupportedLanguages, lang.Code)
		}
	}
	out.SupportedLanguages, _ = SiteLanguages(out.SupportedLanguages)
	return out
}

func gameSteamSuggestions(ctx context.Context, q *dbgen.Queries, game dbgen.Game) (GameInformation, error) {
	raw, err := q.GameSteamSuggestion(ctx, game.ID)
	var info GameInformation
	if err == nil {
		var details SteamDetails
		if err := json.Unmarshal(raw, &details); err != nil {
			return GameInformation{}, err
		}
		info = SteamEditorialSuggestions(details)
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return GameInformation{}, err
	}
	links, err := q.GameSteamLinkSuggestions(ctx, game.ID)
	if err != nil {
		return GameInformation{}, err
	}
	for _, row := range links {
		info.SuggestSteamLinks(row.ExternalKey, row.Evidence)
	}
	return info, nil
}
