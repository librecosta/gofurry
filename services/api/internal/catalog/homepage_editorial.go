package catalog

import (
	"context"
	json "encoding/json/v2"
	"slices"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type HomepageEditorialEdit struct {
	Revision      int64    `json:"revision"`
	FeaturedSites []string `json:"featured_sites"`
	FeaturedGames []string `json:"featured_games"`
	SiteInterests []string `json:"site_interests"`
	GameInterests []string `json:"game_interests"`
}

type ManagedEditorialEntity struct {
	Summary
	Status          string `json:"status"`
	Public          bool   `json:"public"`
	OperatingStatus string `json:"operating_status,omitempty"`
}

type HomepageEditorialInterest struct {
	Code          string         `json:"code"`
	Category      string         `json:"category"`
	Localizations []Localization `json:"localizations"`
	Public        bool           `json:"public"`
}

type ManagedHomepageEditorial struct {
	Revision      int64                       `json:"revision"`
	FeaturedSites []ManagedEditorialEntity    `json:"featured_sites"`
	FeaturedGames []ManagedEditorialEntity    `json:"featured_games"`
	SiteInterests []NavigationTerm            `json:"site_interests"`
	GameInterests []HomepageEditorialInterest `json:"game_interests"`
}

func (s *Service) ManagementHomepageEditorial(ctx context.Context) (ManagedHomepageEditorial, error) {
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagedHomepageEditorial, error) {
		row, err := q.ReadHomepageEditorial(ctx)
		if err != nil {
			return ManagedHomepageEditorial{}, err
		}
		out := ManagedHomepageEditorial{
			Revision: row.Revision, FeaturedSites: []ManagedEditorialEntity{}, FeaturedGames: []ManagedEditorialEntity{},
			SiteInterests: HomepageSiteInterests(row.SiteInterests), GameInterests: []HomepageEditorialInterest{},
		}
		entities, err := q.ManagedHomepageEntities(ctx, dbgen.ManagedHomepageEntitiesParams{SiteIds: row.FeaturedSites, GameIds: row.FeaturedGames})
		if err != nil {
			return out, err
		}
		for _, entity := range entities {
			copy, err := summary(entity.PublicID, entity.Slug, entity.Localizations)
			if err != nil {
				return out, err
			}
			item := ManagedEditorialEntity{Summary: copy, Status: entity.Status, Public: entity.Public, OperatingStatus: entity.OperatingStatus}
			if entity.Kind == "site" {
				out.FeaturedSites = append(out.FeaturedSites, item)
			} else {
				out.FeaturedGames = append(out.FeaturedGames, item)
			}
		}
		tags, err := q.ManagedHomepageGameInterests(ctx, row.GameInterests)
		if err != nil {
			return out, err
		}
		for _, tag := range tags {
			item := HomepageEditorialInterest{Code: tag.Code, Category: tag.Category, Public: tag.Public}
			if err := json.Unmarshal(tag.Localizations, &item.Localizations); err != nil {
				return out, err
			}
			out.GameInterests = append(out.GameInterests, item)
		}
		return out, nil
	})
}

func (s *Service) SaveHomepageEditorial(ctx context.Context, in HomepageEditorialEdit) (ManagementResult, error) {
	_, sitesOK := navigationCodes(in.FeaturedSites, 6, ValidPublicID)
	_, gamesOK := navigationCodes(in.FeaturedGames, 6, ValidPublicID)
	_, categoriesOK := navigationCodes(in.SiteInterests, len(categories), NavigationCategory)
	_, tagsOK := navigationCodes(in.GameInterests, len(in.GameInterests), ValidEditorialCode)
	if !sitesOK || !gamesOK || !categoriesOK || !tagsOK || in.Revision < 1 ||
		in.FeaturedSites == nil || in.FeaturedGames == nil || in.SiteInterests == nil || in.GameInterests == nil {
		return ManagementResult{}, ErrInvalid
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		row, err := q.LockHomepageEditorial(ctx)
		if err != nil {
			return ManagementResult{}, err
		}
		if in.Revision != row.Revision {
			return ManagementResult{}, ErrConflict
		}
		entities, err := q.ManagedHomepageEntities(ctx, dbgen.ManagedHomepageEntitiesParams{SiteIds: in.FeaturedSites, GameIds: in.FeaturedGames})
		if err != nil {
			return ManagementResult{}, err
		}
		if len(entities) != len(in.FeaturedSites)+len(in.FeaturedGames) {
			return ManagementResult{}, ErrInvalid
		}
		tags, err := q.ManagedHomepageGameInterests(ctx, in.GameInterests)
		if err != nil {
			return ManagementResult{}, err
		}
		if len(tags) != len(in.GameInterests) || slices.ContainsFunc(tags, func(tag dbgen.ManagedHomepageGameInterestsRow) bool {
			return !tag.Public && !slices.Contains(row.GameInterests, tag.Code)
		}) {
			return ManagementResult{}, ErrInvalid
		}
		revision, err := q.SaveHomepageEditorial(ctx, dbgen.SaveHomepageEditorialParams{
			FeaturedSites: in.FeaturedSites, FeaturedGames: in.FeaturedGames, SiteInterests: in.SiteInterests, GameInterests: in.GameInterests,
		})
		return ManagementResult{Target: "homepage", Revision: revision}, err
	})
}

func HomepageSiteInterests(codes []string) []NavigationTerm {
	out := make([]NavigationTerm, 0, len(codes))
	for _, code := range codes {
		if i := slices.IndexFunc(categories[:], func(term NavigationTerm) bool { return term.Code == code }); i >= 0 {
			out = append(out, categories[i])
		}
	}
	return out
}

// ReadHomepageGames uses the caller's snapshot so all four homepage lists share a revision.
func ReadHomepageGames(ctx context.Context, q *dbgen.Queries, ids []string, locale string) ([]GameCardSummary, error) {
	rows, err := q.PublicHomepageGames(ctx, dbgen.PublicHomepageGamesParams{PublicIds: ids, Locale: locale})
	if err != nil {
		return nil, err
	}
	out := make([]GameCardSummary, 0, len(rows))
	for _, row := range rows {
		var card GameCardSummary
		if json.Unmarshal(row, &card) != nil || !card.valid() {
			return nil, ErrUnavailable
		}
		out = append(out, card)
	}
	return out, nil
}
