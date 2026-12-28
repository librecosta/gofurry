package gallery

import (
	"context"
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

// Manifest returns a keyset page of owner metadata, never signed URLs or keys.
func (u *Uploader) Manifest(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, unavailable
	}
	var req struct {
		selection
		Scope        string     `json:"scope"`
		Parent       *uuid.UUID `json:"parent_id,omitempty"`
		After        *uuid.UUID `json:"after,omitempty"`
		Descending   bool       `json:"descending"`
		Search       string     `json:"search"`
		IncludeTrash bool       `json:"include_trash"`
	}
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
	data, err := json.Marshal(req)
	if err != nil {
		return nil, err
	}
	result, err := q.GalleryManifest(ctx, dbgen.GalleryManifestParams{Owner: user, Environment: u.environment, Payload: data})
	return jsontext.Value(result), err
}
