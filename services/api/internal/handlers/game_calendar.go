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

func calendarParameters(c fiber.Ctx, allowed ...string) (map[string]string, error) {
	values := make(map[string]string, len(allowed))
	valid := true
	c.Request().URI().QueryArgs().VisitAll(func(key, value []byte) {
		name := string(key)
		for _, option := range allowed {
			if name == option && values[name] == "" && len(value) > 0 && len(value) <= 80 {
				values[name] = string(value)
				return
			}
		}
		valid = false
	})
	if !valid {
		return nil, catalog.ErrInvalid
	}
	return values, nil
}

func calendarLocale(values map[string]string) string {
	if locale := values["locale"]; locale != "" {
		return locale
	}
	return "en"
}

func GameCalendar(service *catalog.Service, market catalog.ChannelMarket) fiber.Handler {
	return func(c fiber.Ctx) error {
		p, err := calendarParameters(c, "from", "until", "year", "month", "quarter", "kind", "locale", "view")
		if err != nil {
			return catalogResponse(c, nil, err)
		}
		query, err := gameCalendarQuery(p, time.Now().UTC())
		if err != nil {
			return catalogResponse(c, nil, err)
		}
		ttl := time.Hour
		if p["from"] != "" || query.From.Year() < time.Now().UTC().Year()-2 || query.From.Year() > time.Now().UTC().Year()+2 {
			ttl = 0
		}
		return publicJSON(c, maincache.Games, "calendar", ttl, []any{market, query, time.Now().UTC().Format(time.DateOnly)}, func(ctx context.Context) (any, error) { return service.ReadGameCalendar(ctx, market, query) })
	}
}

func gameCalendarQuery(p map[string]string, now time.Time) (catalog.GameCalendarQuery, error) {
	in := catalog.GameCalendarQuery{Kind: p["kind"], Locale: calendarLocale(p)}
	if view := p["view"]; view != "" {
		if view != "overview" {
			return in, catalog.ErrInvalid
		}
		in.Overview = true
	}
	if in.Kind == "" {
		in.Kind = "all"
	}
	if p["from"] != "" || p["until"] != "" {
		from, startErr := time.Parse(time.DateOnly, p["from"])
		until, endErr := time.Parse(time.DateOnly, p["until"])
		if startErr != nil || endErr != nil || p["from"] != from.Format(time.DateOnly) || p["until"] != until.Format(time.DateOnly) ||
			from.Year() < 1 || p["year"] != "" || p["month"] != "" || p["quarter"] != "" {
			return in, catalog.ErrInvalid
		}
		in.From, in.Until = from, until
		return in, nil
	}
	year, months, month := now.Year(), 1, int(now.Month())
	if raw := p["year"]; raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || len(raw) != 4 || value < 1 || value > 9998 || !('0' <= raw[0] && raw[0] <= '9') {
			return in, catalog.ErrInvalid
		}
		year, months, month = value, 12, 1
	}
	if raw := p["month"]; raw != "" {
		value, err := strconv.ParseUint(raw, 10, 8)
		if err != nil || value < 1 || value > 12 || p["quarter"] != "" {
			return in, catalog.ErrInvalid
		}
		months, month = 1, int(value)
	} else if raw := p["quarter"]; raw != "" {
		value, err := strconv.ParseUint(raw, 10, 8)
		if err != nil || value < 1 || value > 4 {
			return in, catalog.ErrInvalid
		}
		months, month = 3, (int(value)-1)*3+1
	}
	in.From = time.Date(year, time.Month(month), 1, 0, 0, 0, 0, time.UTC)
	in.Until = in.From.AddDate(0, months, 0)
	return in, nil
}

func GameCalendarTBA(service *catalog.Service, market catalog.ChannelMarket) fiber.Handler {
	return func(c fiber.Ctx) error {
		p, err := calendarParameters(c, "locale", "after")
		if err != nil {
			return catalogResponse(c, nil, err)
		}
		return publicJSON(c, maincache.Games, "tba", firstPage(p["after"], time.Hour), []any{market, calendarLocale(p)}, func(ctx context.Context) (any, error) {
			return service.ReadGameCalendarTBA(ctx, market, calendarLocale(p), p["after"])
		})
	}
}

func GameEvent(service *catalog.Service, market catalog.ChannelMarket) fiber.Handler {
	return func(c fiber.Ctx) error {
		p, err := calendarParameters(c, "locale")
		if err != nil {
			return catalogResponse(c, nil, err)
		}
		id, locale := strings.Clone(c.Params("publicID")), calendarLocale(p)
		return publicJSON(c, maincache.Games, "event", time.Hour, []any{id, locale}, func(ctx context.Context) (any, error) { return service.ReadPublicGameEvent(ctx, id, locale) })
	}
}
