package handlers

import (
	"context"
	"strings"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

func GameNewsArticle(service *catalog.Service, market catalog.ChannelMarket) fiber.Handler {
	return func(c fiber.Ctx) error {
		article := c.Params("article")
		id, err := uuid.Parse(article)
		if err != nil || id.String() != article || len(c.Request().URI().QueryString()) != 0 {
			return catalogResponse(c, nil, catalog.ErrNotFound)
		}
		game := strings.Clone(c.Params("publicID"))
		return publicJSON(c, maincache.Games, "article", 30*time.Minute, []any{market, game, id}, func(ctx context.Context) (any, error) { return service.PublicGameNewsArticle(ctx, market, game, id) })
	}
}
