package management

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/url"
	"os"
	"slices"
	"strings"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"github.com/librecosta/gofurry/services/api/internal/wallpaper"
)

func requestAsset(c fiber.Ctx, limit int) (io.Reader, error) {
	if c.Request().Header.ContentLength() > limit {
		return nil, fiber.ErrRequestEntityTooLarge
	}
	if c.Request().IsBodyStream() {
		return io.LimitReader(c.Request().BodyStream(), int64(limit)+1), nil
	}
	return bytes.NewReader(c.Body()), nil
}

func assetFailure(err error) error {
	var status *fiber.Error
	switch {
	case errors.As(err, &status):
		return status
	case errors.Is(err, storage.ErrAsset), errors.Is(err, storage.ErrSiteAsset), errors.Is(err, wallpaper.ErrInvalid):
		return fiber.ErrBadRequest
	case errors.Is(err, storage.ErrNotFound), errors.Is(err, pgx.ErrNoRows):
		return fiber.ErrNotFound
	case errors.Is(err, storage.ErrExists):
		return fiber.ErrConflict
	default:
		return failure(err)
	}
}

func (o *Operations) storageRoutes(g fiber.Router, wallpapers *wallpaper.Service) {
	g = g.Group("/storage", func(c fiber.Ctx) error {
		if o.Assets == nil {
			return fiber.ErrServiceUnavailable
		}
		return c.Next()
	})
	g.Get("/objects", func(c fiber.Ctx) error {
		v, err := assetQuery(c, "namespace", "q", "cursor")
		if err != nil {
			return err
		}
		page, err := o.Assets.Browse(c.Context(), v.Get("namespace"), v.Get("q"), v.Get("cursor"))
		if err != nil {
			return assetFailure(err)
		}
		keys := make([]string, 0, len(page.Items))
		for _, item := range page.Items {
			keys = append(keys, item.Key)
		}
		dimensions, err := dbgen.New(o.Pool).AssetDimensions(c.Context(), keys)
		if err != nil {
			return failure(err)
		}
		for _, dim := range dimensions {
			for i := range page.Items {
				if page.Items[i].Key == dim.Key {
					page.Items[i].Width = int(dim.Width)
					page.Items[i].Height = int(dim.Height)
					break
				}
			}
		}
		return c.JSON(page)
	})
	g.Get("/object", func(c fiber.Ctx) error {
		v, err := assetQuery(c, "key")
		if err != nil {
			return err
		}
		key := v.Get("key")
		if !storage.ValidObjectKey(key) {
			return fiber.ErrBadRequest
		}
		obj, err := o.Assets.Head(c.Context(), key)
		if err != nil {
			return assetFailure(err)
		}
		q := dbgen.New(o.Pool)
		refs, err := q.AssetReferences(c.Context(), []string{key})
		if err != nil {
			return failure(err)
		}
		eligible := false
		if storage.ValidGameImageKey(key) && len(refs) == 0 && obj.Owner != "" {
			row, err := q.ReadGameImage(c.Context(), key)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return failure(err)
			}
			eligible = err == nil && row.OwnerToken.String() == obj.Owner
		}
		if storage.ValidPromotionImageKey(key) && len(refs) == 0 && obj.Owner != "" {
			row, err := q.ReadPromotionImage(c.Context(), key)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return failure(err)
			}
			eligible = err == nil && row.OwnerToken.String() == obj.Owner
		}
		return c.JSON(fiber.Map{"object": obj, "references": refs, "deletable": eligible && Current(c).Role == "owner"})
	})
	g.Post("/objects", editOnly, func(c fiber.Ctx) error {
		v, err := assetQuery(c, "namespace")
		if err != nil {
			return err
		}
		select {
		case o.assetSlots <- struct{}{}:
			defer func() { <-o.assetSlots }()
		default:
			return fiber.ErrTooManyRequests
		}
		var object storage.Object
		switch v.Get("namespace") {
		case storage.GameImagePrefix:
			object, err = o.uploadGameImage(c)
		case storage.PromotionImagePrefix:
			object, err = o.uploadPromotionImage(c)
		case "sites/logos/", "sites/covers/":
			kind := storage.SiteLogo
			if v.Get("namespace") == "sites/covers/" {
				kind = storage.SiteCover
			}
			if c.Get("Content-Type") != "image/webp" {
				return fiber.ErrUnsupportedMediaType
			}
			reader, e := requestAsset(c, 4<<20)
			if e != nil {
				return e
			}
			asset, e := o.Assets.ImportSiteAsset(c.Context(), kind, reader, false)
			object, err = asset.Object, e
			object.Width, object.Height = asset.Width, asset.Height
		case "start/backgrounds/":
			preview := c.Get("Content-Type") == "image/webp"
			if !preview && c.Get("Content-Type") != "image/avif" {
				return fiber.ErrUnsupportedMediaType
			}
			limit := wallpaper.MaxImageBytes
			if preview {
				limit = wallpaper.MaxPreviewBytes
			}
			reader, e := requestAsset(c, int(limit))
			if e != nil {
				return e
			}
			file, e := os.CreateTemp("", "gofurry-asset-*")
			if e != nil {
				return failure(e)
			}
			defer os.Remove(file.Name())
			defer file.Close()
			if _, e = io.Copy(file, reader); e != nil {
				return failure(e)
			}
			asset, e := wallpapers.ImportAssetObject(c.Context(), file, c.Get("Content-Type"), preview)
			object, err = storage.Object{Key: asset.Key, URL: asset.URL, Bytes: asset.Bytes, SHA256: asset.SHA256,
				ContentType: asset.ContentType, Width: asset.Width, Height: asset.Height}, e
		default:
			return fiber.ErrBadRequest
		}
		if err != nil {
			return assetFailure(err)
		}
		return c.Status(fiber.StatusCreated).JSON(object)
	})
	g.Delete("/object", ownerOnly, func(c fiber.Ctx) error {
		v, err := assetQuery(c, "key")
		if err != nil {
			return err
		}
		key := v.Get("key")
		promotion := storage.ValidPromotionImageKey(key)
		if !storage.ValidGameImageKey(key) && !promotion {
			return fiber.ErrForbidden
		}
		ctx := c.Context()
		result, err := o.Catalog.Manage(ctx, receipt(c, "storage.delete"), func(ctx context.Context, _ *catalog.Service, q *dbgen.Queries) (catalog.ManagementResult, error) {
			prefix := storage.GameImagePrefix
			if promotion {
				prefix = storage.PromotionImagePrefix
			}
			result := catalog.ManagementResult{Target: strings.SplitN(strings.TrimPrefix(key, prefix), ".", 2)[0], Revision: 1}
			owner, pending, err := lockManagedImage(ctx, q, key, promotion)
			if errors.Is(err, pgx.ErrNoRows) {
				return result, nil
			}
			if err != nil || pending {
				return result, err
			}
			refs, err := q.AssetReferences(ctx, []string{key})
			if err != nil {
				return result, err
			}
			if len(refs) > 0 {
				return result, catalog.ErrConflict
			}
			obj, err := o.Assets.Head(ctx, key)
			if err == nil && obj.Owner != owner {
				return result, catalog.ErrConflict
			}
			if err != nil && !errors.Is(err, storage.ErrNotFound) {
				return result, err
			}
			if promotion {
				return result, q.MarkPromotionImageForDeletion(ctx, key)
			}
			return result, q.MarkGameImageForDeletion(ctx, key)
		})
		if err != nil {
			return assetFailure(err)
		}
		if err := o.reclaimManagedImage(ctx, key, promotion); err != nil {
			return assetFailure(err)
		}
		return c.JSON(result)
	})
}

