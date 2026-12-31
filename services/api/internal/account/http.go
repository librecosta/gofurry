package account

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	json "encoding/json/v2"
	"errors"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/requestid"
	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/account/membership"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
)

func failure(c fiber.Ctx, status int, code string) error {
	return c.Status(status).JSON(fiber.Map{"error": fiber.Map{"code": status, "message": code}, "request_id": requestid.FromContext(c)})
}

func (s *Service) Private(c fiber.Ctx) error {
	c.Set("Cache-Control", "private, no-store")
	c.Set("Referrer-Policy", "no-referrer")
	if s == nil || s.pool == nil {
		return failure(c, 503, "account_unavailable")
	}
	if string(c.Request().Header.Host()) != s.host || c.Scheme()+"://"+s.host != s.origin {
		return failure(c, 403, "invalid_origin")
	}
	if c.Method() != "GET" && c.Get("Origin") != s.origin {
		return failure(c, 403, "invalid_origin")
	}
	return c.Next()
}

// This precondition catches an old tab submitting after a different login.
// It has no standalone authority and cannot be used as a cookie.
func sessionTag(key []byte) string {
	tag := sha256.Sum256(key)
	return base64.RawURLEncoding.EncodeToString(tag[:])
}

func profile(user dbgen.User, now time.Time) fiber.Map {
	var name *string
	var next *time.Time
	if user.DisplayName.Valid {
		name = &user.DisplayName.String
		until := user.DisplayNameChangedAt.Time.UTC().Add(30 * 24 * time.Hour)
		if now.Before(until) {
			next = &until
		}
	}
	return fiber.Map{
		"authenticated": true, "uid": user.Uid, "display_name": name, "created_at": user.CreatedAt.Time.UTC(),
		"can_change_display_name": next == nil, "next_display_name_change_at": next,
		"membership": membership.Resolve(user.MembershipTier),
	}
}

func sameOriginFetch(c fiber.Ctx) bool {
	site := c.Get("Sec-Fetch-Site")
	return site == "" || site == "same-origin" || site == "none"
}

func (s *Service) Me(c fiber.Ctx) error {
	if s.read(c, sessionCookie) == "" {
		if scope := s.read(c, contentScopeCookie); scope != "" && scope[0] == 'u' {
			s.contentScope(c, false, true)
		}
		return c.JSON(fiber.Map{"authenticated": false})
	}
	if !sameOriginFetch(c) {
		return failure(c, 403, "invalid_origin")
	}
	err := s.access(c, "", "", nil)
	status := c.Response().StatusCode()
	if status == 401 || status == 403 {
		if scope := s.read(c, contentScopeCookie); scope == "" || scope[0] == 'u' {
			s.contentScope(c, false, true)
		}
	}
	return err
}

func decode(c fiber.Ctx, out any) bool {
	return len(c.Body()) <= 8192 && c.Is("json") && json.Unmarshal(c.Body(), out, json.RejectUnknownMembers(true)) == nil
}
func (s *Service) Rename(c fiber.Ctx) error {
	var input struct {
		Name string `json:"display_name"`
	}
	if !decode(c, &input) {
		return failure(c, 400, "invalid_request")
	}
	name, ok := normalize(input.Name)
	if !ok {
		return failure(c, 400, "invalid_display_name")
	}
	return s.access(c, name, "", nil)
}

// GoFurry uses a fixed half-hour window on authoritative product auth_time.
// SDK Recent is a different, five-minute policy. Rotation never resets either.
func recent(authenticated, now time.Time) bool {
	return !now.Before(authenticated) && now.Before(authenticated.Add(30*time.Minute))
}

func (s *Service) Closure(c fiber.Ctx) error {
	var input struct {
		Action  string `json:"action"`
		Confirm bool   `json:"confirm"`
	}
	if !decode(c, &input) || !input.Confirm || (input.Action != "request" && input.Action != "cancel") {
		return failure(c, 400, "invalid_confirmation")
	}
	return s.access(c, "", input.Action, nil)
}

