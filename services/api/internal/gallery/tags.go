package gallery

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"slices"
	"strings"
	"unicode"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const (
	maxTags      = 1000
	maxImageTags = 20
)

var missingTag = fiber.NewError(404, "tag_not_found")
var tagLimit = fiber.NewError(409, "image_tag_limit")

func decodeBody(c fiber.Ctx, out any, limit int) bool {
	return c.Get("Content-Encoding") == "" && c.Is("json") && len(c.Body()) <= limit &&
		json.Unmarshal(c.Body(), out, json.RejectUnknownMembers(true)) == nil
}

// WithUser holds the lifecycle lock for the whole count-and-write sequence.
func Tags(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if c.Method() == fiber.MethodGet {
		rows, err := q.ListGalleryTags(ctx, user)
		return fiber.Map{"tags": rows}, err
	}
	var id uuid.UUID
	var err error
	if c.Method() != fiber.MethodPost {
		id, err = uuid.Parse(c.Params("id"))
		if err != nil {
			return nil, invalid
		}
	}
	if c.Method() == fiber.MethodDelete {
		if len(c.Body()) != 0 {
			return nil, invalid
		}
		if err = q.TouchGalleryTagMembers(ctx, dbgen.TouchGalleryTagMembersParams{UserID: user, TagID: id}); err != nil {
			return nil, err
		}
		n, e := q.DeleteGalleryTag(ctx, dbgen.DeleteGalleryTagParams{UserID: user, ID: id})
		if e == nil && n == 0 {
			return nil, missingTag
		}
		return nil, e
	}
	var req struct {
		Name string `json:"name"`
	}
	if !decodeBody(c, &req, 1024) {
		return nil, invalid
	}
	if strings.IndexFunc(req.Name, unicode.IsControl) >= 0 {
		return nil, fiber.NewError(400, "invalid_tag_name")
	}
	name, err := normalizedName(req.Name, 32, "invalid_tag_name")
	if err != nil {
		return nil, err
	}
	var saved any
	if c.Method() == fiber.MethodPost {
		count, e := q.CountGalleryTags(ctx, user)
		if e != nil {
			return nil, e
		}
		if count >= maxTags {
			return nil, fiber.NewError(409, "tag_limit")
		}
		saved, err = q.CreateGalleryTag(ctx, dbgen.CreateGalleryTagParams{UserID: user, Name: name})
	} else {
		saved, err = q.RenameGalleryTag(ctx, dbgen.RenameGalleryTagParams{UserID: user, ID: id, Name: name})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, missingTag
		}
	}
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" && pg.ConstraintName == "gallery_tag_names" {
		return nil, fiber.NewError(409, "tag_name_taken")
	}
	return saved, err
}

func imageTags(ctx context.Context, q *dbgen.Queries, user uuid.UUID, ids []uuid.UUID) (map[uuid.UUID][]uuid.UUID, error) {
	byImage := make(map[uuid.UUID][]uuid.UUID, len(ids))
	if len(ids) == 0 {
		return byImage, nil
	}
	rows, err := q.GalleryImageTags(ctx, dbgen.GalleryImageTagsParams{UserID: user, Images: ids})
	for _, row := range rows {
		byImage[row.ImageID] = append(byImage[row.ImageID], row.TagID)
	}
	return byImage, err
}

func setTags(ctx context.Context, q *dbgen.Queries, user uuid.UUID, images, tags []uuid.UUID, action string) error {
	if len(tags) > maxImageTags {
		return tagLimit
	}
	if !uniqueIDs(tags) {
		return invalid
	}
	if len(tags) > 0 {
		n, err := q.OwnedGalleryTags(ctx, dbgen.OwnedGalleryTagsParams{UserID: user, Tags: tags})
		if err != nil {
			return err
		}
		if int(n) != len(tags) {
			return missingTag
		}
	}
	if action == "add_tags" {
		current, err := imageTags(ctx, q, user, images)
		if err != nil {
			return err
		}
		for _, existing := range current {
			count := len(existing)
			for _, id := range tags {
				if !slices.Contains(existing, id) {
					count++
				}
			}
			if count > maxImageTags {
				return tagLimit
			}
		}
	} else {
		err := q.RemoveGalleryTags(ctx, dbgen.RemoveGalleryTagsParams{UserID: user, Images: images, Tags: tags, ClearAll: action == "replace"})
		if err != nil {
			return err
		}
	}
	if action != "remove_tags" && len(tags) > 0 {
		if err := q.AddGalleryTags(ctx, dbgen.AddGalleryTagsParams{Owner: user, Images: images, Tags: tags}); err != nil {
			return err
		}
	}
	if action == "replace" {
		return nil
	} // The metadata write stamps the image and returns its new version.
	return q.TouchTaggedImages(ctx, dbgen.TouchTaggedImagesParams{UserID: user, Images: images})
}
