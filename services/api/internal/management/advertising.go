package management

import (
	"context"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/advertising"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func (o *Operations) advertisingRoutes(g fiber.Router) {
	g = g.Group("/advertising")
	g.Get("/placements", func(c fiber.Ctx) error { return c.JSON(advertising.Placements()) })
	g.Get("/campaigns", func(c fiber.Ctx) error {
		args, err := search(c, "after")
		if err != nil {
			return err
		}
		var after uuid.UUID
		if raw := args.Get("after"); raw != "" {
			after, err = uuid.Parse(raw)
			if err != nil || after.String() != raw {
				return fiber.ErrBadRequest
			}
		}
		out, err := advertising.Campaigns(c.Context(), dbgen.New(o.Pool), after)
		if err != nil {
			return failure(err)
		}
		return c.JSON(out)
	})
	g.Get("/statistics", func(c fiber.Ctx) error {
		args, err := search(c, "from", "through", "region", "placement", "campaign")
		if err != nil {
			return err
		}
		out, err := advertising.Statistics(c.Context(), dbgen.New(o.Pool), args.Get("from"), args.Get("through"), args.Get("region"), args.Get("placement"), args.Get("campaign"))
		if err != nil {
			return failure(err)
		}
		return c.JSON(out)
	})
	g.Put("/campaigns", editOnly, func(c fiber.Ctx) error {
		var in advertising.Campaign
		if err := body(c, &in); err != nil {
			return err
		}
		out, err := o.Catalog.Manage(c.Context(), receipt(c, "advertising.save"), func(ctx context.Context, _ *catalog.Service, q *dbgen.Queries) (catalog.ManagementResult, error) {
			return advertising.SaveCampaign(ctx, q, in)
		})
		if err != nil {
			return failure(err)
		}
		return c.JSON(out)
	})
}
