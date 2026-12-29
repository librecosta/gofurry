package gallery

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type capacity struct {
	Limit         int64      `json:"limit_bytes"`
	Used          int64      `json:"used_bytes"`
	Reserved      int64      `json:"reserved_bytes"`
	Available     int64      `json:"available_bytes"`
	WeeklyBytes   int64      `json:"weekly_bytes"`
	WeeklyFiles   int64      `json:"weekly_files"`
	UploadedBytes int64      `json:"uploaded_bytes"`
	UploadedFiles int64      `json:"uploaded_files"`
	PendingBytes  int64      `json:"pending_bytes"`
	PendingFiles  int64      `json:"pending_files"`
	NextReset     time.Time  `json:"next_reset"`
	OverSince     *time.Time `json:"over_since"`
}

// Compare requests with the remaining space, never add an untrusted byte count.
func quota(row dbgen.GalleryStorageRow) capacity {
	free := max(0, row.LimitBytes-row.UsedBytes)
	value := capacity{Limit: row.LimitBytes, Used: row.UsedBytes, Reserved: row.ReservedBytes, Available: max(0, free-row.ReservedBytes),
		WeeklyBytes: row.WeeklyBytes, WeeklyFiles: row.WeeklyFiles, UploadedBytes: row.UploadedBytes, UploadedFiles: row.UploadedFiles,
		PendingBytes: row.PendingBytes, PendingFiles: row.PendingFiles, NextReset: row.WeekStart.Time.UTC().Add(7 * 24 * time.Hour)}
	if row.OverSince.Valid {
		since := row.OverSince.Time.UTC()
		value.OverSince = &since
	}
	return value
}

// A confirming intent already owns its long-term reservation. Only pending
// grants issued in this UTC week participate in the weekly reservation.
func (s capacity) rejection(n, growth int64, confirming, reservedThisWeek bool) string {
	if confirming {
		s.Reserved -= growth
	}
	if reservedThisWeek {
		s.PendingBytes -= n
		s.PendingFiles--
	}
	switch {
	case s.Reserved < 0 || growth > 0 && growth > max(0, s.Limit-s.Used)-s.Reserved:
		return "storage_limit"
	case n > max(0, s.WeeklyBytes-s.UploadedBytes)-s.PendingBytes:
		return "weekly_bytes_limit"
	case s.PendingFiles >= s.WeeklyFiles-s.UploadedFiles:
		return "weekly_files_limit"
	}
	return ""
}

