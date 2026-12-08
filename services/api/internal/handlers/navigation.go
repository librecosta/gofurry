package handlers

import (
	json "encoding/json/v2"
	"errors"
	"mime"
	"net/netip"
	"strconv"
	"strings"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/rs/zerolog"
)

func NavigationHome(service *navigation.Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		if c.Request().URI().QueryArgs().Len() != 0 {
			return navigationResponse(c, nil, catalog.ErrInvalid)
		}
		result, err := service.Home(c.Context())
		return navigationResponse(c, result, err)
	}
}

func NavigationRandom(service *navigation.Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		args := c.Request().URI().QueryArgs()
		var previous, avoid []string
		valid := len(c.Request().URI().QueryString()) <= 440
		args.VisitAll(func(key, value []byte) {
			switch string(key) {
			case "previous":
				valid = valid && previous == nil
				previous = strings.Split(string(value), ",")
			case "avoid":
				valid = valid && avoid == nil
				avoid = strings.Split(string(value), ",")
			default:
				valid = false
			}
		})
		if !valid {
			return navigationResponse(c, nil, catalog.ErrInvalid)
		}
		c.Set("Cache-Control", "no-store")
		result, err := service.Random(c.Context(), previous, avoid)
		return navigationResponse(c, result, err)
	}
}

func HomepageEditorial(service *navigation.Service, region string) fiber.Handler {
	return func(c fiber.Ctx) error {
		locale := "en"
		if region == "CN" {
			locale = "zh"
		}
		args := c.Request().URI().QueryArgs()
		if args.Len() != 0 {
			if args.Len() != 1 || !args.Has("locale") {
				return catalogResponse(c, nil, catalog.ErrInvalid)
			}
			locale = c.Query("locale")
		}
		result, err := service.HomepageEditorial(c.Context(), locale)
		return catalogResponse(c, result, err)
	}
}

func NavigationDirectory(service *navigation.Service, region string) fiber.Handler {
	return func(c fiber.Ctx) error {
		f := navigation.Filters{Locale: "en"}
		if region == "CN" {
			f.Locale = "zh"
		}
		if len(c.Request().URI().QueryString()) > 12288 {
			return navigationResponse(c, nil, catalog.ErrInvalid)
		}
		var cursor string
		invalid := false
		seen := map[string]bool{}
		c.Request().URI().QueryArgs().VisitAll(func(key, value []byte) {
			name, text := string(key), string(value)
			if seen[name] || (name != "q" && text == "") {
				invalid = true
				return
			}
			seen[name] = true
			switch name {
			case "q":
				f.Keyword = text
			case "category":
				f.Categories = strings.Split(text, ",")
			case "tags":
				f.Tags = strings.Split(text, ",")
			case "languages":
				f.Languages = strings.Split(text, ",")
			case "sort":
				f.Sort = text
			case "operating_status":
				f.OperatingStatus = text
			case "locale":
				f.Locale = text
			case "cursor":
				cursor = text
			case "page_size":
				n, err := strconv.ParseInt(text, 10, 32)
				invalid = invalid || err != nil || n < 1 || n > 48
				f.PageSize = int32(n)
			default:
				invalid = true
			}
		})
		if invalid {
			return navigationResponse(c, nil, catalog.ErrInvalid)
		}
		result, err := service.Directory(c.Context(), f, cursor)
		return navigationResponse(c, result, err)
	}
}

func NavigationSearch(service *navigation.Service, region string) fiber.Handler {
	return func(c fiber.Ctx) error {
		locale := "en"
		if region == "CN" {
			locale = "zh"
		}
		args := c.Request().URI().QueryArgs()
		limit := int32(12)
		seen := make(map[string]bool, 3)
		invalid := len(c.Request().URI().QueryString()) > 12288
		args.VisitAll(func(key, value []byte) {
			name, text := string(key), string(value)
			invalid = invalid || seen[name] || text == ""
			seen[name] = true
			switch name {
			case "q":
			case "locale":
				locale = text
			case "limit":
				n, err := strconv.ParseInt(text, 10, 32)
				invalid = invalid || err != nil
				limit = int32(n)
			default:
				invalid = true
			}
		})
		if invalid {
			return navigationResponse(c, nil, catalog.ErrInvalid)
		}
		items, err := service.Search(c.Context(), c.Query("q"), locale, limit)
		return navigationResponse(c, fiber.Map{"items": items}, err)
	}
}

