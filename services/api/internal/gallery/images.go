package gallery

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

const (
	displayWindow  = 10 * time.Minute
	originalWindow = 5 * time.Minute
)

var unavailable = fiber.NewError(503, "gallery_unavailable")

func (u *Uploader) edge() string {
	if u.environment == "production" {
		return "https://edge.gofurry.com"
	}
	return "https://edge-dev.gofurry.com"
}

type link struct {
	URL     string    `json:"url"`
	Expires time.Time `json:"expires_at"`
}

// A fresh nonce partitions browser cache entries even for two logins within one second.
func (u *Uploader) readLink(row dbgen.GalleryImage, variant, mode string, r resource, issued time.Time, nonce string) link {
	expires := issued.Add(displayWindow)
	name := "-"
	if variant == "original" {
		expires = issued.Add(originalWindow)
		if mode == "download" {
			name = base64.RawURLEncoding.EncodeToString([]byte(row.OriginalFilename))
		}
	}
	payload := fmt.Sprintf("v1.gallery-read.%s.%s.%s.%s.%s.%s.%s.%d.%s.%s.%d.%d.%s", u.environment, row.UserID, row.ID, variant, mode,
		base64.RawURLEncoding.EncodeToString([]byte(r.Key)), r.MIME, r.Bytes, r.SHA256, name, issued.Unix(), expires.Unix(), nonce)
	return link{fmt.Sprintf("%s/v1/gallery/%s/%s?token=%s", u.edge(), row.ID, variant, platform.SignUpload(u.key, payload)), expires}
}

func issueTime() time.Time { return time.Now().UTC().Truncate(time.Second).Add(-2 * time.Second) }

func (u *Uploader) Images(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, unavailable
	}
	size, err := strconv.Atoi(c.Query("limit", "60"))
	if err != nil || size < 1 || size > 100 {
		return nil, invalid
	}
	p := dbgen.GalleryImagesParams{Owner: user, Environment: u.environment, PageSize: int32(size + 1), BeforeTime: pgtype.Timestamptz{Valid: true, InfinityModifier: pgtype.Infinity}}
	if value := c.Query("cursor"); value != "" {
		stamp, key, ok := strings.Cut(value, ".")
		micros, e := strconv.ParseInt(stamp, 10, 64)
		id, e2 := uuid.Parse(key)
		if !ok || e != nil || e2 != nil || micros <= 0 || micros > 253402300799999999 {
			return nil, invalid
		}
		p.BeforeTime = pgtype.Timestamptz{Time: time.UnixMicro(micros), Valid: true}
		p.BeforeID = id
	}
	var rows []dbgen.GalleryImage
	switch folder := c.Query("folder"); folder {
	case "":
		rows, err = q.GalleryImages(ctx, p)
	case "root":
		rows, err = q.GalleryRootImages(ctx, dbgen.GalleryRootImagesParams(p))
	default:
		id, e := uuid.Parse(folder)
		if e != nil {
			return nil, invalid
		}
		exists, e := q.GalleryFolderExists(ctx, dbgen.GalleryFolderExistsParams{UserID: user, ID: id})
		if e != nil {
			return nil, e
		}
		if !exists {
			return nil, missing
		}
		rows, err = q.GalleryFolderImages(ctx, dbgen.GalleryFolderImagesParams{Owner: user, Environment: u.environment, Folder: id, BeforeTime: p.BeforeTime, BeforeID: p.BeforeID, PageSize: p.PageSize})
	}
	if err != nil {
		return nil, err
	}
	var next *string
	if len(rows) > size {
		rows = rows[:size]
		last := rows[size-1]
		cursor := fmt.Sprintf("%d.%s", last.CreatedAt.Time.UnixMicro(), last.ID)
		next = &cursor
	}
	images := make([]fiber.Map, 0, len(rows))
	issued := issueTime()
	for _, row := range rows {
		var resources map[string]resource
		if err = json.Unmarshal(row.Resources, &resources); err != nil {
			return nil, err
		}
		m := resources["original"]
		images = append(images, fiber.Map{"id": row.ID, "folder_id": row.FolderID, "original_filename": row.OriginalFilename,
			"mime": m.MIME, "bytes": row.OriginalBytes, "width": m.Width, "height": m.Height, "source_url": row.SourceUrl,
			"created_at": row.CreatedAt.Time.UTC(), "updated_at": row.UpdatedAt.Time.UTC(),
			"thumbnail": u.readLink(row, "thumbnail", "inline", resources["thumbnail"], issued, rand.Text())})
	}
	return fiber.Map{"images": images, "next_cursor": next}, nil
}

func (u *Uploader) Image(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, unavailable
	}
	id, err := uuid.Parse(c.Params("id"))
	if err != nil || (c.Method() != fiber.MethodPatch && len(c.Body()) != 0) {
		return nil, invalid
	}
	row, err := q.OwnedGalleryImage(ctx, dbgen.OwnedGalleryImageParams{UserID: user, ID: id, Environment: u.environment})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fiber.NewError(404, "image_not_found")
	}
	if err != nil {
		return nil, err
	}
	switch c.Method() {
	case fiber.MethodDelete:
		return nil, deleteImage(ctx, q, user, id)
	case fiber.MethodPatch:
		return nil, moveImage(c, ctx, q, user, id)
	}
	variant, mode := c.Query("variant"), c.Query("disposition", "inline")
	if (variant != "thumbnail" && variant != "preview" && variant != "original") || (mode != "inline" && !(mode == "download" && variant == "original")) {
		return nil, invalid
	}
	var resources map[string]resource
	if err = json.Unmarshal(row.Resources, &resources); err != nil {
		return nil, err
	}
	return u.readLink(row, variant, mode, resources[variant], issueTime(), rand.Text()), nil
}

func moveImage(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user, id uuid.UUID) error {
	var req struct {
		Folder jsontext.Value `json:"folder_id"`
	}
	var target *uuid.UUID
	if c.Get("Content-Encoding") != "" || !c.Is("json") || len(c.Body()) > 512 ||
		json.Unmarshal(c.Body(), &req, json.RejectUnknownMembers(true)) != nil || req.Folder == nil || json.Unmarshal(req.Folder, &target) != nil {
		return invalid
	}
	if target != nil {
		ok, err := q.GalleryFolderExists(ctx, dbgen.GalleryFolderExistsParams{UserID: user, ID: *target})
		if err != nil {
			return err
		}
		if !ok {
			return missing
		}
	}
	return oneImage(q.MoveGalleryImage(ctx, dbgen.MoveGalleryImageParams{UserID: user, ID: id, FolderID: target}))
}

func oneImage(n int64, err error) error {
	if err != nil {
		return err
	}
	if n != 1 {
		return unavailable
	}
	return nil
}

// WithUser commits these changes together. Both live references must disappear
// before ClaimGallery can lease the immutable paths.
func deleteImage(ctx context.Context, q *dbgen.Queries, user, id uuid.UUID) error {
	if err := oneImage(q.QueueGalleryImage(ctx, dbgen.QueueGalleryImageParams{UserID: user, ImageID: id})); err != nil {
		return err
	}
	size, err := q.RemoveGalleryImage(ctx, dbgen.RemoveGalleryImageParams{UserID: user, ID: id})
	if err != nil {
		return err
	}
	if err := oneImage(q.RemoveGalleryProvenance(ctx, dbgen.RemoveGalleryProvenanceParams{UserID: user, ImageID: id})); err != nil {
		return err
	}
	return oneImage(q.ReleaseGalleryBytes(ctx, dbgen.ReleaseGalleryBytesParams{Owner: user, Amount: size}))
}
