package management

import (
	"context"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func (o *Operations) homepageEditorial(g fiber.Router) {
	const path = "/homepage/editorial"
	g.Get(path, func(c fiber.Ctx) error {
		result, err := o.Catalog.ManagementHomepageEditorial(c.Context())
		if err != nil {
			return failure(err)
		}
		return c.JSON(result)
	})
	g.Put(path, editOnly, writeOperation(o, "homepage.editorial", func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, _ string, in catalog.HomepageEditorialEdit, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
		return s.SaveHomepageEditorial(ctx, in)
	}))
}
