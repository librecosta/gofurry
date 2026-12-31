package routers

import (
	"context"
	"crypto/hmac"
	json "encoding/json/v2"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"github.com/librecosta/gofurry/services/api/internal/account"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/gallery"
	"github.com/librecosta/gofurry/services/api/internal/handlers"
	"github.com/librecosta/gofurry/services/api/internal/middleware"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
	"github.com/rs/zerolog"
)

func RegisterAccounts(app *fiber.App, s *account.Service, config *platform.GalleryConfig, webToken, assets string, state *platform.Valkey, logger zerolog.Logger) {
	private := s.Private
	admit, visitor, capacity := middleware.PublicReadLimit(state, "community", webToken, logger)
	app.Post("/api/v1/community", admit, visitor, capacity, s.Community(webToken, assets))
	app.Get("/api/v1/auth/login", private, s.Login)
	app.Get(account.CallbackPath, private, s.Callback)
	app.Post("/api/v1/auth/logout", private, s.Logout)
	app.Get("/api/v1/me", private, s.Me)
	app.Post("/api/v1/support", private, s.Ticket)
	app.Post("/api/v1/support/files", private, s.TicketFile)
	app.Get("/api/v1/me/notifications", private, s.WithRead(account.Notifications))
	app.Post("/api/v1/me/notifications", private, s.WithUser(account.Notifications))
	app.Patch("/api/v1/me/display-name", private, s.Rename)
	app.Post("/api/v1/me/closure", private, s.Closure)
	app.Post("/api/v1/me/avatar/uploads", private, s.Avatar)
	app.Post("/api/v1/me/avatar/uploads/:upload_id/complete", private, s.Avatar)
	app.Delete("/api/v1/me/avatar", private, s.Avatar)
	app.Get("/api/v1/me/profile", private, s.WithRead(account.Presentation))
	app.Patch("/api/v1/me/profile", private, s.WithUser(account.SaveProfile))
	const cover = "/api/v1/me/cover"
	app.Post(cover+"/uploads", private, s.WithUser(s.CoverChange))
	app.Post(cover+"/uploads/:upload_id/complete", private, s.WithUser(s.CoverChange))
	app.Patch(cover, private, s.WithUser(s.CoverChange))
	app.Delete(cover+"/:asset/:revision", private, s.WithUser(s.CoverChange))
	app.Get(cover+"/:uid/:asset/:size", private, s.WithRead(account.OwnCover))
	app.Get("/api/v1/profile-avatar/:owner/avatar/:asset/:file", private, s.PublicAvatar)
	app.Get("/api/v1/profile-cover/:uid/:asset/:size", private, s.PublicCover)

	var uploader *gallery.Uploader
	if config != nil && config.Storage != nil {
		uploader = gallery.NewUploader(config)
	}
	app.Post("/api/v1/gallery/albums", private, s.WithUser(gallery.PermitWrite(uploader.Collections)))
	app.Post("/api/v1/gallery/shares", private, s.WithUser(gallery.PermitWrite(uploader.Collections)))
	const folders = "/api/v1/gallery/folders"
	app.Get(folders, private, s.WithRead(uploader.List))
	app.Post(folders, private, s.WithGalleryChange(gallery.PermitWrite(gallery.Save)))
	app.Patch(folders+"/:id", private, s.WithGalleryChange(gallery.PermitWrite(gallery.Save)))
	app.Delete(folders+"/:id", private, s.WithGalleryChange(uploader.Delete))

	const uploads = "/api/v1/gallery/uploads"
	app.Get("/api/v1/gallery/storage", private, s.WithUploadRead(uploader.Storage))
	app.Post(uploads, private, s.WithGalleryStart(gallery.PermitWrite(uploader.Start)))
	app.Post(uploads+"/:id/complete", private, s.WithGalleryChange(gallery.PermitWrite(uploader.Complete)))
	app.Get(uploads+"/:id", private, s.WithUploadRead(gallery.Intent))
	app.Delete(uploads+"/:id", private, s.WithUser(gallery.Cancel))

	const tags = "/api/v1/gallery/tags"
	app.Get(tags, private, s.WithRead(gallery.Tags))
	app.Post(tags, private, s.WithGalleryChange(gallery.PermitWrite(gallery.Tags)))
	app.Patch(tags+"/:id", private, s.WithGalleryChange(gallery.PermitWrite(gallery.Tags)))
	app.Delete(tags+"/:id", private, s.WithGalleryChange(gallery.PermitWrite(gallery.Tags)))

	const images = "/api/v1/gallery/images"
	app.Post(images+"/thumbnails", private, s.WithRead(uploader.Thumbnails))
	app.Get(images+"/options", private, s.WithRead(uploader.Options))
	app.Post(images+"/protection", private, s.WithGalleryChange(gallery.PermitWrite(uploader.Protect)))
	app.Post(images+"/lifecycle", private, s.WithUser(gallery.PermitWrite(uploader.Lifecycle)))
	app.Post(images+"/manifest", private, s.WithUser(uploader.Manifest))
	app.Post(images+"/batch", private, s.WithGalleryChange(gallery.PermitWrite(uploader.Batch)))
	app.Get(images, private, s.WithRead(uploader.Images))
	app.Get(images+"/:id/access", private, s.WithRead(uploader.Image))
	app.Patch(images+"/:id", private, s.WithGalleryChange(gallery.PermitWrite(uploader.Image)))
	app.Delete(images+"/:id", private, s.WithGalleryChange(gallery.PermitWrite(uploader.Image)))
}

