package handlers

import (
	"context"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

func GameChannel(service *catalog.Service, defaultMarket catalog.ChannelMarket, view string) fiber.Handler {
	return func(c fiber.Ctx) error {
		var filters catalog.ChannelCriteria
		market := defaultMarket
		filters.Locale = "en"
		seen := map[string]bool{}
		invalid := false
		c.Request().URI().QueryArgs().VisitAll(func(rawKey, rawValue []byte) {
			key, value := string(rawKey), string(rawValue)
			if seen[key] || value == "" || len(value) > 2048 {
				invalid = true
				return
			}
			seen[key] = true
			switch {
			case key == "regions" && view != "collections":
				var ok bool
				market, ok = market.WithRegions(value)
				invalid = invalid || !ok
			case key == "locale":
				filters.Locale = value
			case key == "after" && view != "home":
				filters.After = value
			case key == "limit" && view != "home":
				n, err := strconv.ParseInt(value, 10, 32)
				invalid = invalid || err != nil || n < 1 || n > 48
				filters.Limit = int32(n)
			case key == "q" && (view == "directory" || view == "collections"):
				filters.Keyword = value
			case key == "genre" && view == "directory":
				filters.Genres = strings.Split(value, ",")
			case key == "tags_all" && view == "directory":
				filters.TagsAll = strings.Split(value, ",")
			case key == "tags_exclude" && view == "directory":
				filters.TagsExclude = strings.Split(value, ",")
			case key == "rating" && view == "directory":
				filters.Rating = value
			case key == "tags" && view == "directory":
				filters.Terms = strings.Split(value, ",")
			case key == "language" && view == "directory":
				filters.Languages = strings.Split(value, ",")
			case key == "market" && view == "directory":
				filters.Market = value
			case key == "released_from" && view == "directory":
				filters.ReleasedFrom = value
			case key == "released_to" && view == "directory":
				filters.ReleasedTo = value
			case key == "playable_from" && view == "directory":
				filters.PlayableFrom = value
			case key == "playable_to" && view == "directory":
				filters.PlayableTo = value
			case key == "planned_from" && view == "directory":
				filters.PlannedFrom = value
			case key == "planned_to" && view == "directory":
				filters.PlannedTo = value
			case (key == "min_price" || key == "max_price") && view == "directory":
				n, err := strconv.ParseInt(value, 10, 64)
				invalid = invalid || err != nil || n < 0
				if key == "min_price" {
					filters.MinPrice = &n
				} else {
					filters.MaxPrice = &n
				}
			case key == "tag" && view == "directory":
				filters.Tag = value
			case key == "store" && view == "directory":
				filters.Store = value
			case key == "system" && view == "directory":
				filters.System = value
			case key == "phase" && view == "directory":
				filters.Phase = value
			case key == "price" && view == "directory":
				filters.Price = value
			case key == "sort" && (view == "directory" || view == "collections"), key == "view" && view == "members":
				filters.Sort = value
			default:
				invalid = true
			}
		})
		if invalid || view == "directory" && filters.NormalizeTags() != nil {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		ttl := gameChannelTTL(view, filters)
		for _, values := range [][]string{filters.Genres, filters.Terms, filters.Languages} {
			slices.Sort(values)
		}
		id := strings.Clone(c.Params("publicID"))
		params := []any{market, filters, id, time.Now().UTC().Format(time.DateOnly)}
		if view == "home" {
			// Do not serve the previous lane sizes or retired resource links after rollout.
			params = append(params, "discovery-v2")
		}
		return publicJSON(c, maincache.Games, "games-"+view, ttl, params, func(ctx context.Context) (any, error) {
			switch view {
			case "home":
				return service.GameHome(ctx, market, filters.Locale)
			case "directory":
				return service.GameDirectory(ctx, market, filters)
			case "collections":
				return service.GameCollections(ctx, market, filters)
			default:
				return service.PublicGameCollection(ctx, market, id, filters)
			}
		})
	}
}

func gameChannelTTL(view string, f catalog.ChannelCriteria) time.Duration {
	if len(f.Genres)+len(f.Terms)+len(f.TagsAll)+len(f.TagsExclude) > 2 || f.Keyword != "" || f.After != "" || f.MinPrice != nil || f.MaxPrice != nil ||
		f.ReleasedFrom != "" || f.ReleasedTo != "" || f.PlayableFrom != "" || f.PlayableTo != "" || f.PlannedFrom != "" || f.PlannedTo != "" {
		return 0
	}
	if view == "collections" {
		return 2 * time.Hour
	}
	if view == "directory" && (f.Sort != "" && f.Sort != "added_desc" || len(f.Genres)+len(f.Terms)+len(f.TagsAll)+len(f.TagsExclude)+len(f.Languages) > 0 || f.Rating != "" ||
		f.Store != "" || f.System != "" || f.Phase != "" || f.Price != "" || f.Tag != "") {
		return 10 * time.Minute
	}
	return maincache.Prices
}

func RandomGame(service *catalog.Service, market catalog.ChannelMarket) fiber.Handler {
	return func(c fiber.Ctx) error {
		args, ok := gameProfileParams(c, "locale", "exclude", "regions")
		market, valid := market.WithRegions(args["regions"])
		ok = ok && valid
		if !ok {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		data, err := service.RandomGame(c.Context(), market, profileLocale(args["locale"]), args["exclude"])
		return navigationResponse(c, data, err)
	}
}

func GameRankings(service *catalog.Service, market catalog.ChannelMarket, players bool) fiber.Handler {
	return func(c fiber.Ctx) error {
		keys := []string{"locale", "sort", "limit", "after"}
		if !players {
			keys = append(keys, "market", "budget")
		}
		args, ok := gameProfileParams(c, keys...)
		if !ok {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		f := catalog.GameRankingFilter{Locale: profileLocale(args["locale"]), Sort: args["sort"], Market: args["market"], After: args["after"]}
		if raw := args["limit"]; raw != "" {
			n, err := strconv.ParseInt(raw, 10, 32)
			if err != nil || n < 1 || n > 100 {
				return catalogResponse(c, nil, catalog.ErrInvalid)
			}
			f.Limit = int32(n)
		}
		if raw := args["budget"]; raw != "" {
			n, err := strconv.ParseInt(raw, 10, 64)
			if err != nil || n <= 0 {
				return catalogResponse(c, nil, catalog.ErrInvalid)
			}
			f.Budget = n
		}
		ttl := firstPage(f.After, maincache.Prices)
		if f.Budget != 0 {
			ttl = 0
		}
		return publicJSON(c, maincache.Games, "rankings", ttl, []any{market, players, f}, func(ctx context.Context) (any, error) {
			if players {
				return service.PlayerRankings(ctx, market, f)
			}
			return service.MarketRankings(ctx, market, f)
		})
	}
}

func GameChart(service *catalog.Service, defaults catalog.ChannelMarket) fiber.Handler {
	return func(c fiber.Ctx) error {
		args, ok := gameProfileParams(c, "locale", "view", "q", "page", "regions")
		market, valid := defaults.WithRegions(args["regions"])
		if !ok || !valid {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		page := 1
		if raw := args["page"]; raw != "" {
			n, err := strconv.Atoi(raw)
			if err != nil || n < 1 {
				return catalogResponse(c, nil, catalog.ErrInvalid)
			}
			page = n
		}
		locale, view, query := profileLocale(args["locale"]), args["view"], args["q"]
		at := time.Now().UTC()
		ttl := maincache.Prices
		if view == "rising" {
			ttl = 24 * time.Hour
		}
		if page != 1 || query != "" {
			ttl = 0
		}
		// The overview takes its ten rows from the same cached first page.
		return publicJSON(c, maincache.Games, "charts", ttl, []any{market, locale, view, at.Format(time.DateOnly)}, func(ctx context.Context) (any, error) {
			return service.GameChart(ctx, market, locale, view, query, page, at)
		})
	}
}
