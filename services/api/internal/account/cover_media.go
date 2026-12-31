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

// The editor alone may read the private source. Public pages use CDN renditions.
type coverRead struct{ prefix, size string }

var coverClient = &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func (a *avatars) mediaObject(ctx context.Context, prefix, action string) ([]byte, error) {
	parts := strings.Split(prefix, "/")
	if len(parts) != 4 || (parts[1] != "cover" && parts[1] != "avatar") || parts[3] != "" {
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
	token := a.signer.sign(parts[1]+"-"+action, asset, int32(uid), issued, issued+30)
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
	if !strings.HasPrefix(action, "read-") && res.StatusCode == 204 {
		return nil, nil
	}
	if !strings.HasPrefix(action, "read-") || res.StatusCode != 200 || res.Header.Get("Content-Type") != "image/webp" {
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
	b, e := s.avatars.mediaObject(c.Context(), asset.prefix, "read-"+asset.size)
	if e != nil {
		return fiber.ErrServiceUnavailable
	}
	c.Set("X-Content-Type-Options", "nosniff")
	c.Set("Cross-Origin-Resource-Policy", "same-origin")
	c.Set("Content-Type", "image/webp")
	return c.Send(b)
}

func OwnCover(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, viewer uuid.UUID) (any, error) {
	uid, e := strconv.ParseInt(c.Params("uid"), 10, 32)
	size := c.Params("size")
	if e != nil || uid <= 0 || (size != "640" && size != "1280" && size != "2560") {
		return coverRead{}, fiber.ErrNotFound
	}
	prefix, e := q.EditableCover(ctx, dbgen.EditableCoverParams{Uid: int32(uid), Viewer: viewer, Asset: c.Params("asset")})
	if errors.Is(e, pgx.ErrNoRows) {
		return coverRead{}, fiber.ErrNotFound
	}
	return coverRead{prefix.String, size}, e
}
