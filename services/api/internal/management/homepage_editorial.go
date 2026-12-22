package management

import (
	"context"
	"strings"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func (o *Operations) homepageEditorial(g fiber.Router) {
	const path = "/homepage/editorial"
	g.Get(path+"/preview", func(c fiber.Ctx) error {
		args, err := search(c, "kind", "ids")
		if err != nil {
			return err
		}
		result, err := o.Catalog.PreviewEditorial(c.Context(), args.Get("kind"), strings.Split(args.Get("ids"), ","))
		if err != nil {
			return failure(err)
		}
		return c.JSON(result)
	})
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