func registerURLs(v1 fiber.Router, visibility, backgrounds, suggestions, location, weather, cities, nearestCity fiber.Handler, shared *platform.Valkey, directory *catalog.Service, yearbooks *yearbook.Service, discovery *navigation.Service, interactions fiber.Handler, interactionsEnabled bool, market catalog.ChannelMarket, showcase fiber.Handler, webReadToken string, logger zerolog.Logger) {
	v1.Get("/status", handlers.Status)
	catalogGet := func(scope string) func(string, fiber.Handler) {
		admit, visitor, capacity := middleware.PublicReadLimit(shared, scope, webReadToken, logger)
		return func(path string, handler fiber.Handler) { v1.Get(path, admit, visitor, capacity, visibility, handler) }
	}
	admit, visitor, capacity := middleware.PublicReadLimit(shared, "sitemap", webReadToken, logger)
	v1.Get("/catalog/sitemap", admit, visitor, capacity, handlers.Sitemap(directory, market))
	catalogGet("homepage-editorial")("/announcements", handlers.Announcements(directory))
	sites, games := catalogGet("sites"), catalogGet("games")
	sites("/sites/:publicID/yearbooks", handlers.Yearbooks(yearbooks))
	sites("/sites/:publicID/yearbooks/:year", handlers.Yearbook(yearbooks))
	// Per-client and deployment-wide bounds also cover cache misses/unique queries.
	limited := func(max int, key func(fiber.Ctx) string) fiber.Handler {
		return limiter.New(limiter.Config{Max: max, Expiration: time.Minute, KeyGenerator: key,
			LimitReached: func(c fiber.Ctx) error {
				c.Set("Cache-Control", "no-store")
				c.Set("Retry-After", "60")
				return fiber.ErrTooManyRequests
			},
		})
	}
	catalogGet("homepage-editorial")("/homepage/editorial", handlers.HomepageEditorial(discovery))
	// Valkey enforces the shared per-IP and global interaction budgets. The
	// local prefilter is global only and does not persist client identifiers.
	interactionAdmission := limited(900, func(fiber.Ctx) string { return "navigation-interaction" })
	v1.Post("/sites/:publicID/interactions", interactionAdmission, visibility, interactions)
	v1.Post("/games/:publicID/interactions", interactionAdmission, visibility, interactions)
	sites("/sites/discovery", handlers.NavigationHome(discovery))
	sites("/sites/random", handlers.NavigationRandom(discovery))
	sites("/sites/directory", handlers.NavigationDirectory(discovery))
	sites("/sites/search", handlers.NavigationSearch(discovery))
	sites("/sites/yearbook", handlers.ChannelYearbook(directory.SitesYearbook))
	sites("/sites/yearbook/:section", handlers.YearbookSection(func(ctx context.Context, query catalog.ChannelYearbookQuery) (any, error) {
		return directory.SitesYearbookSection(ctx, market, query)
	}))
	sites("/sites/:publicID", handlers.SiteDetail(directory, discovery, yearbooks, interactionsEnabled))
	games("/games/showcase", showcase)
	games("/games/random", handlers.RandomGame(directory, market))
	games("/games/rankings/players", handlers.GameRankings(directory, market, true))
	games("/games/rankings/market", handlers.GameRankings(directory, market, false))
	games("/games/discovery", handlers.GameChannel(directory, market, "home"))
	games("/games/directory", handlers.GameChannel(directory, market, "directory"))
	games("/games/calendar", handlers.GameCalendar(directory, market))
	games("/games/calendar/tba", handlers.GameCalendarTBA(directory, market))
	games("/games/events/:publicID", handlers.GameEvent(directory, market))
	games("/games/collections", handlers.GameChannel(directory, market, "collections"))
	games("/games/collections/:publicID", handlers.GameChannel(directory, market, "members"))
	games("/games/yearbook", handlers.ChannelYearbook(func(ctx context.Context, year int32) (catalog.GamesYearbook, error) {
		return directory.GamesYearbook(ctx, year, market)
	}))
	games("/games/yearbook/:section", handlers.YearbookSection(func(ctx context.Context, query catalog.ChannelYearbookQuery) (any, error) {
		return directory.GamesYearbookSection(ctx, market, query)
	}))
	games("/games/:publicID/insights", handlers.GameProfileSecondary(directory, market, false))
	games("/games/:publicID/gallery", handlers.GameGallery(directory))
	games("/games/:publicID/news", handlers.GameProfileSecondary(directory, market, true))
	games("/games/:publicID/news/:article", handlers.GameNewsArticle(directory, market))
	games("/games/:publicID", handlers.GameProfile(directory, market))
	publicBackgrounds := v1.Group("/start/backgrounds", limited(600, func(fiber.Ctx) string { return "backgrounds" }), limited(120, func(c fiber.Ctx) string { return c.IP() }))
	publicBackgrounds.Get("/", backgrounds)
	publicBackgrounds.Get("/random", backgrounds)
	publicBackgrounds.Get("/:id", backgrounds)
	v1.Get("/start/search/suggestions", limited(240, func(fiber.Ctx) string { return "suggestions" }), limited(60, func(c fiber.Ctx) string { return c.IP() }), middleware.ValkeyLimit(shared, "suggestions", 240, 60), suggestions)
	v1.Get("/start/location", limited(600, func(fiber.Ctx) string { return "location" }), limited(30, func(c fiber.Ctx) string { return c.IP() }), location)
	v1.Get("/start/weather", limited(120, func(fiber.Ctx) string { return "weather" }), limited(20, func(c fiber.Ctx) string { return c.IP() }), middleware.ValkeyLimit(shared, "weather", 120, 20), weather)
	v1.Get("/start/cities", limited(240, func(fiber.Ctx) string { return "cities" }), limited(40, func(c fiber.Ctx) string { return c.IP() }), cities)
	v1.Post("/start/cities/nearest", limited(60, func(fiber.Ctx) string { return "nearest-city" }), limited(6, func(c fiber.Ctx) string { return c.IP() }), nearestCity)
}