func (s *Service) access(c fiber.Ctx, name, closure string, avatar *avatarAction) error {
	mode := changeProfile
	if name == "" && closure == "" && avatar == nil {
		mode = readProfile
	}
	return s.withSession(c, avatar, mode, closure == "request", func(ctx context.Context, q *dbgen.Queries, a dbgen.AccountLifecycle, decision identity.Identity, tag string) (any, error) {
		id := a.ID
		now := time.Now()
		if closure != "" {
			// Check both issuer time and local time after waiting for the locks.
			if !recent(decision.AuthenticatedAt, decision.CheckedAt) || !recent(decision.AuthenticatedAt, now) {
				return nil, identity.ErrReauthenticate
			}
			until, err := q.SetClosure(ctx, dbgen.SetClosureParams{ID: id, Requested: closure == "request"})
			if errors.Is(err, pgx.ErrNoRows) {
				return nil, errBusy
			}
			if err != nil {
				return nil, err
			}
			if until.Valid {
				if err := q.InvalidateAvatarUploads(ctx, id); err != nil {
					return nil, err
				}
				if err := q.EndUserSessions(ctx, id); err != nil {
					return nil, err
				}
				return fiber.Map{"authenticated": false, "closure_at": until.Time.UTC()}, nil
			}
		} else if a.CloseAt.Valid {
			if name != "" || avatar != nil {
				return nil, errBlocked
			}
			return fiber.Map{"authenticated": false, "closure_at": a.CloseAt.Time.UTC(), "session_tag": tag}, nil
		}
		if name != "" || avatar != nil && !avatar.remove {
			if err := editable(ctx, q, id); err != nil {
				return nil, err
			}
		}
		if avatar != nil {
			u, err := q.LockAvatarUser(ctx, id)
			if err != nil {
				return nil, err
			}
			now = time.Now()
			if !now.Before(decision.ValidUntil) {
				return nil, errBusy
			}
			out, err := s.avatars.change(ctx, q, u, *avatar, now)
			if err == nil && avatar.receipt != "" && !avatar.remove && u.AvatarPrefix.String != avatarPrefix(u.Uid, avatar.id) {
				err = requestPublication(c, ctx, q, id, true)
			}
			return out, err
		}
		u, err := q.GetUser(ctx, id)
		if err != nil {
			return nil, err
		}
		if name != "" {
			if err = checkField(ctx, q, id, "name", name); err != nil {
				return nil, err
			}
			u, err = rename(ctx, q, u, name)
			if err != nil {
				return nil, err
			}
		}
		display, err := q.AccountDisplay(ctx, id)
		if err != nil {
			return nil, err
		}
		if display.NameHidden {
			u.DisplayName.Valid = false
		}
		if display.AvatarHidden {
			u.AvatarPrefix.Valid = false
		}
		result := profile(u, time.Now())
		result["services"] = display
		result["identity_account_url"] = s.identityAccountURL
		result["avatar"] = s.avatars.urls(u.AvatarPrefix)
		result["session_tag"] = tag
		return result, nil
	})
}

type userHandler func(fiber.Ctx, context.Context, *dbgen.Queries, uuid.UUID) (any, error)

// WithUser runs private resource work after authoritative validation, under the
// lifecycle and session locks. Send the response only after a successful commit.
func (s *Service) WithUser(handler userHandler) fiber.Handler {
	return s.withUser(handler, writeSession)
}

// WithRead is for side-effect-free handlers. They may be retried once under
// the account lock if maintenance is due or a visible version changes.
func (s *Service) WithRead(handler userHandler) fiber.Handler {
	return s.withUser(handler, readResources)
}

// WithUploadRead also settles expired reservations before reporting status.
func (s *Service) WithUploadRead(handler userHandler) fiber.Handler {
	return s.withUser(handler, readUploads)
}

// WithGalleryChange refreshes the plan and invalidates paginated manifests
// in the same account transaction as a change to visible resources.
func (s *Service) WithGalleryChange(handler userHandler) fiber.Handler {
	return s.WithUser(func(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID) (any, error) {
		result, err := handler(c, ctx, q, id)
		if err == nil && c.Response().StatusCode() < 400 {
			err = q.GalleryChanged(ctx, id)
		}
		return result, err
	})
}

