package gallery

import (
	"context"
	json "encoding/json/v2"
	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"slices"
	"uuid"
)

type mutation = func(fiber.Ctx, context.Context, *dbgen.Queries, uuid.UUID) (any, error)

// Apply under the owner's lifecycle lock, including the confirmation of an
// upload granted before suspension. Read and withdrawal commands share POSTs.
func PermitWrite(next mutation) mutation {
	return func(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID) (any, error) {
		state, err := q.ProductAccess(ctx, dbgen.ProductAccessParams{Person: id, Product: "workspace"})
		if err != nil {
			return nil, err
		}
		if state == "active" || c.Method() == fiber.MethodDelete {
			return next(c, ctx, q, id)
		}
		var cmd struct {
			Action string `json:"action"`
		}
		if json.Unmarshal(c.Body(), &cmd) == nil {
			switch c.Route().Path {
			case "/api/v1/gallery/albums":
				if slices.Contains([]string{"list", "remove", "delete"}, cmd.Action) {
					return next(c, ctx, q, id)
				}
			case "/api/v1/gallery/shares":
				if slices.Contains([]string{"list", "items", "restrict", "pause", "revoke", "forget"}, cmd.Action) {
					return next(c, ctx, q, id)
				}
			case "/api/v1/gallery/images/lifecycle":
				if slices.Contains([]string{"trash", "unprotect", "destroy", "purge", "empty"}, cmd.Action) {
					return next(c, ctx, q, id)
				}
			case "/api/v1/gallery/images/batch":
				if cmd.Action == "delete" {
					return next(c, ctx, q, id)
				}
			}
		}
		return nil, fiber.NewError(403, "workspace_restricted")
	}
}