func NavigationStats(service *navigation.Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		if c.Request().URI().QueryArgs().Len() != 0 {
			return navigationResponse(c, nil, catalog.ErrInvalid)
		}
		result, err := service.Stats(c.Context(), c.Params("publicID"))
		return navigationResponse(c, result, err)
	}
}

func NavigationRelated(service *navigation.Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		if c.Request().URI().QueryArgs().Len() != 0 {
			return navigationResponse(c, nil, catalog.ErrInvalid)
		}
		result, err := service.Related(c.Context(), c.Params("publicID"))
		return navigationResponse(c, result, err)
	}
}

func navigationResponse(c fiber.Ctx, result any, err error) error {
	if err == nil {
		c.Set("Cache-Control", "no-store")
		return c.JSON(result)
	}
	return catalogResponse(c, nil, err)
}

func NavigationInteraction(counter *navigation.Counter, origin string, trustedPeers bool, logger zerolog.Logger) fiber.Handler {
	return func(c fiber.Ctx) error {
		c.Set("Cache-Control", "no-store")
		id := c.Params("publicID")
		game := c.Path() == "/api/v1/games/"+id+"/interactions"
		if !game && c.Path() != "/api/v1/sites/"+id+"/interactions" {
			return fiber.ErrNotFound
		}
		if origin == "" {
			return fiber.ErrServiceUnavailable
		}
		if c.Get("Origin") != origin || c.Get("Sec-Fetch-Site") != "same-origin" {
			return fiber.ErrForbidden
		}
		if c.Request().URI().QueryArgs().Len() != 0 || len(c.BodyRaw()) > 80 ||
			c.Get("Content-Encoding") != "" {
			return fiber.ErrBadRequest
		}
		contentType, params, err := mime.ParseMediaType(c.Get("Content-Type"))
		if err != nil || contentType != "application/json" ||
			len(params) > 0 && (len(params) != 1 || !strings.EqualFold(params["charset"], "utf-8")) {
			return fiber.ErrUnsupportedMediaType
		}
		ip, ok := interactionIP(c, trustedPeers)
		if !ok {
			return fiber.ErrForbidden
		}
		var event struct {
			Type    string `json:"type"`
			Channel string `json:"channel"`
		}
		if err := json.Unmarshal(c.BodyRaw(), &event, json.RejectUnknownMembers(true)); err != nil ||
			event.Type != navigation.DetailView && event.Type != navigation.OutboundClick {
			return fiber.ErrBadRequest
		}
		if !game && event.Channel != "" || game && (event.Channel != "") != (event.Type == navigation.OutboundClick) {
			return fiber.ErrBadRequest
		}
		var channel *uuid.UUID
		if event.Channel != "" {
			id, err := uuid.Parse(event.Channel)
			if err != nil || id.String() != event.Channel {
				return fiber.ErrBadRequest
			}
			channel = &id
		}
		var counted bool
		if game {
			counted, err = counter.CountGame(c.Context(), ip, id, event.Type, channel)
		} else {
			counted, err = counter.Count(c.Context(), ip, id, event.Type)
		}
		if errors.Is(err, navigation.ErrLimited) {
			c.Set("Retry-After", "60")
			return fiber.ErrTooManyRequests
		}
		if err != nil {
			if errors.Is(err, navigation.ErrReservation) || errors.Is(err, navigation.ErrInteractionRead) || errors.Is(err, navigation.ErrInteractionWrite) {
				logger.Warn().Str("public_id", id).Bool("game", game).Str("event", event.Type).
					Str("reason", err.Error()).Msg("Navigation interaction failed")
			}
			return navigationResponse(c, nil, err)
		}
		if counted {
			return c.Status(fiber.StatusNoContent).Send(nil)
		}
		return c.Status(fiber.StatusAccepted).Send(nil)
	}
}

func interactionIP(c fiber.Ctx, trustedPeers bool) (netip.Addr, bool) {
	forwarded := c.Get(fiber.HeaderXForwardedFor)
	var raw string
	if trustedPeers && c.IsProxyTrusted() {
		// The edge supplies exactly one address, replacing inbound forwarding headers.
		raw = forwarded
	} else if !trustedPeers && c.RequestCtx().RemoteIP().IsLoopback() && forwarded == "" && c.Get("Forwarded") == "" && c.Get("X-Real-IP") == "" {
		raw = c.RequestCtx().RemoteIP().String()
	} else {
		return netip.Addr{}, false
	}
	ip, err := netip.ParseAddr(raw)
	return ip.Unmap(), err == nil && ip.Zone() == "" && !ip.IsUnspecified() && !ip.IsMulticast()
}