func lockManagedImage(ctx context.Context, q *dbgen.Queries, key string, promotion bool) (string, bool, error) {
	if promotion {
		row, err := q.LockPromotionImage(ctx, key)
		return row.OwnerToken.String(), row.DeletionPending, err
	}
	row, err := q.LockGameImage(ctx, key)
	return row.OwnerToken.String(), row.DeletionPending, err
}

// A committed registry marker makes the object unavailable for binding and
// lets the same operation resume reclamation after a process or storage failure.
func (o *Operations) reclaimManagedImage(ctx context.Context, key string, promotion bool) error {
	tx, err := o.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	q := dbgen.New(tx)
	owner, pending, err := lockManagedImage(ctx, q, key, promotion)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil || !pending {
		return err
	}
	obj, err := o.Assets.Head(ctx, key)
	if err == nil {
		if obj.Owner != owner {
			return catalog.ErrConflict
		}
		err = o.Assets.DeleteManagedImage(ctx, key, obj.ETag)
	}
	if err != nil && !errors.Is(err, storage.ErrNotFound) {
		return err
	}
	if promotion {
		err = q.ForgetPromotionImage(ctx, key)
	} else {
		err = q.ForgetGameImage(ctx, key)
	}
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (o *Operations) uploadGameImage(c fiber.Ctx) (storage.Object, error) {
	reader, err := requestAsset(c, storage.GameImageInputLimit)
	if err != nil {
		return storage.Object{}, err
	}
	image, err := storage.PrepareGameImage(reader)
	if err != nil {
		return storage.Object{}, err
	}
	ctx := c.Context()
	if _, err = dbgen.New(o.Pool).ReserveGameImage(ctx, dbgen.ReserveGameImageParams{ObjectKey: image.Key, Width: int32(image.Width), Height: int32(image.Height)}); err != nil {
		return storage.Object{}, err
	}
	tx, err := o.Pool.Begin(ctx)
	if err != nil {
		return storage.Object{}, err
	}
	defer tx.Rollback(ctx)
	row, err := dbgen.New(tx).LockGameImage(ctx, image.Key)
	if err != nil {
		return storage.Object{}, err
	}
	if row.DeletionPending {
		return storage.Object{}, catalog.ErrConflict
	}
	object, err := o.Assets.PutGameImage(ctx, image, row.OwnerToken.String())
	if err != nil {
		return storage.Object{}, err
	}
	if err = dbgen.New(tx).MarkGameImageReady(ctx, image.Key); err != nil {
		return storage.Object{}, err
	}
	return object, tx.Commit(ctx)
}

func assetQuery(c fiber.Ctx, allowed ...string) (url.Values, error) {
	raw := c.Request().URI().QueryString()
	if len(raw) > 4096 {
		return nil, fiber.ErrBadRequest
	}
	q, err := url.ParseQuery(string(raw))
	if err != nil {
		return nil, fiber.ErrBadRequest
	}
	for key, values := range q {
		if !slices.Contains(allowed, key) || len(values) != 1 {
			return nil, fiber.ErrBadRequest
		}
	}
	return q, nil
}

func (o *Operations) uploadPromotionImage(c fiber.Ctx) (storage.Object, error) {
	reader, err := requestAsset(c, storage.PromotionImageInputLimit)
	if err != nil {
		return storage.Object{}, err
	}
	image, still, err := storage.PreparePromotionImage(reader)
	if err != nil {
		return storage.Object{}, err
	}
	ctx := c.Context()
	q := dbgen.New(o.Pool)
	assets := []storage.PreparedImage{image}
	if still != nil {
		assets = append([]storage.PreparedImage{*still}, assets...)
	}
	for _, asset := range assets {
		if err = q.ReservePromotionImage(ctx, dbgen.ReservePromotionImageParams{ObjectKey: asset.Key, Width: int32(asset.Width), Height: int32(asset.Height)}); err != nil {
			return storage.Object{}, err
		}
	}
	tx, err := o.Pool.Begin(ctx)
	if err != nil {
		return storage.Object{}, err
	}
	defer tx.Rollback(ctx)
	q = dbgen.New(tx)
	var out storage.Object
	var preview pgtype.Text
	for _, asset := range assets {
		row, e := q.LockPromotionImage(ctx, asset.Key)
		if e != nil {
			return storage.Object{}, e
		}
		if row.DeletionPending {
			return storage.Object{}, catalog.ErrConflict
		}
		out, e = o.Assets.PutPromotionImage(ctx, asset, row.OwnerToken.String())
		if e != nil {
			return storage.Object{}, e
		}
		if err = q.MarkPromotionImageReady(ctx, dbgen.MarkPromotionImageReadyParams{ObjectKey: asset.Key, StillKey: preview}); err != nil {
			return storage.Object{}, err
		}
		if still != nil && asset.Key == still.Key {
			preview = pgtype.Text{String: still.Key, Valid: true}
		}
	}
	return out, tx.Commit(ctx)
}
