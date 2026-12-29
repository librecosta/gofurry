package handlers

import (
	"context"
	"encoding/json/jsontext"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

// Serialize only a successful public projection. Headers, auth and admission
// are always handled for the current visitor, including on cache hits.
func publicJSON(c fiber.Ctx, scope, name string, ttl time.Duration, params any, load func(context.Context) (any, error)) error {
	data, err := maincache.Read(c.Context(), maincache.Policy{Scope: scope, Name: name, TTL: ttl}, params, func(ctx context.Context) (jsontext.Value, error) {
		out, err := load(ctx)
		if err != nil {
			return nil, err
		}
		return platform.MarshalJSON(out)
	})
	if err != nil {
		return catalogResponse(c, nil, err)
	}
	c.Set("Cache-Control", "public, max-age=0, must-revalidate")
	c.Type("json")
	return c.Send(data)
}

func firstPage(after string, ttl time.Duration) time.Duration {
	if after != "" {
		return 0
	}
	return ttl
}

func editionTTL(year int32) time.Duration {
	if int(year) < time.Now().UTC().Year() {
		return 7 * 24 * time.Hour
	}
	return 6 * time.Hour
}
