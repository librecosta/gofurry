package handlers

import (
	"context"
	"strconv"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
)

func ChannelYearbook[T any](read func(context.Context, int32) (T, error)) fiber.Handler {
	return func(c fiber.Ctx) error {
		query, err := channelYearbookQuery(c, "")
		if err != nil {
			return catalogResponse(c, nil, err)
		}
		result, err := read(c.Context(), query.Year)
		return catalogResponse(c, result, err)
	}
}

func GamesYearbookSection(service *catalog.Service, market catalog.ChannelMarket) fiber.Handler {
	return func(c fiber.Ctx) error {
		query, err := channelYearbookQuery(c, c.Params("section"))
		if err != nil {
			return catalogResponse(c, nil, err)
		}
		result, err := service.GamesYearbookSection(c.Context(), market, query)
		return catalogResponse(c, result, err)
	}
}

func channelYearbookQuery(c fiber.Ctx, section string) (catalog.GamesYearbookQuery, error) {
	current := int32(time.Now().UTC().Year())
	query := catalog.GamesYearbookQuery{Year: current, Locale: "en", Section: section}
	valid := true
	seen := map[string]bool{}
	c.Request().URI().QueryArgs().VisitAll(func(key, value []byte) {
		name, raw := string(key), string(value)
		if seen[name] {
			valid = false
			return
		}
		seen[name] = true
		switch name {
		case "year":
			parsed, err := strconv.ParseUint(raw, 10, 16)
			if err != nil || len(raw) != 4 || parsed < 1 || parsed > uint64(current) {
				query.Year = 0
			} else {
				query.Year = int32(parsed)
			}
		case "locale":
			valid = valid && (raw == "zh" || raw == "en")
			query.Locale = raw
		case "category":
			valid = valid && section == "changes"
			query.Category = raw
		case "after":
			valid = valid && section != "" && len(raw) > 0 && len(raw) <= 256
			query.After = raw
		default:
			valid = false
		}
	})
	if !valid {
		return query, catalog.ErrInvalid
	}
	if query.Year == 0 {
		return query, catalog.ErrNotFound
	}
	return query, nil
}
