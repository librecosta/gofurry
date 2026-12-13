package handlers

import (
	json "encoding/json/v2"
	"errors"
	"strings"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/advertising"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/rs/zerolog"
)

func AdvertisingDelivery(service advertising.Service) fiber.Handler {
	return func(c fiber.Ctx) error {
		args, ok := gameProfileParams(c, "locale", "placements")
		if !ok {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		out, err := service.Deliver(c.Context(), args["locale"], strings.Split(args["placements"], ","))
		c.Set("Cache-Control", "no-store")
		return catalogResponse(c, out, err)
	}
}

func AdvertisingInteraction(counter *navigation.Counter, origin string, trustedPeers bool, logger zerolog.Logger) fiber.Handler {
	return func(c fiber.Ctx) error {
		c.Set("Cache-Control", "no-store")
		ip, rejection := interactionIP(c, trustedPeers)
		if origin == "" || c.Get("Origin") != origin || c.Get("Sec-Fetch-Site") != "same-origin" || rejection != "" {
			return fiber.ErrForbidden
		}
		if c.Get("Content-Type") != "application/json" || c.Get("Content-Encoding") != "" || len(c.BodyRaw()) > 240 ||
			c.Request().URI().QueryArgs().Len() != 0 {
			return fiber.ErrBadRequest
		}
		var event struct {
			CampaignID uuid.UUID `json:"campaign_id"`
			CreativeID uuid.UUID `json:"creative_id"`
			Placement  string    `json:"placement"`
			Type       string    `json:"type"`
		}
		if err := json.Unmarshal(c.BodyRaw(), &event, json.RejectUnknownMembers(true)); err != nil || event.CampaignID == uuid.Nil() || event.CreativeID == uuid.Nil() ||
			event.Type != "impression" && event.Type != "click" || advertising.Formats(event.Placement) == nil {
			return fiber.ErrBadRequest
		}
		counted, err := counter.CountAd(c.Context(), ip, event.CampaignID, event.CreativeID, event.Placement, event.Type, advertising.Formats(event.Placement))
		if errors.Is(err, navigation.ErrLimited) {
			c.Set("Retry-After", "60")
			return fiber.ErrTooManyRequests
		}
		if err != nil {
			if errors.Is(err, navigation.ErrReservation) || errors.Is(err, navigation.ErrInteractionWrite) {
				logger.Warn().Str("creative_id", event.CreativeID.String()).Str("placement", event.Placement).Err(err).Msg("Advertising interaction failed")
			}
			return navigationResponse(c, nil, err)
		}
		if counted {
			return c.Status(fiber.StatusNoContent).Send(nil)
		}
		return c.Status(fiber.StatusAccepted).Send(nil)
	}
}
