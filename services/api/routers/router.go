package routers

import (
	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
	"github.com/rs/zerolog"
)

func Register(app *fiber.App, visibility fiber.Handler, ready func() bool, backgrounds, suggestions, location, weather, cities, nearestCity fiber.Handler, shared *platform.Valkey, directory *catalog.Service, yearbooks *yearbook.Service, discovery *navigation.Service, interactions fiber.Handler, interactionsEnabled bool, market catalog.ChannelMarket, showcase fiber.Handler, webReadToken string, logger zerolog.Logger) {
	registerHealth(app, ready)
	registerURLs(app.Group("/api").Group("/v1"), visibility, backgrounds, suggestions, location, weather, cities, nearestCity, shared, directory, yearbooks, discovery, interactions, interactionsEnabled, market, showcase, webReadToken, logger)
}
