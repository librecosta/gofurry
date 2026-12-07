package handlers

import (
	"context"
	"errors"
	"strconv"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
)

func CatalogDetail[T any](read func(context.Context, string) (T, error)) fiber.Handler {
	return func(c fiber.Ctx) error {
		result, err := read(c.Context(), c.Params("publicID"))
		return catalogResponse(c, result, err)
	}
}

func SiteDetail(service *catalog.Service, discovery *navigation.Service, yearbooks *yearbook.Service, interactionsEnabled bool) fiber.Handler {
	return func(c fiber.Ctx) error {
		id := c.Params("publicID")
		if c.Query("profile") == "1" {
			result, err := discovery.Profile(c.Context(), service, yearbooks, id)
			if err == nil && interactionsEnabled && result.Reviewed {
				c.Set("X-GoFurry-Interactions", "enabled")
			}
			return navigationResponse(c, result, err)
		}
		result, err := service.PublishedSite(c.Context(), id)
		if err == nil && interactionsEnabled && result.Reviewed {
			c.Set("X-GoFurry-Interactions", "enabled")
		}
		return navigationResponse(c, result, err)
	}
}

func CatalogPage(read func(context.Context, string, int32) (catalog.Page, error), sensitive bool) fiber.Handler {
	return func(c fiber.Ctx) error {
		limit := int64(20)
		var after string
		var invalid bool
		seen := map[string]bool{}
		c.Request().URI().QueryArgs().VisitAll(func(key, value []byte) {
			name := string(key)
			if seen[name] || len(value) == 0 {
				invalid = true
				return
			}
			seen[name] = true
			switch name {
			case "after":
				after = string(value)
			case "limit":
				parsed, err := strconv.ParseInt(string(value), 10, 32)
				invalid = invalid || err != nil
				limit = parsed
			default:
				invalid = true
			}
		})
		if invalid {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		result, err := read(c.Context(), after, int32(limit))
		if sensitive {
			return navigationResponse(c, result, err)
		}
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
