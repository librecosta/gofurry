package gallery

import (
	"context"
	"crypto/hmac"
	json "encoding/json/v2"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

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
	inactive := fiber.NewError(409, "upload_inactive")
	if row.State != "pending" || row.Environment != u.environment || !time.Now().Before(row.ConfirmBefore.Time) {
		return nil, inactive
	}
	var resources map[string]resource
	if err = json.Unmarshal(row.Resources, &resources, json.RejectUnknownMembers(true)); err != nil {
		return nil, err
	}
	g := grant{row.ID, row.ImageID, user, row.IssuedAt.Time}
	for _, variant := range []string{"original", "thumbnail", "preview"} {
		r, ok := resources[variant]
		if !ok || !hmac.Equal([]byte(req.Receipts[variant]), []byte(u.token(g, variant, r, "gallery-complete", confirmationWindow))) {
			return nil, fiber.NewError(400, "invalid_receipt")
		}
	}
	n, err := q.PublishGalleryImage(ctx, dbgen.PublishGalleryImageParams{UserID: user, ID: row.ID})
	if err != nil {
		return nil, err
	}
	if n != 1 {
		return nil, inactive
	}
	n, err = q.ConfirmGalleryUpload(ctx, dbgen.ConfirmGalleryUploadParams{UserID: user, ID: row.ID})
	if err != nil {
		return nil, err
	}
	if n != 1 {
		return nil, inactive
	}
	return result, nil
}
