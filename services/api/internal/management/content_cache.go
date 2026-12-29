package management

import (
	"context"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

type contentInvalidation struct {
	Scope string `json:"scope"`
}

func (o *Operations) contentCache(g fiber.Router) {
	g.Get("/content-cache", func(c fiber.Ctx) error {
		if o.Content == nil || o.Pool == nil {
			return fiber.ErrServiceUnavailable
		}
		ctx, cancel := context.WithTimeout(c.Context(), 2*time.Second)
		defer cancel()
		rows, err := dbgen.New(o.Pool).MainContentVersions(ctx)
		if err != nil {
			return failure(err)
		}
		return c.JSON(fiber.Map{"scopes": rows, "stats": o.Content.Stats(), "enabled": o.Content.Enabled()})
	})
	g.Post("/content-cache/invalidate", editOnly, writeOperation(o, "cache.invalidate",
		func(ctx context.Context, _ *catalog.Service, q *dbgen.Queries, _ string, input contentInvalidation, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
			if !maincache.ValidScope(input.Scope) {
				return catalog.ManagementResult{}, catalog.ErrInvalid
			}
			return catalog.ManagementResult{Target: input.Scope}, q.InvalidateMainContent(ctx, input.Scope)
		}))
}
