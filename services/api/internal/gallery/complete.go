package gallery

import (
	"context"
	"crypto/hmac"
	json "encoding/json/v2"
	"errors"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/requestid"
	"github.com/jackc/pgx/v5"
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
	result := fiber.Map{"upload_id": row.ID, "image_id": row.ImageID, "content_id": row.ContentID, "folder_id": row.FolderID, "status": "confirmed"}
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
	growth := max(int64(0), row.OriginalBytes-row.PreviousBytes)
	refusal := ""
	if ok, e := q.ImportValid(ctx, row.ID); e != nil {
		return nil, e
	} else if !ok {
		refusal = "gallery_changed"
	}
	if row.Replaces != nil {
		image, e := q.OwnedGalleryImage(ctx, dbgen.OwnedGalleryImageParams{UserID: user, ID: row.ImageID, Environment: u.environment})
		if e != nil && !errors.Is(e, pgx.ErrNoRows) {
			return nil, e
		}
		if e != nil || image.ContentID != *row.Replaces || image.OriginalBytes != row.PreviousBytes {
			refusal = "gallery_changed"
		} else {
			result["folder_id"] = image.FolderID
			if image.Protected && growth > 0 {
				used, e := q.ProtectedUsage(ctx, user)
				if e != nil {
					return nil, e
				}
				if growth > protectedLimit-used.ProtectedBytes {
					refusal = "protected_limit"
				}
			}
		}
	}
	if _, err := q.LockStorageTier(ctx, user); err != nil {
		return nil, err
	}
	// Only a UTC week rollover or expiration can invalidate the locked
	// snapshot. Re-evaluate once if publication straddles Monday midnight.
	for range 2 {
		balance, err := q.GalleryStorage(ctx, user)
		if err != nil {
			return nil, err
		}
		current := quota(balance)
		if refusal == "" {
			refusal = current.rejection(row.OriginalBytes, growth, true, row.ReservedWeek.Time.Equal(balance.WeekStart.Time))
		}
		if refusal != "" {
			if err := q.CancelGalleryUpload(ctx, dbgen.CancelGalleryUploadParams{UserID: user, ID: row.ID}); err != nil {
				return nil, err
			}
			return quotaFailure(c, refusal, current.NextReset), nil
		}
		params := dbgen.ConfirmGalleryUploadParams{ApprovedWeek: balance.WeekStart, Owner: user, Intent: row.ID}
		var n int64
		if row.Replaces == nil {
			n, err = q.ConfirmGalleryUpload(ctx, params)
		} else {
			n, err = q.ReplaceGalleryImage(ctx, dbgen.ReplaceGalleryImageParams(params))
			if err == nil && n == 1 {
				n, err = q.RemoveGalleryProvenance(ctx, dbgen.RemoveGalleryProvenanceParams{UserID: user, Contents: []uuid.UUID{*row.Replaces}})
				if err == nil && n != 1 {
					return nil, unavailable
				}
			}
		}
		if err != nil {
			return nil, err
		}
		if n == 1 {
			if err := q.DiscardImport(ctx, row.ID); err != nil {
				return nil, err
			}
			return result, nil
		}
	}
	if err := q.ExpireGalleryUploads(ctx, user); err != nil {
		return nil, err
	}
	return inactive()
}
