package navigation

import (
	"context"
	json "encoding/json/v2"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type HomepageEditorial struct {
	FeaturedSites []Card                   `json:"featured_sites"`
	FeaturedGames []catalog.GameCard       `json:"featured_games"`
	ExploreSites  []catalog.EditorialLabel `json:"explore_sites"`
	ExploreGames  []catalog.EditorialLabel `json:"explore_games"`
}

func (s *Service) HomepageEditorial(ctx context.Context, locale string, market catalog.ChannelMarket) (HomepageEditorial, error) {
	if locale != "en" && locale != "zh" {
		return HomepageEditorial{}, catalog.ErrInvalid
	}
	return read(ctx, s.pool, func(ctx context.Context, q *dbgen.Queries) (HomepageEditorial, error) {
		layout, err := q.ReadHomepageEditorial(ctx)
		if err != nil {
			return HomepageEditorial{}, err
		}
		out := HomepageEditorial{FeaturedSites: []Card{}, ExploreSites: []catalog.EditorialLabel{}, ExploreGames: []catalog.EditorialLabel{}}
		rows, err := q.PublicHomepageSites(ctx, layout.FeaturedSites)
		if err != nil {
			return out, err
		}
		for _, row := range rows {
			var site cardProjection
			if err := json.Unmarshal(row, &site); err != nil {
				return out, err
			}
			out.FeaturedSites = append(out.FeaturedSites, s.project(site))
		}
		out.FeaturedGames, err = catalog.New(s.pool).WithAssets(s.assets).ReadHomepageGames(ctx, q, layout.FeaturedGames, locale, market)
		if err != nil {
			return out, err
		}
		for _, term := range catalog.HomepageSiteInterests(layout.SiteInterests) {
			name := term.EN
			if locale == "zh" {
				name = term.ZH
			}
			out.ExploreSites = append(out.ExploreSites, catalog.EditorialLabel{Code: term.Code, Name: name})
		}
		tags, err := q.PublicHomepageGameInterests(ctx, dbgen.PublicHomepageGameInterestsParams{Codes: layout.GameInterests, Locale: locale})
		if err != nil {
			return out, err
		}
		for _, row := range tags {
			var label catalog.EditorialLabel
			if err := json.Unmarshal(row, &label); err != nil {
				return out, err
			}
			out.ExploreGames = append(out.ExploreGames, label)
		}
		return out, nil
	})
}
