package catalog

import (
	"context"
	json "encoding/json/v2"
	"reflect"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type GameTextAdoption struct {
	Locale        string    `json:"locale"`
	SourceID      uuid.UUID `json:"source_id"`
	ObservationID uuid.UUID `json:"observation_id"`
	UseName       bool      `json:"use_name"`
	UseSummary    bool      `json:"use_summary"`
}

type GameSourceCandidate struct {
	Localization
	SourceID      uuid.UUID `json:"source_id"`
	ObservationID uuid.UUID `json:"observation_id"`
	PlatformCode  string    `json:"platform_code"`
	ExternalKey   string    `json:"external_key"`
	Section       string    `json:"section"`
	StoreCountry  string    `json:"store_country"`
	ObservedAt    time.Time `json:"observed_at"`
}

func readGameSourceCandidates(ctx context.Context, q *dbgen.Queries, id uuid.UUID) ([]GameSourceCandidate, error) {
	raw, err := q.ManagementGameSourceCandidates(ctx, id)
	if err != nil {
		return nil, err
	}
	candidates := []GameSourceCandidate{}
	if err := json.Unmarshal(raw, &candidates); err != nil {
		return nil, err
	}
	return candidates, nil
}

func gameEditSlug(game dbgen.Game) string {
	if game.DraftSlug.Valid {
		return game.DraftSlug.String
	}
	return game.Slug
}

func validateGameDescriptions(text []Localization, sources []Source) error {
	for i := range text {
		value := strings.TrimSpace(strings.ReplaceAll(text[i].Description, "\r\n", "\n"))
		if (value != "" && len(sources) > 0) || !validText(value, 0, 131072, true) {
			return ErrInvalid
		}
		text[i].Description = value
	}
	return nil
}

func saveGameDraft(ctx context.Context, q *dbgen.Queries, game dbgen.Game, in GameManagementEdit) (dbgen.Game, error) {
	if err := editable(in.Revision, game.Revision, game.Status); err != nil {
		return game, err
	}
	if len(in.Localizations) > 2 || len(in.TextAdoptions) > 2 {
		return game, ErrInvalid
	}
	var candidates []GameSourceCandidate
	var err error
	if len(in.TextAdoptions) > 0 {
		candidates, err = readGameSourceCandidates(ctx, q, game.ID)
		if err != nil {
			return game, err
		}
	}
	sources := in.Sources
	if sources == nil {
		sources, err = gameDraftDistribution(ctx, q, game)
		if err != nil {
			return game, err
		}
	}
	if err := validateGameDescriptions(in.Localizations, sources); err != nil {
		return game, err
	}
	oldText, err := q.ManagementGameText(ctx, game.ID)
	if err != nil {
		return game, err
	}
	ed, text, err := gameDraftText(in, gameEditSlug(game), oldText, candidates)
	if err != nil {
		return game, err
	}
	textChanged := !slices.EqualFunc(oldText, text, func(a, b dbgen.ManagementGameTextRow) bool { return reflect.DeepEqual(a, b) })
	if !textChanged && ed.Slug == gameEditSlug(game) {
		return game, nil
	}
	if textChanged {
		if err := q.ClearGameLocalizations(ctx, game.ID); err != nil {
			return game, err
		}
		for _, l := range text {
			if err := q.SaveGameDraftText(ctx, dbgen.SaveGameDraftTextParams{GameID: game.ID, Locale: l.Locale,
				Name: l.Name, Summary: l.Summary, Description: l.Description, TextSourceID: l.TextSourceID, TextObservationID: l.TextObservationID}); err != nil {
				return game, err
			}
		}
	}
	return q.UpdateGameDraft(ctx, dbgen.UpdateGameDraftParams{GameID: game.ID, EditSlug: ed.Slug})
}

func gameDraftText(in GameManagementEdit, slug string, old []dbgen.ManagementGameTextRow, candidates []GameSourceCandidate) (Editorial, []dbgen.ManagementGameTextRow, error) {
	ed := Editorial{Slug: in.Slug, Localizations: slices.Clone(in.Localizations)}
	adopted := make(map[string]GameSourceCandidate, len(in.TextAdoptions))
	for _, choice := range in.TextAdoptions {
		if _, exists := adopted[choice.Locale]; exists || (!choice.UseName && !choice.UseSummary) {
			return Editorial{}, nil, ErrInvalid
		}
		i := slices.IndexFunc(candidates, func(c GameSourceCandidate) bool {
			return c.matches(choice.Locale, "details", choice.SourceID, choice.ObservationID)
		})
		j := slices.IndexFunc(ed.Localizations, func(l Localization) bool { return l.Locale == choice.Locale })
		if i < 0 || j < 0 {
			return Editorial{}, nil, ErrInvalid
		}
		c := candidates[i]
		if choice.UseName {
			ed.Localizations[j].Name = c.Name
		}
		if choice.UseSummary {
			ed.Localizations[j].Summary = c.Summary
		}
		adopted[choice.Locale] = c
	}
	ed, err := normalizeEditorial(ed, slug)
	if err != nil {
		return Editorial{}, nil, err
	}
	slices.SortFunc(ed.Localizations, func(a, b Localization) int { return strings.Compare(a.Locale, b.Locale) })
	next := make([]dbgen.ManagementGameTextRow, 0, len(ed.Localizations))
	for _, l := range ed.Localizations {
		row := dbgen.ManagementGameTextRow{Locale: l.Locale, Name: l.Name, Summary: l.Summary, Description: l.Description}
		if c, ok := adopted[l.Locale]; ok {
			if c.Name == l.Name && c.Summary == l.Summary {
				row.TextSourceID, row.TextObservationID = &c.SourceID, &c.ObservationID
			}
		} else {
			for _, p := range old {
				if p.Locale == l.Locale && p.Name == l.Name && p.Summary == l.Summary {
					row.TextSourceID, row.TextObservationID = p.TextSourceID, p.TextObservationID
				}
			}
		}
		next = append(next, row)
	}
	return ed, next, nil
}

func (c GameSourceCandidate) matches(locale, section string, source, observation uuid.UUID) bool {
	return c.Locale == locale && c.Section == section && c.SourceID == source && c.ObservationID == observation
}
