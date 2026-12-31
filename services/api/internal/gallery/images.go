package gallery

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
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
	if u.edgeBase != "" {
		return u.edgeBase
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
	payload := fmt.Sprintf("v1.gallery-read.%s.%s.%s.%s.%s.%s.%s.%d.%s.%s.%d.%d.%s", u.environment, row.UserID, row.ContentID, variant, mode,
		base64.RawURLEncoding.EncodeToString([]byte(r.Key)), r.MIME, r.Bytes, r.SHA256, name, issued.Unix(), expires.Unix(), nonce)
	return link{fmt.Sprintf("%s/v1/gallery/%s/%s?token=%s", u.edge(), row.ContentID, variant, platform.SignUpload(u.key, payload)), expires}
}

func issueTime() time.Time { return time.Now().UTC().Truncate(time.Second).Add(-2 * time.Second) }

func (u *Uploader) Images(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, unavailable
	}
	result := fiber.Map{}
	rows, next, err := u.search(c, ctx, q, user, result)
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, len(rows))
	for i, row := range rows {
		ids[i] = row.ID
	}
	if raw := c.Query("membership"); raw != "" {
		album, e := uuid.Parse(raw)
		if e != nil {
			return nil, invalid
		}
		members, e := q.AlbumMembership(ctx, dbgen.AlbumMembershipParams{Owner: user, Album: album, Images: ids})
		if e != nil {
			return nil, e
		}
		result["members"] = members
	}
	shared := make(map[uuid.UUID]bool)
	if len(ids) > 0 {
		matches, e := q.GallerySharedImages(ctx, dbgen.GallerySharedImagesParams{Owner: user, Images: ids})
		if e != nil {
			return nil, e
		}
		for _, id := range matches {
			shared[id] = true
		}
	}
	tags, err := imageTags(ctx, q, user, ids)
	if err != nil {
		return nil, err
	}
	images := make([]fiber.Map, 0, len(rows))
	issued := issueTime()
	for _, row := range rows {
		var resources map[string]resource
		if err = json.Unmarshal(row.Resources, &resources); err != nil {
			return nil, err
		}
		m := resources["original"]
		images = append(images, fiber.Map{"id": row.ID, "content_id": row.ContentID, "protected": row.Protected, "shared": shared[row.ID], "folder_id": row.FolderID, "original_filename": row.OriginalFilename,
			"author_name": row.AuthorName, "source_host": row.SourceHost, "tag_ids": tags[row.ID],
			"animation": m.Animation, "taken_at": row.TakenAt, "camera_local": row.CameraLocal,
			"mime": m.MIME, "bytes": row.OriginalBytes, "width": m.Width, "height": m.Height, "source_url": row.SourceUrl,
			"created_at": row.CreatedAt.Time.UTC(), "updated_at": row.UpdatedAt.Time.UTC(),
			"thumbnail": u.readLink(row, "thumbnail", "inline", resources["thumbnail"], issued, rand.Text())})
	}
	result["images"], result["next_cursor"] = images, next
	return result, nil
}

func (u *Uploader) Image(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, unavailable
	}
	id, err := uuid.Parse(c.Params("id"))
	if err != nil || (c.Method() != fiber.MethodPatch && len(c.Body()) != 0) {
		return nil, invalid
	}
	var row dbgen.GalleryImage
	if scope := c.Query("scope"); scope != "" {
		if c.Method() != fiber.MethodGet || c.Query("content_id") == "" || (scope != "trash" && scope != "pending") {
			return nil, invalid
		}
		row, err = q.RetainedGalleryImage(ctx, dbgen.RetainedGalleryImageParams{UserID: user, ID: id, Environment: u.environment, Scope: scope})
	} else {
		row, err = q.OwnedGalleryImage(ctx, dbgen.OwnedGalleryImageParams{UserID: user, ID: id, Environment: u.environment})
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fiber.NewError(404, "image_not_found")
	}
	if err != nil {
		return nil, err
	}
	if base := c.Query("content_id"); base != "" && row.ContentID.String() != base {
		return nil, changed
	}
	switch c.Method() {
	case fiber.MethodDelete:
		if stamp := c.Query("expected_updated_at"); stamp != "" {
			expected, err := time.Parse(time.RFC3339Nano, stamp)
			if err != nil {
				return nil, invalid
			}
			if !expected.Equal(row.UpdatedAt.Time) {
				return nil, changed
			}
		}
		return nil, u.trash(ctx, q, user, selection{Images: []uuid.UUID{id}})
	case fiber.MethodPatch:
		return patchImage(c, ctx, q, row)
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

// Thumbnails signs only live covers in this account. Unavailable or foreign
// IDs have no entry, so one deleted image cannot break a whole viewport.
func (u *Uploader) Thumbnails(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, unavailable
	}
	var req struct {
		Images []uuid.UUID `json:"images"`
	}
	if !decodeBody(c, &req, 4096) || len(req.Images) == 0 || len(req.Images) > 48 || !uniqueIDs(req.Images) {
		return nil, invalid
	}
	rows, err := q.GalleryCoverImages(ctx, dbgen.GalleryCoverImagesParams{UserID: user, Environment: u.environment, Images: req.Images})
	if err != nil {
		return nil, err
	}
	links := make(map[string]link, len(rows))
	issued := issueTime()
	for _, row := range rows {
		var resources map[string]resource
		if err = json.Unmarshal(row.Resources, &resources); err != nil {
			return nil, err
		}
		links[row.ID.String()] = u.readLink(row, "thumbnail", "inline", resources["thumbnail"], issued, rand.Text())
	}
	return fiber.Map{"thumbnails": links}, nil
}
