package management

import (
	"context"
	"strconv"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func (o *Operations) gameShowcase(g fiber.Router) {
	const path = "/games/showcase"
	g.Get(path+"/composition", func(c fiber.Ctx) error {
		args, err := search(c, "locale")
		if err != nil {
			return err
		}
		items, err := o.Showcase.Composition(c.Context(), args.Get("locale"))
		if err != nil {
			return failure(err)
		}
		return c.JSON(items)
	})
	g.Get(path+"/candidates", func(c fiber.Ctx) error {
		args, err := search(c, "locale", "pool", "q", "candidate", "page")
		if err != nil {
			return err
		}
		page, err := showcasePage(args.Get("page"))
		if err != nil {
			return err
		}
		market := catalog.ChannelMarket{Region: o.Region, Egress: o.Egress}
		items, err := o.Catalog.ShowcaseCandidates(c.Context(), market, args.Get("locale"), args.Get("pool"), args.Get("q"), args.Get("candidate"), page)
		if err != nil {
			return failure(err)
		}
		return c.JSON(items)
	})
	g.Get(path+"/recommendations", func(c fiber.Ctx) error {
		args, err := search(c, "locale", "page")
		if err != nil {
			return err
		}
		page, err := showcasePage(args.Get("page"))
		if err != nil {
			return err
		}
		items, err := o.Catalog.ShowcaseRecommendations(c.Context(), args.Get("locale"), page)
		if err != nil {
			return failure(err)
		}
		return c.JSON(items)
	})
	type eligibility struct {
		Enabled bool `json:"enabled"`
	}
	g.Patch(path+"/eligibility/:id", editOnly, writeOperation(o, "game.showcase.eligibility",
		func(ctx context.Context, _ *catalog.Service, q *dbgen.Queries, id string, in eligibility, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
			return catalog.SaveShowcaseEligibility(ctx, q, id, in.Enabled)
		}))
	g.Patch(path+"/recommendations/:id", editOnly, writeOperation(o, "game.showcase.save",
		func(ctx context.Context, _ *catalog.Service, q *dbgen.Queries, id string, in catalog.ShowcaseRecommendationEdit, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
			return catalog.SaveShowcaseRecommendation(ctx, q, id, in)
		}))
	type removal struct {
		Revision int64 `json:"revision"`
	}
	g.Delete(path+"/recommendations/:id", editOnly, writeOperation(o, "game.showcase.remove",
		func(ctx context.Context, _ *catalog.Service, q *dbgen.Queries, id string, in removal, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
			return catalog.RemoveShowcaseRecommendation(ctx, q, id, in.Revision)
		}))
}

func showcasePage(raw string) (int32, error) {
	if raw == "" {
		return 1, nil
	}
	n, err := strconv.ParseInt(raw, 10, 32)
	if err != nil || n < 1 || n > 10000 {
		return 0, fiber.ErrBadRequest
	}
	return int32(n), nil
}
