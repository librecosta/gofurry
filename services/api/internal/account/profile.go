package account

import (
	"context"
	"crypto/hmac"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func normalizeBio(raw string) (string, bool) {
	text := strings.ReplaceAll(strings.ReplaceAll(raw, "\r\n", "\n"), "\r", "\n")
	if !utf8.ValidString(text) {
		return "", false
	}
	text = strings.TrimSpace(text)
	if utf8.RuneCountInString(text) > 200 || strings.Count(text, "\n") > 4 {
		return "", false
	}
	runes := []rune(text)
	for i, r := range runes {
		if (unicode.IsControl(r) && r != '\n') || strings.ContainsRune("\u00ad\u061c\u200b\u200e\u200f\ufeff", r) || r >= 0x2028 && r <= 0x202e || r >= 0x2060 && r <= 0x206f {
			return "", false
		}
		if r == 0x200c || r == 0x200d {
			if i == 0 || i+1 == len(runes) || unicode.IsSpace(runes[i-1]) || unicode.IsSpace(runes[i+1]) || runes[i-1] == 0x200c || runes[i-1] == 0x200d {
				return "", false
			}
		}
	}
	return text, true
}

// x and y select fractions of the overflow after aspect-preserving cover.
// This representation cannot expose a blank edge, even for a portrait source.
type framing struct {
	Version int        `json:"version"`
	Desktop *placement `json:"desktop"`
	Mobile  *placement `json:"mobile"`
}
type placement struct {
	X    *float64 `json:"x"`
	Y    *float64 `json:"y"`
	Zoom *float64 `json:"zoom"`
}

func (p *placement) valid() bool {
	within := func(v *float64, lo, hi float64) bool { return v != nil && !math.IsNaN(*v) && *v >= lo && *v <= hi }
	return p != nil && within(p.X, 0, 1) && within(p.Y, 0, 1) && within(p.Zoom, 1, 4)
}
func (f *framing) valid() bool {
	return f != nil && f.Version == 1 && f.Desktop.valid() && f.Mobile.valid()
}

func Presentation(_ fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID) (any, error) {
	b, e := q.ReadPresentation(ctx, id)
	return jsontext.Value(b), e
}

func editable(ctx context.Context, q *dbgen.Queries, id uuid.UUID) error {
	if e := q.ProfileLock(ctx, id); e != nil {
		return e
	}
	limited, e := q.ProfileRestricted(ctx, id)
	if e != nil {
		return e
	}
	if limited {
		return fiber.NewError(403, "support_limited")
	}
	return nil
}

func SaveProfile(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID) (any, error) {
	var req struct {
		Bio     *string `json:"bio"`
		Website *string `json:"website"`
	}
	if !decode(c, &req) || (req.Bio == nil) == (req.Website == nil) {
		return nil, fiber.NewError(400, "invalid_profile")
	}
	if req.Website != nil {
		value, err := catalog.ProfileWebsite(*req.Website)
		if err != nil {
			return nil, fiber.NewError(400, "invalid_website")
		}
		if err = checkField(ctx, q, id, "website", value); err != nil {
			return nil, err
		}
		if err = q.SaveWebsite(ctx, dbgen.SaveWebsiteParams{Owner: id, Address: value}); err != nil {
			return nil, err
		}
	} else {
		text, ok := normalizeBio(*req.Bio)
		if !ok {
			return nil, fiber.NewError(400, "invalid_bio")
		}
		if e := checkField(ctx, q, id, "bio", text); e != nil {
			return nil, e
		}
		if err := q.SaveBio(ctx, dbgen.SaveBioParams{Owner: id, Body: text}); err != nil {
			return nil, err
		}
	}
	return Presentation(c, ctx, q, id)
}

type coverRequest struct {
	Revision *int64   `json:"revision"`
	Asset    string   `json:"asset"`
	Framing  *framing `json:"framing"`
	Receipt  string   `json:"receipt"`
	Width    int32    `json:"width"`
	Height   int32    `json:"height"`
}

func (s avatarSigner) coverReceipt(r coverRequest, id uuid.UUID, uid int32, now time.Time) (time.Time, bool) {
	parts := strings.Split(r.Receipt, ".")
	if len(parts) != 8 || r.Width < 1 || r.Height < 1 || r.Width > 2560 || r.Height > 2560 {
		return time.Time{}, false
	}
	issued, e := strconv.ParseInt(parts[5], 10, 64)
	if e != nil || issued <= now.Unix()-900 || issued > now.Unix() {
		return time.Time{}, false
	}
	purpose := fmt.Sprintf("cover-complete-%dx%d", r.Width, r.Height)
	want := s.sign(purpose, id, uid, issued, issued+900)
	return time.Unix(issued+900, 0).UTC(), hmac.Equal([]byte(want), []byte(r.Receipt))
}

func (s *Service) CoverChange(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID) (any, error) {
	var req coverRequest
	invalid := fiber.NewError(400, "invalid_cover")
	conflict := fiber.NewError(409, "cover_changed")
	if s.avatars == nil {
		return nil, fiber.ErrServiceUnavailable
	}
	// Keep removal preconditions in the path. A proxy may discard DELETE bodies.
	if c.Method() == fiber.MethodDelete {
		v, err := strconv.ParseInt(c.Params("revision"), 10, 64)
		if err != nil || v < 0 || len(c.Body()) != 0 {
			return nil, invalid
		}
		req.Revision, req.Asset = &v, c.Params("asset")
	} else if !decode(c, &req) || req.Revision == nil || *req.Revision < 0 {
		return nil, invalid
	}
	if c.Method() != fiber.MethodDelete {
		if err := editable(ctx, q, id); err != nil {
			return nil, err
		}
	}
	state, err := q.CoverState(ctx, id)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	a := s.avatars
	complete := c.Params("upload_id")
	if complete != "" {
		asset, e := uuid.Parse(complete)
		if e != nil || asset.String() != complete || req.Asset != "" || !req.Framing.valid() {
			return nil, invalid
		}
		deadline, ok := a.signer.coverReceipt(req, asset, state.Uid, now)
		if !ok {
			return nil, invalid
		}
		prefix := fmt.Sprintf("%d/cover/%s/", state.Uid, asset)
		if state.CurrentPrefix == prefix {
			return Presentation(c, ctx, q, id)
		}
		if *req.Revision != state.Revision {
			return nil, conflict
		}
		if state.Limited {
			return nil, fiber.NewError(429, "cover_daily_limit")
		}
		n, e := q.ConsumeAvatarUpload(ctx, dbgen.ConsumeAvatarUploadParams{ID: asset, UserID: id, ObjectPrefix: prefix, ConfirmBefore: timestamp(deadline)})
		if e != nil {
			return nil, e
		}
		if n != 1 {
			return nil, conflict
		}
		if e = a.indexImage(ctx, q, id, "cover", prefix, true); e != nil {
			return nil, e
		}
		layout, e := json.Marshal(req.Framing)
		if e != nil {
			return nil, e
		}
		err = q.ReplaceCover(ctx, dbgen.ReplaceCoverParams{Owner: id, CoverPrefix: pgtype.Text{String: prefix, Valid: true}, CoverWidth: pgtype.Int4{Int32: req.Width, Valid: true}, CoverHeight: pgtype.Int4{Int32: req.Height, Valid: true}, Framing: layout})
	} else {
		if req.Receipt != "" || req.Width != 0 || req.Height != 0 {
			return nil, invalid
		}
		if *req.Revision != state.Revision {
			return nil, conflict
		}
		if err = q.CancelCover(ctx, id); err != nil {
			return nil, err
		}
		if c.Method() == fiber.MethodPost {
			if req.Asset != "" || req.Framing != nil {
				return nil, invalid
			}
			if state.Limited {
				return nil, fiber.NewError(429, "cover_daily_limit")
			}
			allowed, e := s.admitUpload(ctx, "cover", id, 3)
			if e != nil {
				return nil, e
			}
			if !allowed {
				return nil, fiber.NewError(429, "cover_upload_limit")
			}
			asset := uuid.NewV7()
			issued := now.Unix() - 2
			deadline := time.Unix(issued+900, 0).UTC()
			grant := a.signer.sign("cover-upload", asset, state.Uid, issued, issued+300)
			prefix := fmt.Sprintf("%d/cover/%s/", state.Uid, asset)
			if err = q.StartAvatarUpload(ctx, dbgen.StartAvatarUploadParams{ID: asset, UserID: id, ObjectPrefix: prefix, ConfirmBefore: timestamp(deadline)}); err != nil {
				return nil, err
			}
			return fiber.Map{"upload_id": asset.String(), "upload_url": a.edgeBase + "/v1/uploads/cover", "upload_token": grant, "confirm_before": deadline}, nil
		}
		if state.CurrentPrefix == "" || strings.Split(state.CurrentPrefix, "/")[2] != req.Asset {
			return nil, conflict
		}
		if c.Method() == fiber.MethodDelete {
			err = q.RemoveCover(ctx, id)
		} else {
			if !req.Framing.valid() {
				return nil, invalid
			}
			layout, e := json.Marshal(req.Framing)
			if e != nil {
				return nil, e
			}
			if e = checkField(ctx, q, id, "cover", state.CurrentPrefix); e != nil {
				return nil, e
			}
			err = q.ReframeCover(ctx, dbgen.ReframeCoverParams{Owner: id, Framing: layout})
		}
	}
	if err != nil {
		return nil, err
	}
	if c.Method() != fiber.MethodDelete {
		if err = requestPublication(c, ctx, q, id, false); err != nil {
			return nil, err
		}
	}
	return Presentation(c, ctx, q, id)
}
