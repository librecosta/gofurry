package gallery

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"strings"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const maxBatch = 100

var changed = fiber.NewError(409, "gallery_changed")

func uniqueIDs(ids []uuid.UUID) bool {
	seen := make(map[uuid.UUID]bool, len(ids))
	for _, id := range ids {
		if seen[id] || id == (uuid.UUID{}) {
			return false
		}
		seen[id] = true
	}
	return true
}

func patchImage(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, row dbgen.GalleryImage) (any, error) {
	var req struct {
		Folder   jsontext.Value `json:"folder_id"`
		Author   jsontext.Value `json:"author_name"`
		Source   jsontext.Value `json:"source_url"`
		Tags     jsontext.Value `json:"tag_ids"`
		Expected *time.Time     `json:"expected_updated_at"`
	}
	if !decodeBody(c, &req, 16384) || (req.Folder == nil && req.Tags == nil && req.Author == nil && req.Source == nil) {
		return nil, invalid
	}
	if req.Expected != nil && !req.Expected.Equal(row.UpdatedAt.Time) {
		return nil, changed
	}
	p := dbgen.UpdateGalleryMetadataParams{UserID: row.UserID, ID: row.ID, AuthorName: row.AuthorName, SourceUrl: row.SourceUrl}
	if req.Author != nil {
		var name string
		if json.Unmarshal(req.Author, &name) != nil {
			return nil, invalid
		}
		if strings.TrimSpace(name) != "" {
			var err error
			name, err = normalizedName(name, 128, "invalid_author")
			if err != nil {
				return nil, err
			}
		} else {
			name = ""
		}
		p.AuthorName = pgtype.Text{String: name, Valid: name != ""}
	}
	if req.Source != nil {
		var source string
		if json.Unmarshal(req.Source, &source) != nil {
			return nil, invalid
		}
		if source != "" && !validSource(source) {
			return nil, fiber.NewError(400, "invalid_source")
		}
		p.SourceUrl = pgtype.Text{String: source, Valid: source != ""}
	}
	ids := []uuid.UUID{row.ID}
	if req.Tags != nil {
		var tags []uuid.UUID
		if req.Tags.Kind() != '[' || json.Unmarshal(req.Tags, &tags) != nil {
			return nil, invalid
		}
		if err := setTags(ctx, q, row.UserID, ids, tags, "replace"); err != nil {
			return nil, err
		}
	}
	if req.Folder != nil {
		if err := moveImages(ctx, q, row.UserID, ids, req.Folder); err != nil {
			return nil, err
		}
		if req.Tags == nil && req.Author == nil && req.Source == nil {
			return nil, nil
		}
	}
	return q.UpdateGalleryMetadata(ctx, p)
}

func (u *Uploader) Batch(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, unavailable
	}
	var req struct {
		Action   string               `json:"action"`
		Images   []uuid.UUID          `json:"image_ids"`
		Folder   jsontext.Value       `json:"folder_id"`
		Tags     []uuid.UUID          `json:"tag_ids"`
		Expected map[string]time.Time `json:"expected_updated_at"`
	}
	if !decodeBody(c, &req, 24576) || len(req.Images) == 0 || len(req.Images) > maxBatch || !uniqueIDs(req.Images) {
		return nil, invalid
	}
	if err := u.checkTargets(ctx, q, user, req.Images, req.Expected); err != nil {
		return nil, err
	}
	switch req.Action {
	case "move":
		if req.Tags != nil || req.Folder == nil {
			return nil, invalid
		}
		return nil, moveImages(ctx, q, user, req.Images, req.Folder)
	case "delete":
		if req.Tags != nil || req.Folder != nil {
			return nil, invalid
		}
		return nil, deleteImages(ctx, q, user, req.Images)
	case "add_tags", "remove_tags":
		if req.Folder != nil || len(req.Tags) == 0 {
			return nil, invalid
		}
		return nil, setTags(ctx, q, user, req.Images, req.Tags, req.Action)
	}
	return nil, invalid
}

func (u *Uploader) checkTargets(ctx context.Context, q *dbgen.Queries, user uuid.UUID, images []uuid.UUID, expected map[string]time.Time) error {
	rows, err := q.GalleryTargets(ctx, dbgen.GalleryTargetsParams{UserID: user, Environment: u.environment, Images: images})
	if err != nil {
		return err
	}
	if len(rows) != len(images) {
		return fiber.NewError(404, "image_not_found")
	}
	if expected != nil {
		if len(expected) != len(rows) {
			return invalid
		}
		for _, r := range rows {
			if !expected[r.ID.String()].Equal(r.UpdatedAt.Time) {
				return changed
			}
		}
	}
	return nil
}

func checkFolder(ctx context.Context, q *dbgen.Queries, user uuid.UUID, target *uuid.UUID) error {
	if target == nil {
		return nil
	}
	ok, err := q.GalleryFolderExists(ctx, dbgen.GalleryFolderExistsParams{UserID: user, ID: *target})
	if err == nil && !ok {
		return missing
	}
	return err
}

func moveImages(ctx context.Context, q *dbgen.Queries, user uuid.UUID, ids []uuid.UUID, folder jsontext.Value) error {
	var target *uuid.UUID
	if json.Unmarshal(folder, &target) != nil {
		return invalid
	}
	if err := checkFolder(ctx, q, user, target); err != nil {
		return err
	}
	n, err := q.MoveGalleryImages(ctx, dbgen.MoveGalleryImagesParams{UserID: user, Images: ids, FolderID: target})
	if err == nil && int(n) != len(ids) {
		return changed
	}
	return err
}

// Each statement covers the complete selection, under one WithUser lock.
// ClaimGallery can lease paths only after both live references disappear.
func deleteImages(ctx context.Context, q *dbgen.Queries, user uuid.UUID, ids []uuid.UUID) error {
	if err := q.CancelReplacements(ctx, dbgen.CancelReplacementsParams{UserID: user, Images: ids}); err != nil {
		return err
	}
	n, err := q.QueueGalleryImages(ctx, dbgen.QueueGalleryImagesParams{UserID: user, Images: ids})
	if err != nil {
		return err
	}
	if int(n) != len(ids) {
		return unavailable
	}
	sizes, err := q.DeleteGalleryImages(ctx, dbgen.DeleteGalleryImagesParams{UserID: user, Images: ids})
	if err != nil {
		return err
	}
	if len(sizes) != len(ids) {
		return unavailable
	}
	var total int64
	contents := make([]uuid.UUID, 0, len(sizes))
	for _, item := range sizes {
		contents = append(contents, item.ContentID)
		size := item.OriginalBytes
		if size <= 0 || size > originalLimit {
			return unavailable
		}
		total += size
	}
	n, err = q.RemoveGalleryProvenance(ctx, dbgen.RemoveGalleryProvenanceParams{UserID: user, Contents: contents})
	if err != nil {
		return err
	}
	if int(n) != len(ids) {
		return unavailable
	}
	n, err = q.ReleaseGalleryBytes(ctx, dbgen.ReleaseGalleryBytesParams{Owner: user, Amount: total})
	if err == nil && n != 1 {
		return unavailable
	}
	return err
}