func (u *Uploader) Storage(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	row, err := q.GalleryStorage(ctx, user)
	if err != nil || c.Query("summary") != "true" {
		return quota(row), err
	}
	if u == nil {
		return nil, unavailable
	}
	protected, err := q.ProtectedUsage(ctx, user)
	if err != nil {
		return nil, err
	}
	retention, err := q.RetentionSummary(ctx, user)
	if err != nil {
		return nil, err
	}
	summary, err := q.GallerySummary(ctx, dbgen.GallerySummaryParams{Owner: user, Environment: u.environment})
	return struct {
		capacity
		dbgen.GallerySummaryRow
		dbgen.ProtectedUsageRow
		dbgen.RetentionSummaryRow
		ProtectedLimit int64 `json:"protected_limit"`
	}{quota(row), summary, protected, retention, protectedLimit}, err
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
	imageID := uuid.NewV7()
	var previous int64
	var protected bool
	if req.Replace != nil {
		base, err := q.OwnedGalleryImage(ctx, dbgen.OwnedGalleryImageParams{UserID: user, ID: *req.Replace, Environment: u.environment})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, changed
		}
		if err != nil {
			return nil, err
		}
		if base.ContentID != *req.Base {
			return nil, changed
		}
		imageID, previous, protected = base.ID, base.OriginalBytes, base.Protected
		if req.Original.SHA256 == base.OriginalSha256 {
			return fiber.Map{"status": "unchanged", "image_id": imageID}, nil
		}
		busy, err := q.PendingReplacement(ctx, dbgen.PendingReplacementParams{UserID: user, ImageID: imageID})
		if err != nil {
			return nil, err
		}
		if busy {
			return nil, fiber.NewError(409, "upload_in_progress")
		}
	}
	hash := req.Original.SHA256
	existing, err := q.GalleryImageByHash(ctx, dbgen.GalleryImageByHashParams{UserID: user, OriginalSha256: hash})
	if err == nil {
		return fiber.Map{"status": "duplicate", "image_id": existing.ID, "folder_id": existing.FolderID, "location": existing.Location}, nil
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

	if _, err := q.LockStorageTier(ctx, user); err != nil {
		return nil, err
	}
	row, err := q.GalleryStorage(ctx, user)
	if err != nil {
		return nil, err
	}
	space := quota(row)
	growth := max(int64(0), req.Original.Bytes-previous)
	if protected && growth > 0 {
		used, err := q.ProtectedUsage(ctx, user)
		if err != nil {
			return nil, err
		}
		if growth > protectedLimit-used.ProtectedBytes {
			return nil, fiber.NewError(409, "protected_limit")
		}
	}
	if reason := space.rejection(req.Original.Bytes, growth, false, false); reason != "" {
		return quotaFailure(c, reason, space.NextReset), nil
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
	manifest := req.manifest(user, g.ContentID)
	raw, err := json.Marshal(manifest)
	if err != nil {
		return nil, err
	}
	expires, before := g.Issued.Add(uploadWindow), g.Issued.Add(confirmationWindow)
	params := dbgen.StartGalleryUploadParams{
		Replaces: req.Base, PreviousBytes: previous, CameraLocal: req.Local,
		ID: g.UploadID, ImageID: imageID, ContentID: g.ContentID, UserID: user, FolderID: req.FolderID, OriginalFilename: req.Filename,
		Resources: raw, Environment: u.environment,
		IssuedAt: pgtype.Timestamptz{Time: g.Issued, Valid: true}, ExpiresAt: pgtype.Timestamptz{Time: expires, Valid: true},
		ConfirmBefore: pgtype.Timestamptz{Time: before, Valid: true},
	}
	if req.Taken != nil {
		params.TakenAt = pgtype.Timestamptz{Time: req.Taken.UTC(), Valid: true}
	}
	if req.Source != nil {
		params.SourceUrl = pgtype.Text{String: *req.Source, Valid: true}
	}
	if err = q.StartGalleryUpload(ctx, params); err != nil {
		return nil, err
	}
	if req.Import != "" {
		var t receipt
		if req.Replace != nil || !u.open(req.Import, &t) || t.Deadline <= time.Now().Unix() || t.Digest != req.Original.SHA256 {
			return nil, changed
		}
		n, err := q.AttachImport(ctx, dbgen.AttachImportParams{Intent: g.UploadID, Link: t.Link, Revision: t.Revision, Item: t.Item, Pinned: t.Pinned, Adult: t.Adult})
		if err != nil {
			return nil, err
		}
		if n != 1 {
			return nil, changed
		}
	}
	tokens := make(map[string]string, 3)
	for variant, r := range manifest {
		tokens[variant] = u.sign(g, variant, r)
	}
	space.Reserved += growth
	space.Available -= growth
	space.PendingBytes += req.Original.Bytes
	space.PendingFiles++
	return fiber.Map{"status": "pending", "upload_id": g.UploadID, "image_id": imageID, "content_id": g.ContentID,
		"expires_at": expires, "confirm_before": before, "upload_url": u.edge() + "/v1/uploads/gallery", "upload_tokens": tokens, "storage": space}, nil
}

func findUpload(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (dbgen.GetGalleryUploadRow, error) {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil || (c.Method() != fiber.MethodPost && len(c.Body()) != 0) {
		return dbgen.GetGalleryUploadRow{}, invalid
	}
	// WithUploadRead has already checked expiry for GET.
	if c.Method() != fiber.MethodGet {
		if err = q.ExpireGalleryUploads(ctx, user); err != nil {
			return dbgen.GetGalleryUploadRow{}, err
		}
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
	return fiber.Map{"upload_id": row.ID, "image_id": row.ImageID, "content_id": row.ContentID, "folder_id": row.FolderID, "status": row.State,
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
