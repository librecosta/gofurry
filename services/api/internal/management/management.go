// Package management builds only the separate private App. Never mount it on Public.
package management

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"net/http"
	"strings"
	"sync/atomic"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"github.com/gofiber/fiber/v3/middleware/requestid"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/middleware"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/wallpaper"
	"github.com/rs/zerolog"
)

type actorKey struct{}
type invalidIDKey struct{}

func Current(c fiber.Ctx) wallpaper.Actor { return fiber.Locals[wallpaper.Actor](c, actorKey{}) }
func New(logger zerolog.Logger, cfg platform.Config, service *wallpaper.Service, operations ...*Operations) *fiber.App {
	var listening atomic.Bool
	app := fiber.New(fiber.Config{AppName: "gofurry-management", JSONEncoder: platform.MarshalJSON, JSONDecoder: platform.UnmarshalJSON, ErrorHandler: ErrorHandler,
		ReadTimeout: 30 * time.Second, WriteTimeout: 120 * time.Second, IdleTimeout: 15 * time.Second, BodyLimit: 64 << 20, StreamRequestBody: true, DisablePreParseMultipartForm: true, Concurrency: 16, TrustProxy: false, EnableIPValidation: true})
	app.Use(func(c fiber.Ctx) error {
		c.Set("Cache-Control", "no-store")
		raw := c.Get("X-Request-ID")
		id, e := uuid.Parse(raw)
		if e != nil || raw != id.String() || id == uuid.Nil() {
			fiber.Locals[bool](c, invalidIDKey{}, true)
			c.Request().Header.Set("X-Request-ID", uuid.NewV7().String())
		}
		return c.Next()
	})
	middleware.Register(app, logger, cfg.Logging.SlowRequest)
	app.Hooks().OnListen(func(fiber.ListenData) error {
		listening.Store(true)
		logger.Info().Msg("management listening")
		return nil
	})
	app.Hooks().OnPreShutdown(func() error { listening.Store(false); logger.Info().Msg("management draining"); return nil })
	// Keep the anonymous and inventory budget independent of authenticated Admin work.
	admin := adminCredential(cfg)
	app.Use(limiter.New(limiter.Config{Max: 120, Expiration: time.Minute, Next: admin,
		KeyGenerator: func(fiber.Ctx) string { return "management" }}))
	var ops *Operations
	if len(operations) > 0 {
		ops = operations[0]
	}
	if ops != nil && ops.Pool != nil && cfg.Management != nil && cfg.Management.HarvestSourceToken != "" {
		registerHarvestInventory(app, dbgen.New(ops.Pool), cfg.Management.HarvestSourceToken)
	}
	app.Use(authenticate(admin))
	app.Use(func(c fiber.Ctx) error {
		c.Set("Cache-Control", "no-store")
		ctx, cancel := context.WithTimeout(c.Context(), 90*time.Second)
		defer cancel()
		c.SetContext(ctx)
		return c.Next()
	})
	app.Get("/internal/v1/readyz", func(c fiber.Ctx) error {
		if !listening.Load() || service.Ready(c.Context()) != nil || ops != nil && !ops.ready(c.Context()) {
			return fiber.ErrServiceUnavailable
		}
		return c.JSON(fiber.Map{"ready": true})
	})
	registerWallpapers(app, service)
	if ops != nil {
		ops.register(app)
		ops.storageRoutes(app.Group("/internal/v1/ops"), service)
		ops.gameNews(app.Group("/internal/v1/ops"))
		ops.advertisingRoutes(app.Group("/internal/v1/ops"))
		ops.steamFacts(app.Group("/internal/v1/ops"))
	}
	app.Use(func(fiber.Ctx) error { return fiber.ErrNotFound })
	return app
}
func adminCredential(cfg platform.Config) func(fiber.Ctx) bool {
	expected := ""
	if cfg.Management != nil {
		expected = cfg.Management.Token
	}
	want := sha256.Sum256([]byte(expected))
	return func(c fiber.Ctx) bool {
		value := c.Get("Authorization")
		supplied, ok := strings.CutPrefix(value, "Bearer ")
		got := sha256.Sum256([]byte(supplied))
		return expected != "" && ok && len(supplied) == len(expected) && subtle.ConstantTimeCompare(got[:], want[:]) == 1
	}
}

func authenticate(admin func(fiber.Ctx) bool) fiber.Handler {
	return func(c fiber.Ctx) error {
		if !admin(c) {
			return fiber.ErrUnauthorized
		}
		if c.Request().URI().QueryArgs().Has("token") || c.Request().URI().QueryArgs().Has("access_token") {
			return fiber.ErrBadRequest
		}
		if c.Get("Content-Encoding") != "" {
			return fiber.ErrUnsupportedMediaType
		}
		// These are trusted-service assertions, never independently trusted credentials.
		id, e := uuid.Parse(c.Get("X-LC-Actor-ID"))
		name := c.Get("X-LC-Actor-Name")
		role := c.Get("X-LC-Actor-Role")
		if e != nil || id == uuid.Nil() || !wallpaper.BoundedText(name, 80, true) || strings.TrimSpace(name) == "" || (role != "owner" && role != "developer" && role != "operator") || fiber.Locals[bool](c, invalidIDKey{}) {
			return fiber.ErrBadRequest
		}
		fiber.Locals[wallpaper.Actor](c, actorKey{}, wallpaper.Actor{ID: &id, Name: name, Role: role, RequestID: requestid.FromContext(c)})
		return c.Next()
	}
}
func ErrorHandler(c fiber.Ctx, err error) error {
	code := 500
	var he *fiber.Error
	if errors.As(err, &he) {
		code = he.Code
	}
	message := http.StatusText(code)
	if he != nil && (code == fiber.StatusUnprocessableEntity || code == fiber.StatusConflict) {
		message = he.Message
	}
	return c.Status(code).JSON(fiber.Map{"error": fiber.Map{"code": code, "message": message}, "request_id": requestid.FromContext(c)})
}
