package account

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

// Only the API holds a short Edge read/delete capability. The browser URL
// always checks the live reference and visibility, even for known versions.
type coverRead struct{ prefix, size string }

var coverClient = &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func (a *avatars) coverObject(ctx context.Context, prefix, action string) ([]byte, error) {
	parts := strings.Split(prefix, "/")
	if len(parts) != 4 || parts[1] != "cover" || parts[3] != "" {
		return nil, errAvatarProof
	}
	uid, err := strconv.ParseInt(parts[0], 10, 32)
	if err != nil {
		return nil, err
	}
	asset, err := uuid.Parse(parts[2])
	if err != nil {
		return nil, err
	}
	issued := time.Now().Unix() - 2
	token := a.signer.sign("cover-"+action, asset, int32(uid), issued, issued+30)
	req, err := http.NewRequestWithContext(ctx, "POST", a.edgeBase+"/v1/cover", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	res, err := coverClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if action == "delete" && res.StatusCode == 204 {
		return nil, nil
	}
	if action == "delete" || res.StatusCode != 200 || res.Header.Get("Content-Type") != "image/webp" {
		return nil, errAvatarUnavailable
	}
	const maxSize = 6 << 20
	b, err := io.ReadAll(io.LimitReader(res.Body, maxSize+1))
	if err != nil || len(b) > maxSize || len(b) < 26 {
		return nil, errAvatarUnavailable
	}
	return b, nil
}

func (s *Service) serveCover(c fiber.Ctx, asset coverRead) error {
	if s.avatars == nil {
		return fiber.ErrNotFound
	}
	b, e := s.avatars.coverObject(c.Context(), asset.prefix, "read-"+asset.size)
	if e != nil {
		return fiber.ErrServiceUnavailable
	}
	c.Set("X-Content-Type-Options", "nosniff")
	c.Set("Cross-Origin-Resource-Policy", "same-origin")
	c.Set("Content-Type", "image/webp")
	return c.Send(b)
}

func lookupCover(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, viewer *uuid.UUID) (coverRead, error) {
	uid, e := strconv.ParseInt(c.Params("uid"), 10, 32)
	size := c.Params("size")
	if e != nil || uid <= 0 || (size != "640" && size != "1280" && size != "2560") {
		return coverRead{}, fiber.ErrNotFound
	}
	prefix, e := q.VisibleCover(ctx, dbgen.VisibleCoverParams{Uid: int32(uid), Viewer: viewer, Asset: c.Params("asset")})
	if errors.Is(e, pgx.ErrNoRows) {
		return coverRead{}, fiber.ErrNotFound
	}
	return coverRead{prefix.String, size}, e
}
func OwnCover(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID) (any, error) {
	return lookupCover(c, ctx, q, &id)
}
func (s *Service) PublicCover(c fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()
	v, e := lookupCover(c, ctx, dbgen.New(s.pool), nil)
	if e != nil {
		return e
	}
	return s.serveCover(c, v)
}
