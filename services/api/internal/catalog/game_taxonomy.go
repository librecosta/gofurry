package catalog

import (
	"context"
	"slices"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const gameFeatureTagLimit = 20
const gameGenreLimit = 22

type GameClassification struct {
	Primary   string   `json:"primary,omitempty"`
	Secondary string   `json:"secondary,omitempty"`
	Tags      []string `json:"tags,omitempty"`
}

type GameTaxonomyLabel struct {
	EditorialLabel
	Domain string `json:"domain"`
	Role   string `json:"role"`
}

type GameTaxonomyDomain struct {
	Code  string             `json:"code"`
	Zh    string             `json:"zh"`
	En    string             `json:"en"`
	Terms []GameTaxonomyTerm `json:"terms"`
}

type GameTaxonomyTerm struct {
	Code      string `json:"code"`
	Zh        string `json:"zh"`
	En        string `json:"en"`
	GameCount int64  `json:"game_count"`
}

func ValidEditorialCode(code string) bool { return len(code) <= 64 && slugPattern.MatchString(code) }

func normalizeGameClassification(ctx context.Context, q *dbgen.Queries, in *GameClassification) (*GameClassification, error) {
	if in == nil || in.Primary == "" && in.Secondary == "" && len(in.Tags) == 0 {
		return nil, nil
	}
	if len(in.Tags) > gameFeatureTagLimit {
		return nil, ErrInvalid
	}
	codes := slices.Clone(in.Tags)
	if in.Primary != "" {
		codes = append(codes, in.Primary)
	}
	if in.Secondary != "" {
		if in.Primary == "" {
			return nil, ErrInvalid
		}
		codes = append(codes, in.Secondary)
	}
	if slices.ContainsFunc(codes, func(code string) bool { return !ValidEditorialCode(code) }) {
		return nil, ErrInvalid
	}
	rows, err := q.GameTaxonomyTermDomains(ctx, codes)
	if err != nil {
		return nil, err
	}
	if len(rows) != len(codes) {
		return nil, ErrInvalid
	}
	for _, term := range rows {
		if (term.Domain == "genre") != (term.Code == in.Primary || term.Code == in.Secondary) {
			return nil, ErrInvalid
		}
	}
	tags := slices.Clone(in.Tags)
	slices.Sort(tags)
	return &GameClassification{Primary: in.Primary, Secondary: in.Secondary, Tags: tags}, nil
}

func GameTaxonomy(ctx context.Context, q *dbgen.Queries) ([]GameTaxonomyDomain, error) {
	rows, err := q.ListGameTaxonomy(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]GameTaxonomyDomain, 0, 10)
	for _, row := range rows {
		if len(out) == 0 || out[len(out)-1].Code != row.Domain {
			out = append(out, GameTaxonomyDomain{Code: row.Domain, Zh: row.DomainZh, En: row.DomainEn})
		}
		head := &out[len(out)-1]
		head.Terms = append(head.Terms, GameTaxonomyTerm{Code: row.Code, Zh: row.Zh, En: row.En, GameCount: row.GameCount})
	}
	return out, nil
}

func steamClassificationSuggestions(details SteamDetails) *GameClassification {
	var out GameClassification
	// Steam storefront genre identifiers. Indie and Free to Play have no genre equivalent.
	genres := map[string]string{"1": "action", "2": "strategy", "3": "rpg", "4": "casual", "9": "racing", "18": "sports", "25": "adventure", "28": "simulation"}
	for _, label := range details.Genres {
		code := genres[label.ID]
		if code == "" || code == out.Primary {
			continue
		}
		if out.Primary == "" {
			out.Primary = code
		} else {
			out.Secondary = code
			break
		}
	}
	// Storefront categories use the same identifiers across languages.
	play := map[string][]string{
		"2": {"single-player"}, "9": {"co-op"}, "24": {"local-multiplayer"},
		"36": {"pvp", "online-multiplayer"}, "37": {"pvp", "local-multiplayer"},
		"38": {"co-op", "online-multiplayer"}, "39": {"co-op", "local-multiplayer"}, "49": {"pvp"},
	}
	for _, label := range details.Categories {
		for _, code := range play[label.ID] {
			if !slices.Contains(out.Tags, code) {
				out.Tags = append(out.Tags, code)
			}
		}
	}
	if out.Primary == "" && len(out.Tags) == 0 {
		return nil
	}
	return &out
}
