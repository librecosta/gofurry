package account

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var (
	errAvatarLimit       = errors.New("avatar quota reached")
	errAvatarProof       = errors.New("invalid avatar proof")
	errAvatarStale       = errors.New("avatar upload superseded")
	errAvatarUnavailable = errors.New("avatar service unavailable")
)

type avatarStore interface {
	DeleteAvatar(context.Context, string) error
}

type avatars struct {
	signer                avatarSigner
	uploadURL, publicBase string
	store                 avatarStore
}

func (s *Service) ConfigureAvatars(cfg platform.AvatarConfig, store avatarStore) {
	key, _ := base64.RawURLEncoding.DecodeString(cfg.SigningKey) // Validated at configuration load.
	s.avatars = &avatars{signer: avatarSigner{cfg.Environment(), key}, uploadURL: cfg.EdgeBaseURL + "/v1/uploads/avatar", publicBase: cfg.Storage.PublicBaseURL + "/", store: store}
}

func (a *avatars) urls(prefix pgtype.Text) any {
	if a == nil || !prefix.Valid {
		return nil
	}
	base := a.publicBase + prefix.String
	return fiber.Map{"small": base + "64.webp", "medium": base + "256.webp", "large": base + "512.webp"}
}

type avatarAction struct {
	remove  bool
	id      uuid.UUID
	receipt string
}

func (s *Service) Avatar(c fiber.Ctx) error {
	if c.Get("Content-Encoding") != "" {
		return failure(c, 400, "invalid_request")
	}
	action := &avatarAction{remove: c.Method() == fiber.MethodDelete}
	if raw := c.Params("upload_id"); raw != "" {
		var input struct {
			Receipt string `json:"receipt"`
		}
		id, err := uuid.Parse(raw)
		if err != nil || id.String() != raw || id[6]>>4 != 7 || id[8]>>6 != 2 || len(c.BodyRaw()) > 512 || !decode(c, &input) || input.Receipt == "" {
			return failure(c, 400, "invalid_request")
		}
		action.id = id
		action.receipt = input.Receipt
	} else if len(c.BodyRaw()) != 0 {
		return failure(c, 400, "invalid_request")
	}
	return s.access(c, "", "", action)
}

// A Redis-time rolling minute, using the existing bounded script ACL.
func (s *Service) admitAvatar(ctx context.Context, owner uuid.UUID) error {
	if s.cache == nil {
		return errAvatarUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
	defer cancel()
	n, err := s.cache.Eval(ctx, `
local t=redis.call('TIME')
local now=t[1]*1000000+t[2]
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-60000000)
if redis.call('ZCARD',KEYS[1])>=3 then return 0 end
redis.call('ZADD',KEYS[1],now,ARGV[1])
redis.call('EXPIRE',KEYS[1],61)
return 1`, []string{s.cache.Key("avatar", owner.String())}, uuid.NewV7().String()).Int()
	if err != nil {
		return errAvatarUnavailable
	}
	if n != 1 {
		return errAvatarLimit
	}
	return nil
}

func (a *avatars) change(ctx context.Context, q *dbgen.Queries, u dbgen.User, op avatarAction, now time.Time) (fiber.Map, error) {
	if op.remove {
		if err := retireAvatar(ctx, q, u.ID); err != nil {
			return nil, err
		}
		if err := q.ClearAvatar(ctx, u.ID); err != nil {
			return nil, err
		}
		return fiber.Map{"avatar": nil}, nil
	}
	if op.receipt == "" {
		if u.AvatarChanges >= 20 && u.AvatarDay.Valid && u.AvatarDay.Time.Equal(now.UTC().Truncate(24*time.Hour)) {
			return nil, errAvatarLimit
		}
		if err := q.InvalidateAvatarUploads(ctx, u.ID); err != nil {
			return nil, err
		}
		id := uuid.NewV7()
		before := now.UTC().Truncate(time.Second).Add(15 * time.Minute)
		prefix := fmt.Sprintf("%d/avatar/%s/", u.Uid, id)
		if err := q.StartAvatarUpload(ctx, dbgen.StartAvatarUploadParams{ID: id, UserID: u.ID, ObjectPrefix: prefix, ConfirmBefore: timestamp(before)}); err != nil {
			return nil, err
		}
		token := a.signer.sign("avatar-upload", id, u.Uid, now.Unix(), now.Unix()+300)
		return fiber.Map{"upload_id": id.String(), "upload_url": a.uploadURL, "upload_token": token, "expires_at": before.Add(-10 * time.Minute), "confirm_before": before}, nil
	}
	before, ok := a.signer.receipt(op.receipt, op.id, u.Uid, now)
	if !ok {
		return nil, errAvatarProof
	}
	prefix := fmt.Sprintf("%d/avatar/%s/", u.Uid, op.id)
	if u.AvatarPrefix.Valid && u.AvatarPrefix.String == prefix {
		return fiber.Map{"avatar": a.urls(u.AvatarPrefix)}, nil
	}
	n, err := q.ConsumeAvatarUpload(ctx, dbgen.ConsumeAvatarUploadParams{ID: op.id, UserID: u.ID, ObjectPrefix: prefix, ConfirmBefore: timestamp(before)})
	if err != nil {
		return nil, err
	}
	if n != 1 {
		return nil, errAvatarStale
	}
	if err := q.QueueAvatar(ctx, u.ID); err != nil {
		return nil, err
	}
	updated, err := q.ConfirmAvatar(ctx, dbgen.ConfirmAvatarParams{ID: u.ID, AvatarPrefix: pgtype.Text{String: prefix, Valid: true}})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errAvatarLimit
	}
	if err != nil {
		return nil, err
	}
	return fiber.Map{"avatar": a.urls(updated.AvatarPrefix)}, nil
}

func retireAvatar(ctx context.Context, q *dbgen.Queries, id uuid.UUID) error {
	if err := q.InvalidateAvatarUploads(ctx, id); err != nil {
		return err
	}
	return q.QueueAvatar(ctx, id)
}
