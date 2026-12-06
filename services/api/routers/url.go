package routers

import (
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/handlers"
	"github.com/librecosta/gofurry/services/api/internal/middleware"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
	"github.com/redis/go-redis/v9"
)

func registerURLs(v1 fiber.Router, backgrounds, suggestions, location, weather, cities, nearestCity fiber.Handler, shared *redis.Client, region string, directory *catalog.Service, yearbooks *yearbook.Service, discovery *navigation.Service, interactions fiber.Handler, interactionsEnabled bool, market catalog.ChannelMarket) {
	v1.Get("/status", handlers.Status)
	v1.Get("/sites/:publicID/yearbooks", handlers.Yearbooks(yearbooks))
	v1.Get("/sites/:publicID/yearbooks/:year", handlers.Yearbook(yearbooks))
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
	v1.Get("/homepage/editorial", limited(600, func(fiber.Ctx) string { return "homepage-editorial" }),
		limited(120, func(c fiber.Ctx) string { return c.IP() }), middleware.RedisLimit(shared, region, "homepage-editorial", 600, 120),
		handlers.HomepageEditorial(discovery, region))
	// Redis enforces the shared per-IP and global interaction budgets. The
	// local prefilter is global only and does not persist client identifiers.
	v1.Post("/sites/:publicID/interactions", limited(900, func(fiber.Ctx) string { return "site-interaction" }), interactions)
	for _, route := range []struct {
		path         string
		page, detail fiber.Handler
	}{
		{"sites", handlers.CatalogPage(directory.SitePage, true), handlers.SiteDetail(directory, discovery, yearbooks, interactionsEnabled)},
		{"games", handlers.CatalogPage(directory.GamePage, false), handlers.GameProfile(directory, market)},
	} {
		group := v1.Group("/"+route.path, limited(600, func(fiber.Ctx) string { return route.path }),
			limited(120, func(c fiber.Ctx) string { return c.IP() }), middleware.RedisLimit(shared, region, route.path, 600, 120))
		if route.path == "sites" {
			group.Get("/discovery", handlers.NavigationHome(discovery))
			group.Get("/random", handlers.NavigationRandom(discovery))
			group.Get("/directory", handlers.NavigationDirectory(discovery, region))
			group.Get("/:publicID/stats", handlers.NavigationStats(discovery))
			group.Get("/:publicID/related", handlers.NavigationRelated(discovery))
		} else {
			group.Get("/discovery", handlers.GameChannel(directory, market, "home"))
			group.Get("/directory", handlers.GameChannel(directory, market, "directory"))
			group.Get("/collections", handlers.GameChannel(directory, market, "collections"))
			group.Get("/collections/:publicID", handlers.GameChannel(directory, market, "members"))
			group.Get("/:publicID/insights", handlers.GameProfileSecondary(directory, market, false))
			group.Get("/:publicID/gallery", handlers.GameGallery(directory, market))
			group.Get("/:publicID/changes", handlers.GameChanges(directory, market))
			group.Get("/:publicID/news", handlers.GameProfileSecondary(directory, market, true))
			group.Get("/:publicID/news/:article", handlers.GameNewsArticle(directory, market))
		}
		group.Get("/", route.page)
		group.Get("/:publicID", route.detail)
	}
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
