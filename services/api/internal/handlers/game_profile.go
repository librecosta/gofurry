package handlers

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

func gameProfileParams(c fiber.Ctx, names ...string) (map[string]string, bool) {
	params := make(map[string]string, len(names))
	valid := true
	c.Request().URI().QueryArgs().VisitAll(func(key, value []byte) {
		if _, exists := params[string(key)]; exists || len(value) == 0 || len(value) > 512 {
			valid = false
			return
		}
		for _, name := range names {
			if name == string(key) {
				params[name] = string(value)
				return
			}
		}
		valid = false
	})
	return params, valid
}

func profileLocale(value string) string {
	if value != "" {
		return value
	}
	return "en"
}

func GameProfile(service *catalog.Service, market catalog.ChannelMarket) fiber.Handler {
	return func(c fiber.Ctx) error {
		params, valid := gameProfileParams(c, "locale")
		if !valid {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		id := strings.Clone(c.Params("publicID"))
		return publicJSON(c, maincache.Games, "profile", maincache.Prices, []any{market, id, params}, func(ctx context.Context) (any, error) {
			return service.PublicGameProfile(ctx, market, id, profileLocale(params["locale"]))
		})
	}
}

func GameGallery(service *catalog.Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		params, ok := gameProfileParams(c, "locale", "after")
		if !ok {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		id := strings.Clone(c.Params("publicID"))
		data, err := maincache.Read(c.Context(), maincache.Policy{Scope: maincache.Games, Name: "gallery", TTL: firstPage(params["after"], 2*time.Hour)}, []any{id, profileLocale(params["locale"])}, func(ctx context.Context) (*catalog.PublicGameGallery, error) {
			return service.PublicGameGallery(ctx, id, profileLocale(params["locale"]), params["after"])
		})
		if errors.Is(err, catalog.ErrConflict) {
			c.Set("Cache-Control", "no-store")
			return fiber.ErrConflict
		}
		return catalogResponse(c, data, err)
	}
}

func GameProfileSecondary(service *catalog.Service, market catalog.ChannelMarket, news bool) fiber.Handler {
	return func(c fiber.Ctx) error {
		id := strings.Clone(c.Params("publicID"))
		if news {
			params, valid := gameProfileParams(c, "app_id", "after", "locale")
			if !valid {
				return catalogResponse(c, nil, catalog.ErrInvalid)
			}

			return publicJSON(c, maincache.Games, "news", firstPage(params["after"], 30*time.Minute), []any{market, id, params}, func(ctx context.Context) (any, error) {
				return service.PublicGameNews(ctx, market, id, params["app_id"], params["after"], params["locale"])
			})
		}
		params, valid := gameProfileParams(c, "app_id", "country", "locale", "range")
		days := 30
		if v := params["range"]; v != "" {
			n, err := strconv.ParseInt(v, 10, 16)
			valid = valid && err == nil && strconv.FormatInt(n, 10) == v
			days = int(n)
		}
		if !valid {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}

		return publicJSON(c, maincache.Games, "insights", maincache.Prices, []any{market, id, params}, func(ctx context.Context) (any, error) {
			return service.PublicGameInsights(ctx, market, id, params["app_id"], params["country"], profileLocale(params["locale"]), int32(days))
		})
	}
}
