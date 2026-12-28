package gallery

import (
	"context"
	"crypto/rand"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"strings"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type selection struct {
	Images  []uuid.UUID `json:"image_ids"`
	Folders []uuid.UUID `json:"folder_ids"`
}

func (s selection) valid() bool {
	return len(s.Images)+len(s.Folders) <= maxBatch && uniqueIDs(s.Images) && uniqueIDs(s.Folders)
}

type change struct {
	Expected map[string]time.Time `json:"expected_updated_at,omitempty"`
	selection
	Action   string     `json:"action"`
	Preview  bool       `json:"preview"`
	Snapshot string     `json:"snapshot,omitempty"`
	TrashID  *uuid.UUID `json:"trash_id,omitempty"`
}

// Lifecycle serializes a preview or a single mutation under the account lock.
// A destructive confirmation binds to the exact preview, including content IDs.
func (u *Uploader) Lifecycle(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	var req change
	if !decodeBody(c, &req, 16384) || !req.valid() || (req.Action == "empty") != (len(req.Images)+len(req.Folders) == 0) {
		return nil, invalid
	}
	switch req.Action {
	case "trash", "restore", "unprotect":
	case "destroy", "purge", "empty":
		if !req.Preview && req.Snapshot == "" {
			return nil, invalid
		}
	default:
		return nil, invalid
	}
	if req.Expected != nil {
		if u == nil {
			return nil, unavailable
		}
		if err := u.checkTargets(ctx, q, user, req.Images, req.Expected); err != nil {
			return nil, err
		}
	}
	result, err := u.change(ctx, q, user, req)
	if err == nil && !req.Preview {
		err = q.ReviewRetention(ctx, dbgen.ReviewRetentionParams{Owner: user, ForceReview: true})
	}
	return result, err
}

func (u *Uploader) change(ctx context.Context, q *dbgen.Queries, user uuid.UUID, req change) (any, error) {
	if u == nil {
		return nil, unavailable
	}
	data, err := json.Marshal(req)
	if err != nil {
		return nil, err
	}
	result, err := q.GalleryChange(ctx, dbgen.GalleryChangeParams{Owner: user, Environment: u.environment, Payload: data})
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		if pg.Code == "GF001" {
			return nil, fiber.NewError(409, "restore_limit")
		}
		if pg.Code == "P0001" {
			return nil, unavailable
		}
	}
	if err != nil {
		return nil, err
	}
	var outcome map[string]jsontext.Value
	if err := json.Unmarshal(result, &outcome); err != nil {
		return nil, err
	}
	if outcome["error"] != nil {
		return nil, changed
	}

	return outcome, nil
}

func (u *Uploader) trash(ctx context.Context, q *dbgen.Queries, user uuid.UUID, s selection) error {
	_, err := u.change(ctx, q, user, change{Action: "trash", selection: s})
	return err
}

// Manifest returns owner metadata. Only interactive retained lists request
// thumbnail grants. Keep them separate from the exportable records.
func (u *Uploader) Manifest(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, unavailable
	}
	type query struct {
		selection
		Scope        string     `json:"scope"`
		Parent       *uuid.UUID `json:"parent_id,omitempty"`
		After        string     `json:"after,omitempty"`
		Descending   *bool      `json:"descending,omitempty"`
		Search       string     `json:"search"`
		Thumbnails   bool       `json:"thumbnails,omitempty"`
		IncludeTrash bool       `json:"include_trash"`
	}
	var req query
	if !decodeBody(c, &req, 16384) || !req.valid() || len(req.Search) > 512 || strings.ContainsRune(req.Search, 0) {
		return nil, invalid
	}
	switch req.Scope {
	case "selected":
		if len(req.Images)+len(req.Folders) == 0 {
			return nil, invalid
		}
	case "all", "trash", "plan", "pending", "protected":
	default:
		return nil, invalid
	}
	if req.Thumbnails && req.Scope != "trash" && req.Scope != "plan" {
		return nil, invalid
	}
	// Preserve microseconds even when the boundary item has since been restored.
	var deleted *time.Time
	if req.After != "" {
		if req.Scope == "trash" {
			stamp, id, ok := strings.Cut(req.After, "@")
			at, err := time.Parse("2006-01-02T15:04:05.000000Z", stamp)
			if !ok || err != nil || at.Year() == 0 {
				return nil, invalid
			}
			deleted, req.After = &at, id
		}
		id, err := uuid.Parse(req.After)
		if err != nil {
			return nil, invalid
		}
		req.After = id.String()
	}
	data, err := json.Marshal(struct {
		query
		Deleted *time.Time `json:"deleted,omitempty"`
	}{req, deleted})
	if err != nil {
		return nil, err
	}
	result, err := q.GalleryManifest(ctx, dbgen.GalleryManifestParams{Owner: user, Environment: u.environment, Payload: data})
	if err != nil || !req.Thumbnails {
		return jsontext.Value(result), err
	}
	var page map[string]jsontext.Value
	if err := json.Unmarshal(result, &page); err != nil {
		return nil, err
	}
	var items []struct {
		Content *uuid.UUID `json:"content_id"`
	}
	if err := json.Unmarshal(page["items"], &items); err != nil {
		return nil, err
	}
	var ids []uuid.UUID
	for _, item := range items {
		if item.Content != nil {
			ids = append(ids, *item.Content)
		}
	}
	if len(ids) == 0 {
		return jsontext.Value(result), nil
	}
	rows, err := q.GalleryManifestThumbnails(ctx, dbgen.GalleryManifestThumbnailsParams{
		Owner: user, Contents: ids, Trash: req.Scope == "trash", Environment: u.environment,
	})
	if err != nil {
		return nil, err
	}
	grants := make(map[string]link, len(rows))
	issued := issueTime()
	for _, row := range rows {
		var assets map[string]resource
		if err := json.Unmarshal(row.Resources, &assets); err != nil {
			return nil, err
		}
		grants[row.ContentID.String()] = u.readLink(row, "thumbnail", "inline", assets["thumbnail"], issued, rand.Text())
	}
	page["thumbnails"], err = json.Marshal(grants)
	return page, err
}
