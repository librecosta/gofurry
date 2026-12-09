package handlers

import (
	"strconv"
	"strings"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
)

func GameChannel(service *catalog.Service, market catalog.ChannelMarket, view string) fiber.Handler {
	return func(c fiber.Ctx) error {
		var filters catalog.ChannelCriteria
		collection := view == "collections" || view == "members"
		if collection {
			filters.ContentMode = market.CollectionContentMode(c.Get("X-GoFurry-Content-Mode"))
			c.Set("X-GoFurry-Content-Mode", filters.ContentMode)
			if market.Region == "INTL" {
				c.Vary("X-GoFurry-Content-Mode")
			}
		}
		filters.Locale = "zh"
		if market.Region == "INTL" {
			filters.Locale = "en"
		}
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
		if invalid {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		ctx := c.Context()
		switch view {
		case "home":
			data, err := service.GameHome(ctx, market, filters.Locale)
			return catalogResponse(c, data, err)
		case "directory":
			data, err := service.GameDirectory(ctx, market, filters)
			return catalogResponse(c, data, err)
		case "collections":
			data, err := service.GameCollections(ctx, market, filters)
			return collectionResponse(c, filters.ContentMode, data, err)
		default:
			data, err := service.PublicGameCollection(ctx, market, c.Params("publicID"), filters)
			return collectionResponse(c, filters.ContentMode, data, err)
		}
	}
}

func collectionResponse(c fiber.Ctx, mode string, result any, err error) error {
	if mode == "NSFW" && err == nil {
		c.Set("Cache-Control", "private, no-store")
		return c.JSON(result)
	}
	return catalogResponse(c, result, err)
}

func RandomGame(service *catalog.Service, market catalog.ChannelMarket) fiber.Handler {
	return func(c fiber.Ctx) error {
		args, ok := gameProfileParams(c, "locale", "exclude")
		if !ok {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		data, err := service.RandomGame(c.Context(), market, profileLocale(market, args["locale"]), args["exclude"])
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
		f := catalog.GameRankingFilter{Locale: profileLocale(market, args["locale"]), Sort: args["sort"], Market: args["market"], After: args["after"]}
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
		if players {
			data, err := service.PlayerRankings(c.Context(), market, f)
			return catalogResponse(c, data, err)
		}
		data, err := service.MarketRankings(c.Context(), market, f)
		return catalogResponse(c, data, err)
	}
}