func RegisterAdvertising(app *fiber.App, visibility fiber.Handler, shared *platform.Valkey, webReadToken string, logger zerolog.Logger, deliver, interaction fiber.Handler) {
	admit, visitor, capacity := middleware.PublicReadLimit(shared, "advertising", webReadToken, logger)
	app.Get("/api/v1/advertising", admit, visitor, capacity, visibility, deliver)
	app.Post("/api/v1/advertising/interactions", limiter.New(limiter.Config{Max: 900, Expiration: time.Minute,
		KeyGenerator: func(fiber.Ctx) string { return "advertising-interaction" }}), visibility, interaction)
}
func RegisterGuest(app *fiber.App, u *gallery.Uploader, pool *pgxpool.Pool, shared *platform.Valkey, token string, logger zerolog.Logger) {
	admit, visitor, link, capacity := middleware.ShareReadLimit(shared, token, logger, func(c fiber.Ctx) string {
		r := fiber.Locals[gallery.GuestRequest](c, "guest-request")
		if r.Action == "download" && r.Password == "" {
			return r.Slug
		}
		return ""
	})
	passwords := limiter.New(limiter.Config{Max: 8, Expiration: time.Minute, KeyGenerator: func(c fiber.Ctx) string { return c.Get("X-GoFurry-Read-Client") }})
	app.Post("/api/v1/shared", func(c fiber.Ctx) error {
		c.Set("Cache-Control", "private, no-store")
		if token == "" || !hmac.Equal([]byte(c.Get("Authorization")), []byte("Bearer "+token)) {
			return fiber.ErrNotFound
		}
		var r gallery.GuestRequest
		if len(c.Body()) <= 2048 && json.Unmarshal(c.Body(), &r, json.RejectUnknownMembers(true)) == nil && r.Valid() {
			fiber.Locals(c, "guest-request", r)
		}
		return c.Next()
	}, admit, visitor, link, capacity, func(c fiber.Ctx) error {
		r := fiber.Locals[gallery.GuestRequest](c, "guest-request")
		if r.Slug == "" {
			return fiber.ErrBadRequest
		}
		if r.Password != "" {
			return passwords(c)
		}
		return c.Next()
	}, func(c fiber.Ctx) error {
		r := fiber.Locals[gallery.GuestRequest](c, "guest-request")
		ctx, cancel := context.WithTimeout(c.Context(), 6*time.Second)
		defer cancel()
		v, e := u.Guest(ctx, dbgen.New(pool), r, c.Get("X-GoFurry-Content-Mode") == "NSFW")
		if e != nil {
			return fiber.ErrServiceUnavailable
		}
		return c.JSON(v)
	})
}