// WithGalleryStart rate limits attempts before taking the account lock.
func (s *Service) WithGalleryStart(handler userHandler) fiber.Handler {
	return s.withUser(handler, startGallery)
}

func (s *Service) withUser(handler userHandler, mode sessionMode) fiber.Handler {
	return func(c fiber.Ctx) error {
		if !sameOriginFetch(c) {
			return failure(c, 403, "invalid_origin")
		}
		return s.withSession(c, nil, mode, false, func(ctx context.Context, q *dbgen.Queries, a dbgen.AccountLifecycle, _ identity.Identity, tag string) (any, error) {
			if a.CloseAt.Valid {
				return nil, errBlocked
			}
			// A foreground read may have been dispatched by a tab from a previous login.
			if supplied := c.Get("X-GoFurry-Session"); c.Method() == "GET" && supplied != "" && supplied != tag {
				return nil, errBusy
			}
			return handler(c, ctx, q, a.ID)
		})
	}
}

type sessionMode int

const (
	changeProfile sessionMode = iota
	writeSession
	startGallery
	readProfile
	readResources
	readUploads
)

func (s *Service) withSession(c fiber.Ctx, avatar *avatarAction, mode sessionMode, closing bool, apply func(context.Context, *dbgen.Queries, dbgen.AccountLifecycle, identity.Identity, string) (any, error)) error {
	handle := s.read(c, sessionCookie)
	if handle == "" {
		return failure(c, 401, "sign_in_required")
	}
	key := digest(handle)
	tag := sessionTag(key)
	// A failed authority read must still allow scoped local logout.
	if c.Method() == "GET" {
		c.Set("X-GoFurry-Session", tag)
	}
	if c.Method() != "GET" && c.Get("X-GoFurry-Session") != tag {
		return failure(c, 409, "session_changed")
	}
	ctx, cancel := context.WithTimeout(c.Context(), 8*time.Second)
	defer cancel()
	row, decision, err := s.authorize(ctx, key)
	if err != nil {
		switch {
		case errors.Is(err, identity.ErrUncertain):
			return failure(c, 503, "refresh_pending")
		case errors.Is(err, identity.ErrReauthenticate):
			// Refresh recovery ended. Block this generation and revoke the
			// possibly rotated grant through the existing logout worker.
			n, e := dbgen.New(s.pool).QueueSessionRevocation(ctx, dbgen.QueueSessionRevocationParams{Digest: key, Generation: row.Generation})
			if e != nil {
				return failure(c, 503, "authorization_unavailable")
			}
			if n == 0 {
				return failure(c, 409, "session_changed")
			}
			return failure(c, 401, "session_inactive")
		case errors.Is(err, identity.ErrInactive), errors.Is(err, pgx.ErrNoRows):
			if errors.Is(err, identity.ErrInactive) {
				_ = dbgen.New(s.pool).RemoveSession(ctx, dbgen.RemoveSessionParams{Digest: key, Generation: row.Generation})
			}
			return failure(c, 401, "session_inactive")
		case errors.Is(err, identity.ErrConflict):
			return failure(c, 409, "refresh_pending")
		default:
			return failure(c, 503, "authorization_unavailable")
		}
	}
	if mode == startGallery {
		ok, err := s.admitUpload(ctx, "gallery", row.UserID, galleryRequestsPerMinute)
		if err != nil {
			return failure(c, 503, "gallery_upload_unavailable")
		}
		if !ok {
			return failure(c, 429, "upload_rate_limit")
		}
	}
	if avatar != nil {
		if s.avatars == nil {
			return failure(c, 503, "avatar_unavailable")
		}
		if !avatar.remove && avatar.receipt == "" {
			if err := s.admitAvatar(ctx, row.UserID); errors.Is(err, errAvatarLimit) {
				return failure(c, 429, "avatar_upload_limit")
			} else if err != nil {
				return failure(c, 503, "avatar_unavailable")
			}
		}
	}
	var result any
	run := func(q *dbgen.Queries, a dbgen.AccountLifecycle) error {
		var e error
		result, e = apply(ctx, q, a, decision, tag)
		return e
	}
	if mode == readProfile || mode == readResources || mode == readUploads {
		err = s.readSnapshot(ctx, mode, row, decision.ValidUntil, run)
	} else {
		err = errNeedsLock
	}
	if errors.Is(err, errNeedsLock) {
		err = s.locked(ctx, row.UserID, false, func(q *dbgen.Queries, a dbgen.AccountLifecycle) error {
			if a.State != "active" || a.CloseAt.Valid && !time.Now().Before(a.CloseAt.Time) {
				return errBlocked
			}
			id, err := q.LockSession(ctx, dbgen.LockSessionParams{Digest: key, Generation: row.Generation})
			// Another request may have advanced the Vault during online validation.
			// Ask the browser to read again instead of declaring the grant inactive.
			if errors.Is(err, pgx.ErrNoRows) {
				return errBusy
			}
			if err != nil {
				return err
			}
			now := time.Now()
			if id != row.UserID || !now.Before(decision.ValidUntil) {
				return errBusy
			}
			if mode != changeProfile && mode != readProfile {
				if a.CloseAt.Valid {
					return errBlocked
				}
				if err := q.ReviewRetention(ctx, dbgen.ReviewRetentionParams{Owner: a.ID}); err != nil {
					return err
				}
			}
			if mode == readUploads {
				if err := q.ExpireGalleryUploads(ctx, a.ID); err != nil {
					return err
				}
			}
			return run(q, a)
		})
	}
	var problem *fiber.Error
	switch {
	case errors.As(err, &problem):
		return failure(c, problem.Code, problem.Message)
	case errors.Is(err, identity.ErrReauthenticate):
		return failure(c, 401, "reauthentication_required")
	case errors.Is(err, errAvatarProof):
		return failure(c, 400, "invalid_avatar_receipt")
	case errors.Is(err, errAvatarStale):
		return failure(c, 409, "avatar_upload_inactive")
	case errors.Is(err, errAvatarLimit):
		return failure(c, 429, "avatar_daily_limit")
	case errors.Is(err, errCooldown):
		return failure(c, 409, "display_name_cooldown")
	case errors.Is(err, errBusy):
		return failure(c, 409, "session_changed")
	case errors.Is(err, errBlocked):
		return failure(c, 403, "account_unavailable")
	case errors.Is(err, pgx.ErrNoRows):
		return failure(c, 401, "session_inactive")
	case err != nil:
		return failure(c, 503, "account_unavailable")
	}
	if profile, ok := result.(fiber.Map); !closing && ok && profile["closure_at"] != nil {
		s.contentScope(c, true, true)
	}
	if closing {
		s.contentScope(c, false, true)
		s.cookie(c, sessionCookie, "", time.Unix(1, 0))
	} else {
		s.cookie(c, sessionCookie, handle, row.ExpiresAt.Time)
	}
	if prefix, ok := c.Locals(publicationKey{}).(string); ok && s.avatars != nil {
		if err := s.publishMedia(c.Context(), prefix); err != nil {
			return failure(c, 503, "media_publication_pending")
		}
	}
	if r, ok := result.(coverRead); ok {
		return s.serveCover(c, r)
	}
	if result == nil {
		return c.SendStatus(204)
	}
	return c.JSON(result)
}

func (s *Service) Logout(c fiber.Ctx) error {
	handle := s.read(c, sessionCookie)
	if handle == "" {
		s.contentScope(c, false, true)
		return c.SendStatus(204)
	}
	key := digest(handle)
	if c.Get("X-GoFurry-Session") != sessionTag(key) {
		return failure(c, 409, "session_changed")
	}
	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()
	row, err := dbgen.New(s.pool).SignOut(ctx, key)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return failure(c, 503, "logout_unavailable")
	}
	s.contentScope(c, false, true)
	s.cookie(c, sessionCookie, "", time.Unix(1, 0))
	if err == nil {
		_ = s.revoke(ctx, row)
	} // Durable, inaccessible to browsers, retried by maintenance.
	return c.SendStatus(204)
}
