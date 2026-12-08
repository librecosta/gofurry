package handlers

import (
	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/showcase"
)

func GameShowcase(service showcase.Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		params, ok := gameProfileParams(c, "locale")
		if !ok {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		c.Set("Cache-Control", "no-store")
		slides, err := service.Composition(c.Context(), params["locale"])
		return catalogResponse(c, slides, err)
	}
}
