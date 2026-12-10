package management

import (
	"context"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func (o *Operations) gameEvents(g fiber.Router) {
	const path = "/games/events"
	g.Get(path, func(c fiber.Ctx) error {
		p, err := search(c, "q", "category", "status", "after")
		if err != nil {
			return err
		}
		out, err := o.Catalog.ListGameEvents(c.Context(), p.Get("q"), p.Get("category"), p.Get("status"), p.Get("after"))
		if err != nil {
			return failure(err)
		}
		return c.JSON(out)
	})
	g.Get(path+"/:id", readOperation(o.Catalog.ReadGameEvent))
	save := func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, id string, in catalog.GameEventEdit, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
		return s.SaveGameEvent(ctx, id, in)
	}
	g.Post(path, editOnly, writeOperation(o, "event.create", save))
	g.Patch(path+"/:id", editOnly, writeOperation(o, "event.edit", save))
	for _, action := range []string{"publish", "unpublish", "archive", "restore_draft", "cancel", "resume"} {
		g.Post(path+"/:id/"+action, editOnly, writeOperation(o, "event."+action,
			func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, id string, in revisionOnly, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
				return s.ChangeGameEvent(ctx, id, action, in.Revision)
			}))
	}
}
