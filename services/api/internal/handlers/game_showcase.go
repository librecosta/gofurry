package handlers

import (
	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/showcase"
)

func GameShowcase(service showcase.Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		params, ok := gameProfileParams(c, "locale", "regions")
		market, valid := service.Market.WithRegions(params["regions"])
		if !ok || !valid {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		c.Set("Cache-Control", "no-store")
		slides, err := service.Composition(c.Context(), params["locale"])
		if err == nil {
			var cards []*catalog.GameCard
			for _, slide := range slides {
				if slide.Game != nil {
					cards = append(cards, slide.Game)
				}
			}
			err = service.Catalog.ReferencePrices(c.Context(), market, params["locale"], cards)
		}
		return catalogResponse(c, slides, err)
	}
}
