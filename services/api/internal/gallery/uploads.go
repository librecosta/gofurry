package gallery

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/account/membership"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type capacity struct {
	Limit     int64 `json:"limit_bytes"`
	Used      int64 `json:"used_bytes"`
	Reserved  int64 `json:"reserved_bytes"`
	Available int64 `json:"available_bytes"`
}

// Compare requests with the remaining space, never add an untrusted byte count.
func quota(row dbgen.GalleryStorageRow) capacity {
	limit := membership.Resolve(row.MembershipTier).EffectiveTier.StorageLimit()
	free := max(0, limit-row.UsedBytes)
	return capacity{limit, row.UsedBytes, row.ReservedBytes, max(0, free-row.ReservedBytes)}
}

func (u *Uploader) Storage(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if err := q.ExpireGalleryUploads(ctx, user); err != nil {
		return nil, err
	}
	row, err := q.GalleryStorage(ctx, user)
	if err != nil || c.Query("summary") != "true" {
		return quota(row), err
	}
	if u == nil {
		return nil, unavailable
	}
	summary, err := q.GallerySummary(ctx, dbgen.GallerySummaryParams{Owner: user, Environment: u.environment})
	return struct {
		capacity
		dbgen.GallerySummaryRow
	}{quota(row), summary}, err
}

const (
	maxActive = 8
	maxRecent = 60
)

// Start runs under WithUser's account lock. Grants are never sent before
// the intent and its reservation have committed together.
func (u *Uploader) Start(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, fiber.NewError(503, "gallery_upload_unavailable")
	}
	var req uploadRequest
	if c.Get("Content-Encoding") != "" || !c.Is("json") || len(c.Body()) > 16384 ||
		json.Unmarshal(c.Body(), &req, json.RejectUnknownMembers(true)) != nil {
		return nil, invalid
	}
	if req.FolderID != nil {
		exists, err := q.GalleryFolderExists(ctx, dbgen.GalleryFolderExistsParams{UserID: user, ID: *req.FolderID})
		if err != nil {
			return nil, err
		}
		if !exists {
			return nil, missing
		}
	}
	if !req.valid() {
		return nil, fiber.NewError(400, "invalid_image_metadata")
	}
	if err := q.ExpireGalleryUploads(ctx, user); err != nil {
		return nil, err
	}
	hash := req.Original.SHA256
	existing, err := q.GalleryImageByHash(ctx, dbgen.GalleryImageByHashParams{UserID: user, OriginalSha256: hash})
	if err == nil {
		return fiber.Map{"status": "duplicate", "image_id": existing.ID, "folder_id": existing.FolderID}, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	pending, err := q.GalleryUploadPending(ctx, dbgen.GalleryUploadPendingParams{UserID: user, OriginalSha256: hash})
	if err != nil {
		return nil, err
	}
	if pending {
		return nil, fiber.NewError(409, "upload_in_progress")
	}

	row, err := q.GalleryStorage(ctx, user)
	if err != nil {
		return nil, err
	}
	space := quota(row)
	if req.Original.Bytes > space.Available {
		return nil, fiber.NewError(409, "storage_limit")
	}

	activity, err := q.GalleryActivity(ctx, user)
	if err != nil {
		return nil, err
	}
	if activity.Active >= maxActive || activity.Recent >= maxRecent {
		return nil, fiber.NewError(429, "upload_rate_limit")
	}
	// Use the same two-second clock allowance inside the windows as avatars.
	g := grant{uuid.NewV7(), uuid.NewV7(), user, issueTime()}
	manifest := req.manifest(user, g.ImageID)
	raw, err := json.Marshal(manifest)
	if err != nil {
		return nil, err
	}
	expires, before := g.Issued.Add(uploadWindow), g.Issued.Add(confirmationWindow)
	params := dbgen.StartGalleryUploadParams{
		ID: g.UploadID, ImageID: g.ImageID, UserID: user, FolderID: req.FolderID, OriginalFilename: req.Filename,
		Resources: raw, Environment: u.environment,
		IssuedAt: pgtype.Timestamptz{Time: g.Issued, Valid: true}, ExpiresAt: pgtype.Timestamptz{Time: expires, Valid: true},
		ConfirmBefore: pgtype.Timestamptz{Time: before, Valid: true},
	}
	if req.Source != nil {
		params.SourceUrl = pgtype.Text{String: *req.Source, Valid: true}
	}
	if err = q.StartGalleryUpload(ctx, params); err != nil {
		return nil, err
	}
	tokens := make(map[string]string, 3)
	for variant, r := range manifest {
		tokens[variant] = u.sign(g, variant, r)
	}
	space.Reserved += req.Original.Bytes
	space.Available -= req.Original.Bytes
	return fiber.Map{"status": "pending", "upload_id": g.UploadID, "image_id": g.ImageID,
		"expires_at": expires, "confirm_before": before, "upload_url": u.edge() + "/v1/uploads/gallery", "upload_tokens": tokens, "storage": space}, nil
}

func findUpload(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (dbgen.GetGalleryUploadRow, error) {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil || (c.Method() != fiber.MethodPost && len(c.Body()) != 0) {
		return dbgen.GetGalleryUploadRow{}, invalid
	}
	if err = q.ExpireGalleryUploads(ctx, user); err != nil {
		return dbgen.GetGalleryUploadRow{}, err
	}
	row, err := q.GetGalleryUpload(ctx, dbgen.GetGalleryUploadParams{UserID: user, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return row, fiber.NewError(404, "upload_not_found")
	}
	return row, err
}

func Intent(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	row, err := findUpload(c, ctx, q, user)
	if err != nil {
		return nil, err
	}
	return fiber.Map{"upload_id": row.ID, "image_id": row.ImageID, "folder_id": row.FolderID, "status": row.State,
		"original_filename": row.OriginalFilename, "source_url": row.SourceUrl, "resources": jsontext.Value(row.Resources),
		"issued_at": row.IssuedAt.Time.UTC(), "expires_at": row.ExpiresAt.Time.UTC(), "confirm_before": row.ConfirmBefore.Time.UTC()}, nil
}

func Cancel(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	row, err := findUpload(c, ctx, q, user)
	if err != nil {
		return nil, err
	}
	if row.State == "confirmed" {
		return nil, fiber.NewError(409, "upload_confirmed")
	}
	return nil, q.CancelGalleryUpload(ctx, dbgen.CancelGalleryUploadParams{UserID: user, ID: row.ID})
}
