package handlers

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
)

func Yearbooks(service *yearbook.Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		id := strings.Clone(c.Params("publicID"))
		years, err := maincache.Read(c.Context(), maincache.Policy{Scope: maincache.SitesYearbook, Name: "years", TTL: 6 * time.Hour}, id, func(ctx context.Context) ([]yearbook.Edition, error) { return service.Years(ctx, id) })
		return yearbookResponse(c, struct {
			Years []yearbook.Edition `json:"years"`
		}{years}, err)
	}
}

func Yearbook(service *yearbook.Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		year, err := yearbook.ParseYear(c.Params("year"))
		if err != nil {
			return yearbookResponse(c, nil, yearbook.ErrMissing)
		}
		id := strings.Clone(c.Params("publicID"))
		doc, err := maincache.Read(c.Context(), maincache.Policy{Scope: maincache.SitesYearbook, Name: "site", TTL: editionTTL(year)}, []any{id, year}, func(ctx context.Context) (yearbook.PublicDocument, error) { return service.Public(ctx, id, year) })
		return yearbookResponse(c, doc, err)
	}
}

func yearbookResponse(c fiber.Ctx, result any, err error) error {
	if errors.Is(err, yearbook.ErrMissing) {
		err = catalog.ErrNotFound
	}
	return navigationResponse(c, result, err)
}
