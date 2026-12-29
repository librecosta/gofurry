package handlers

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
)

func SiteDetail(service *catalog.Service, discovery *navigation.Service, yearbooks *yearbook.Service, interactionsEnabled bool) fiber.Handler {
	return func(c fiber.Ctx) error {
		id := strings.Clone(c.Params("publicID"))
		result, err := discovery.Profile(c.Context(), service, yearbooks, id)
		if err == nil && interactionsEnabled && !result.Restricted {
			c.Set("X-GoFurry-Interactions", "enabled")
		}
		return navigationResponse(c, result, err)
	}
}

func Sitemap(service *catalog.Service, market catalog.ChannelMarket) fiber.Handler {
	return func(c fiber.Ctx) error {
		result, err := service.Sitemap(c.Context(), market)
		return catalogResponse(c, result, err)
	}
}

func catalogResponse(c fiber.Ctx, result any, err error) error {
	if err == nil {
		c.Set("Cache-Control", "public, max-age=0, must-revalidate")
		return c.JSON(result)
	}
	c.Set("Cache-Control", "no-store")
	switch {
	case errors.Is(err, catalog.ErrNotFound):
		return fiber.ErrNotFound
	case errors.Is(err, catalog.ErrInvalid):
		return fiber.ErrBadRequest
	default:
		return fiber.ErrServiceUnavailable
	}
}

func Announcements(service *catalog.Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		slug, page := strings.Clone(c.Query("slug")), fiber.Query[int](c, "page", 1)
		ttl := 2 * time.Hour
		if page > 10 || page < 1 {
			ttl = 0
		}
		return publicJSON(c, maincache.Home, "announcements", ttl, []any{slug, page}, func(ctx context.Context) (any, error) { return service.Announcements(ctx, slug, page) })
	}
}
