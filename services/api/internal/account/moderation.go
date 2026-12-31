package account

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	json "encoding/json/v2"
	"image"
	"image/jpeg"
	"io"
	"math"
	"net/http"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"golang.org/x/image/webp"
)

func checkField(ctx context.Context, q *dbgen.Queries, person uuid.UUID, field, value string) error {
	if value == "" {
		return nil
	}
	if err := editable(ctx, q, person); err != nil {
		return err
	}
	blocked, err := q.FieldBlocked(ctx, dbgen.FieldBlockedParams{Person: person, Field: field, Value: value})
	if err != nil {
		return err
	}
	if blocked {
		return fiber.NewError(403, "support_limited")
	}
	return nil
}

// Only server-selected immutable renditions, never addresses supplied by reporters.
func (a *avatars) rendition(ctx context.Context, field, prefix string) ([]byte, error) {
	if a == nil {
		return nil, errAvatarUnavailable
	}
	if field == "cover" {
		return a.coverObject(ctx, prefix, "read-640")
	}
	if field != "avatar" {
		return nil, errAvatarProof
	}
	req, err := http.NewRequestWithContext(ctx, "GET", a.publicBase+prefix+"256.webp", nil)
	if err != nil {
		return nil, err
	}
	res, err := coverClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, errAvatarUnavailable
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil || len(b) >= 1<<20 {
		return nil, errAvatarUnavailable
	}
	if _, err = webp.DecodeConfig(bytes.NewReader(b)); err != nil {
		return nil, err
	}
	return b, nil
}

func (a *avatars) indexImage(ctx context.Context, q *dbgen.Queries, id uuid.UUID, field, prefix string, confirm bool) error {
	b, err := a.rendition(ctx, field, prefix)
	if err != nil {
		return errAvatarUnavailable
	}
	sum := sha256.Sum256(b)
	if err = q.RememberImage(ctx, dbgen.RememberImageParams{Prefix: prefix, Digest: hex.EncodeToString(sum[:])}); err != nil {
		return err
	}
	if confirm {
		return checkField(ctx, q, id, field, prefix)
	}
	return nil
}

// Existing assets predate fingerprinting. Register their exact rendition
// before moderating it, in the same transaction as the version check.
func (s *Service) IndexProfileImage(ctx context.Context, q *dbgen.Queries, img dbgen.ModerationImageRow, field string) error {
	return s.avatars.indexImage(ctx, q, uuid.Nil(), field, img.Prefix.String, false)
}

// A report preserves only the rendered desktop crop, never the full cover.
func (s *Service) ProfilePreview(ctx context.Context, img dbgen.ModerationImageRow) ([]byte, error) {
	field := "avatar"
	if bytes.Contains([]byte(img.Prefix.String), []byte("/cover/")) {
		field = "cover"
	}
	b, err := s.avatars.rendition(ctx, field, img.Prefix.String)
	if err != nil {
		return nil, err
	}
	src, err := webp.Decode(bytes.NewReader(b))
	if err != nil {
		return nil, err
	}
	if field == "cover" {
		var f framing
		if json.Unmarshal(img.Framing, &f) != nil || !f.valid() {
			return nil, errAvatarProof
		}
		p := f.Desktop
		w, h := float64(src.Bounds().Dx()), float64(src.Bounds().Dy())
		width := math.Min(w, h*3.5) / *p.Zoom
		height := width / 3.5
		x, y := int(math.Round((w-width)**p.X)), int(math.Round((h-height)**p.Y))
		crop := image.Rect(x, y, x+max(1, int(width)), y+max(1, int(height)))
		sub, ok := src.(interface {
			SubImage(image.Rectangle) image.Image
		})
		if !ok {
			return nil, errAvatarProof
		}
		src = sub.SubImage(crop)
	}
	var out bytes.Buffer
	if err = jpeg.Encode(&out, src, &jpeg.Options{Quality: 88}); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}
