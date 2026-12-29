package gallery

import (
	"context"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/requestid"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const protectedLimit int64 = 2_000_000_000

// WithUser serializes both the capacity snapshot and the recursive set update.
// Folder membership is resolved at this instant; no flag is left on folders.
func (u *Uploader) Protect(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, unavailable
	}
	var req struct {
		Expected map[string]time.Time `json:"expected_updated_at"`
		Images   []uuid.UUID          `json:"image_ids"`
		Folders  []uuid.UUID          `json:"folder_ids"`
		Enable   *bool                `json:"protected"`
	}
	if !decodeBody(c, &req, 24576) || req.Enable == nil || len(req.Images)+len(req.Folders) == 0 ||
		len(req.Images)+len(req.Folders) > maxBatch || !uniqueIDs(req.Images) || !uniqueIDs(req.Folders) {
		return nil, invalid
	}
	if req.Expected != nil {
		if err := u.checkTargets(ctx, q, user, req.Images, req.Expected); err != nil {
			return nil, err
		}
	}
	usage, err := q.ProtectedUsage(ctx, user)
	if err != nil {
		return nil, err
	}
	outcome, err := q.ChangeProtection(ctx, dbgen.ChangeProtectionParams{
		Owner: user, Environment: u.environment, Images: append([]uuid.UUID{}, req.Images...), Folders: append([]uuid.UUID{}, req.Folders...),
		Enable: *req.Enable, Remaining: protectedLimit - usage.ProtectedBytes,
	})
	if err != nil {
		return nil, err
	}
	if !outcome.Found {
		return nil, changed
	}
	if !outcome.Fits {
		c.Status(409)
		return fiber.Map{"error": fiber.Map{"code": 409, "message": "protected_limit", "limit_bytes": protectedLimit,
			"used_bytes": usage.ProtectedBytes, "required_bytes": outcome.Growth}, "request_id": requestid.FromContext(c)}, nil
	}
	return fiber.Map{"changed": outcome.Changed, "updated_at": outcome.Stamp.Time.UTC()}, nil
}
