package navigation

import (
	"context"
	json "encoding/json/v2"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

type HomepageEditorial struct {
	Recent        []dbgen.HomepageRecentRow `json:"recent"`
	FeaturedSites []Card                    `json:"featured_sites"`
	Trending      []Card                    `json:"trending"`
	Random        []Card                    `json:"random"`
	Games         catalog.GameChannel       `json:"games"`
}

func (s *Service) HomepageEditorial(ctx context.Context, locale string, market catalog.ChannelMarket) (HomepageEditorial, error) {
	if locale != "en" && locale != "zh" {
		return HomepageEditorial{}, catalog.ErrInvalid
	}
	now := s.now().UTC()
	out, err := maincache.Read(ctx, maincache.Policy{Scope: maincache.Home, Name: "discovery-v5", TTL: maincache.Prices}, []any{market, locale, now.Format(time.DateOnly)}, func(ctx context.Context) (HomepageEditorial, error) {
		maincache.LimitExpiry(ctx, now.Truncate(24*time.Hour).Add(24*time.Hour))
		return read(ctx, s.pool, func(ctx context.Context, q *dbgen.Queries) (HomepageEditorial, error) {
			layout, err := q.ReadHomepageEditorial(ctx)
			if err != nil {
				return HomepageEditorial{}, err
			}
			out := HomepageEditorial{FeaturedSites: []Card{}, Trending: []Card{}}
			rows, err := q.PublicHomepageSites(ctx, layout.FeaturedSites)
			if err != nil {
				return out, err
			}
			for _, row := range rows {
				var site cardProjection
				if err := json.Unmarshal(row, &site); err != nil {
					return out, err
				}
				out.FeaturedSites = append(out.FeaturedSites, s.homepageSite(site, locale, true))
			}
			out.Recent, err = q.HomepageRecent(ctx, locale)
			if err != nil {
				return out, err
			}
			heat, err := heatState(ctx, q, now)
			if err != nil {
				return out, err
			}
			if heat.Status == "ready" {
				maincache.LimitExpiry(ctx, heat.ComputedAt.Add(2*time.Hour))
				ranking, err := q.NavigationHome(ctx, dbgen.NavigationHomeParams{Homepage: true, UseHeat: true})
				if err != nil {
					return out, err
				}
				for _, row := range ranking {
					var site cardProjection
					if err := json.Unmarshal(row.Item, &site); err != nil {
						return out, err
					}
					out.Trending = append(out.Trending, s.homepageSite(site, locale, false))
				}
			}
			out.Games, err = catalog.New(s.pool).WithAssets(s.assets).ReadDiscovery(ctx, q, market, locale, append([]string{}, layout.FeaturedGames...))
			return out, err
		})
	})
	if err != nil {
		return HomepageEditorial{}, err
	}
	// Random discovery remains per visit, outside the shared content cache.
	var avoid []string
	for _, group := range [][]Card{out.FeaturedSites, out.Trending} {
		for _, site := range group {
			avoid = append(avoid, site.PublicID)
		}
	}
	out.Random, err = read(ctx, s.pool, func(ctx context.Context, q *dbgen.Queries) ([]Card, error) {
		return s.randomSites(ctx, q, []string{}, avoid)
	})
	return out, err
}

func (s *Service) homepageSite(site cardProjection, locale string, featured bool) Card {
	card := s.project(site)
	for _, text := range card.Localizations {
		if text.Locale == locale {
			card.Localizations = []catalog.Localization{text}
			break
		}
	}
	if !featured {
		for i := range card.Localizations {
			card.Localizations[i].Summary = ""
		}
	}
	return card
}
