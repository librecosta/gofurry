package management

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"slices"
	"strings"
	"time"

	"github.com/gofiber/fiber/v3"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

const maxHarvestMembers = 100_000
const maxHarvestSnapshotBytes = 8 << 20

type harvestInventory interface {
	HarvestSteamInventory(context.Context) ([]string, error)
	HarvestWebInventory(context.Context) ([]string, error)
}

func registerHarvestInventory(app *fiber.App, q harvestInventory, token string) {
	want := sha256.Sum256([]byte(token))
	get := func(load func(context.Context) ([]string, error), field string) fiber.Handler {
		return func(c fiber.Ctx) error {
			supplied, ok := strings.CutPrefix(c.Get("Authorization"), "Bearer ")
			got := sha256.Sum256([]byte(supplied))
			if !ok || subtle.ConstantTimeCompare(got[:], want[:]) != 1 {
				return fiber.ErrUnauthorized
			}
			if len(c.Request().URI().QueryString()) != 0 {
				return fiber.ErrBadRequest
			}
			ctx, cancel := context.WithTimeout(c.Context(), 4*time.Second)
			defer cancel()
			members, err := load(ctx)
			if err != nil || len(members) > maxHarvestMembers {
				return fiber.ErrServiceUnavailable
			}
			if members == nil {
				members = []string{}
			}
			body, err := platform.MarshalJSON(fiber.Map{field: members})
			if err != nil || len(body) > maxHarvestSnapshotBytes {
				return fiber.ErrServiceUnavailable
			}
			c.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
			return c.Send(body)
		}
	}
	app.Get("/internal/v2/harvest/sources/steam", get(func(ctx context.Context) ([]string, error) {
		keys, err := q.HarvestSteamInventory(ctx)
		if err != nil {
			return nil, err
		}
		members := make([]string, 0, len(keys))
		for _, key := range keys {
			source, err := catalog.NormalizeGameSource(catalog.Source{PlatformCode: "steam", ExternalKey: key})
			if err == nil && source.ExternalKey == key {
				members = append(members, key)
			}
		}
		return members, nil
	}, "app_ids"))
	app.Get("/internal/v2/harvest/sources/web", get(func(ctx context.Context) ([]string, error) {
		addresses, err := q.HarvestWebInventory(ctx)
		if err != nil {
			return nil, err
		}
		origins := make(map[string]struct{})
		for _, address := range addresses {
			origin, err := catalog.HarvestOrigin(address)
			if err == nil {
				origins[origin+"/"] = struct{}{}
			}
		}
		members := make([]string, 0, len(origins))
		for origin := range origins {
			members = append(members, origin)
		}
		slices.Sort(members)
		return members, nil
	}, "urls"))
}
