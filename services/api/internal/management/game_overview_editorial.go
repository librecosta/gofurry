package management

import (
	"context"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func (o *Operations) gameOverviewEditorial(g fiber.Router) {
	const path = "/games/overview/editorial"
	g.Get(path, func(c fiber.Ctx) error {
		result, err := o.Catalog.ManagementGameOverviewEditorial(c.Context())
		if err != nil {
			return failure(err)
		}
		return c.JSON(result)
	})
	g.Put(path, editOnly, writeOperation(o, "game.overview.editorial", func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, _ string, in catalog.GameOverviewEditorialEdit, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
		return s.SaveGameOverviewEditorial(ctx, in)
	}))
}
