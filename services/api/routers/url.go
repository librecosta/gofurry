package routers

import (
	"context"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/handlers"
	"github.com/librecosta/gofurry/services/api/internal/middleware"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
	"github.com/redis/go-redis/v9"
	"github.com/rs/zerolog"
)

func registerURLs(v1 fiber.Router, visibility, backgrounds, suggestions, location, weather, cities, nearestCity fiber.Handler, shared *redis.Client, region string, directory *catalog.Service, yearbooks *yearbook.Service, discovery *navigation.Service, interactions fiber.Handler, interactionsEnabled bool, market catalog.ChannelMarket, showcase fiber.Handler, webReadToken string, logger zerolog.Logger) {
	v1.Get("/status", handlers.Status)
	catalogGet := func(scope string) func(string, fiber.Handler) {
		admit, visitor, capacity := middleware.PublicReadLimit(shared, region, scope, webReadToken, logger)
		return func(path string, handler fiber.Handler) { v1.Get(path, admit, visitor, capacity, visibility, handler) }
	}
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
	catalogGet("homepage-editorial")("/homepage/editorial", handlers.HomepageEditorial(discovery, region))
	// Redis enforces the shared per-IP and global interaction budgets. The
	// local prefilter is global only and does not persist client identifiers.
	interactionAdmission := limited(900, func(fiber.Ctx) string { return "navigation-interaction" })
	v1.Post("/sites/:publicID/interactions", interactionAdmission, visibility, interactions)
	v1.Post("/games/:publicID/interactions", interactionAdmission, visibility, interactions)
	sites("/sites/discovery", handlers.NavigationHome(discovery))
	sites("/sites/random", handlers.NavigationRandom(discovery))
	sites("/sites/directory", handlers.NavigationDirectory(discovery, region))
	sites("/sites/search", handlers.NavigationSearch(discovery, region))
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
		return directory.GamesYearbook(ctx, year, market.Egress)
	}))
	games("/games/yearbook/:section", handlers.YearbookSection(func(ctx context.Context, query catalog.ChannelYearbookQuery) (any, error) {
		return directory.GamesYearbookSection(ctx, market, query)
	}))
	games("/games/:publicID/insights", handlers.GameProfileSecondary(directory, market, false))
	games("/games/:publicID/gallery", handlers.GameGallery(directory, market))
	games("/games/:publicID/news", handlers.GameProfileSecondary(directory, market, true))
	games("/games/:publicID/news/:article", handlers.GameNewsArticle(directory, market))
	games("/games/:publicID", handlers.GameProfile(directory, market))
	publicBackgrounds := v1.Group("/start/backgrounds", limited(600, func(fiber.Ctx) string { return "backgrounds" }), limited(120, func(c fiber.Ctx) string { return c.IP() }))
	publicBackgrounds.Get("/", backgrounds)
	publicBackgrounds.Get("/random", backgrounds)
	publicBackgrounds.Get("/:id", backgrounds)
	v1.Get("/start/search/suggestions", limited(240, func(fiber.Ctx) string { return "suggestions" }), limited(60, func(c fiber.Ctx) string { return c.IP() }), middleware.RedisLimit(shared, region, "suggestions", 240, 60), suggestions)
	v1.Get("/start/location", limited(600, func(fiber.Ctx) string { return "location" }), limited(30, func(c fiber.Ctx) string { return c.IP() }), location)
	v1.Get("/start/weather", limited(120, func(fiber.Ctx) string { return "weather" }), limited(20, func(c fiber.Ctx) string { return c.IP() }), middleware.RedisLimit(shared, region, "weather", 120, 20), weather)
	v1.Get("/start/cities", limited(240, func(fiber.Ctx) string { return "cities" }), limited(40, func(c fiber.Ctx) string { return c.IP() }), cities)
	v1.Post("/start/cities/nearest", limited(60, func(fiber.Ctx) string { return "nearest-city" }), limited(6, func(c fiber.Ctx) string { return c.IP() }), nearestCity)
}

func RegisterAdvertising(app *fiber.App, visibility fiber.Handler, shared *redis.Client, region, webReadToken string, logger zerolog.Logger, deliver, interaction fiber.Handler) {
	admit, visitor, capacity := middleware.PublicReadLimit(shared, region, "advertising", webReadToken, logger)
	app.Get("/api/v1/advertising", admit, visitor, capacity, visibility, deliver)
	app.Post("/api/v1/advertising/interactions", limiter.New(limiter.Config{Max: 900, Expiration: time.Minute,
		KeyGenerator: func(fiber.Ctx) string { return "advertising-interaction" }}), visibility, interaction)
}
