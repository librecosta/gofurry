package gallery

import (
	"context"
	"crypto/hmac"
	json "encoding/json/v2"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/requestid"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

// A business refusal must commit expiry/cancellation before the response is sent.
func quotaFailure(c fiber.Ctx, reason string, next time.Time) fiber.Map {
	c.Status(409)
	return fiber.Map{"error": fiber.Map{"code": 409, "message": reason, "next_reset": next}, "request_id": requestid.FromContext(c)}
}

// Reconstruct all claims from the locked intent. No storage I/O or caller
// supplied metadata participates in the transaction.
func (u *Uploader) Complete(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, fiber.NewError(503, "gallery_upload_unavailable")
	}
	var req struct {
		Receipts map[string]string `json:"receipts"`
	}
	if c.Get("Content-Encoding") != "" || !c.Is("json") || len(c.Body()) > 4096 ||
		json.Unmarshal(c.Body(), &req, json.RejectUnknownMembers(true)) != nil || len(req.Receipts) != 3 {
		return nil, invalid
	}
	row, err := findUpload(c, ctx, q, user)
	if err != nil {
		return nil, err
	}
	result := fiber.Map{"upload_id": row.ID, "image_id": row.ImageID, "folder_id": row.FolderID, "status": "confirmed"}
	if row.State == "confirmed" {
		return result, nil
	}
	inactive := func() (any, error) {
		c.Status(409)
		return fiber.Map{"error": fiber.Map{"code": 409, "message": "upload_inactive"}, "request_id": requestid.FromContext(c)}, nil
	}
	if row.State != "pending" || row.Environment != u.environment {
		return inactive()
	}
	var resources map[string]resource
	if err = json.Unmarshal(row.Resources, &resources, json.RejectUnknownMembers(true)); err != nil {
		return nil, err
	}
	g := grant{row.ID, row.ContentID, user, row.IssuedAt.Time}
	for _, variant := range []string{"original", "thumbnail", "preview"} {
		r, ok := resources[variant]
		if !ok || !hmac.Equal([]byte(req.Receipts[variant]), []byte(u.token(g, variant, r, "gallery-complete", confirmationWindow))) {
			return nil, fiber.NewError(400, "invalid_receipt")
		}
	}
	// Only a UTC week rollover or expiration can invalidate the locked
	// snapshot. Re-evaluate once if publication straddles Monday midnight.
	for range 2 {
		balance, err := q.GalleryStorage(ctx, user)
		if err != nil {
			return nil, err
		}
		current := quota(balance)
		if reason := current.rejection(row.OriginalBytes, true, row.ReservedWeek.Time.Equal(balance.WeekStart.Time)); reason != "" {
			if err := q.CancelGalleryUpload(ctx, dbgen.CancelGalleryUploadParams{UserID: user, ID: row.ID}); err != nil {
				return nil, err
			}
			return quotaFailure(c, reason, current.NextReset), nil
		}
		n, err := q.ConfirmGalleryUpload(ctx, dbgen.ConfirmGalleryUploadParams{ApprovedWeek: balance.WeekStart, Owner: user, Intent: row.ID})
		if err != nil {
			return nil, err
		}
		if n == 1 {
			return result, nil
		}
	}
	if err := q.ExpireGalleryUploads(ctx, user); err != nil {
		return nil, err
	}
	return inactive()
}
