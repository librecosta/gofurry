package handlers

import (
	"context"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

func ChannelYearbook[T any](read func(context.Context, int32) (T, error)) fiber.Handler {
	return func(c fiber.Ctx) error {
		query, err := channelYearbookQuery(c, "")
		if err != nil {
			return catalogResponse(c, nil, err)
		}
		return yearbookJSON(c, query, func(ctx context.Context) (any, error) { return read(ctx, query.Year) })
	}
}

func YearbookSection(read func(context.Context, catalog.ChannelYearbookQuery) (any, error)) fiber.Handler {
	return func(c fiber.Ctx) error {
		query, err := channelYearbookQuery(c, strings.Clone(c.Params("section")))
		if err != nil {
			return catalogResponse(c, nil, err)
		}
		return yearbookJSON(c, query, func(ctx context.Context) (any, error) { return read(ctx, query) })
	}
}

func channelYearbookQuery(c fiber.Ctx, section string) (catalog.ChannelYearbookQuery, error) {
	current := int32(time.Now().UTC().Year())
	query := catalog.ChannelYearbookQuery{Year: current, Locale: "en", Section: section}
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

func yearbookJSON(c fiber.Ctx, q catalog.ChannelYearbookQuery, load func(context.Context) (any, error)) error {
	scope := maincache.GamesYearbook
	if strings.Contains(c.Route().Path, "/sites/yearbook") {
		scope = maincache.SitesYearbook
	}
	now := time.Now().UTC()
	return publicJSON(c, scope, "edition", firstPage(q.After, editionTTL(q.Year)), []any{q, now.Year(), catalog.SiteYearbookEligibleThrough(now)}, load)
}
