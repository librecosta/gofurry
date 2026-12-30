package middleware

import (
	"context"
	"crypto/subtle"
	"net/netip"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/limiter"
	"github.com/gofiber/fiber/v3/middleware/requestid"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/rs/zerolog"
	valkey "github.com/valkey-io/valkey-go/valkeycompat"
)

const (
	readCapacity = 600
	readVisitor  = 120
	webReadIP    = "X-GoFurry-Read-Client"
)

type readClient struct {
	visitor string
	source  string
}

type readClientKey struct{}

func hasWebReadAuthorization(c fiber.Ctx, bearer string) bool {
	return bearer != "" && subtle.ConstantTimeCompare([]byte(c.Get(fiber.HeaderAuthorization)), []byte(bearer)) == 1
}

func webReadBearer(token string) string {
	if token == "" {
		return ""
	}
	return "Bearer " + token
}

func publicReadClient(c fiber.Ctx, bearer string) readClient {
	if hasWebReadAuthorization(c, bearer) {
		if ip, ok := readIP(c.Get(webReadIP)); ok {
			return readClient{visitor: ip, source: "web"}
		}
		// An unavailable ingress address still has a shared visitor budget.
		return readClient{visitor: "web-unknown", source: "web_unknown"}
	}
	if ip, ok := readIP(c.IP()); ok {
		return readClient{visitor: ip, source: "public"}
	}
	return readClient{visitor: "public-unknown", source: "public"}
}

func readIP(raw string) (string, bool) {
	ip, err := netip.ParseAddr(raw)
	if err != nil || ip.Zone() != "" || ip.IsUnspecified() || ip.IsMulticast() {
		return "", false
	}
	return ip.Unmap().String(), true
}

// Reject before consuming capacity so one rate-limited visitor cannot drain the
// healthy budget for the other visitors. All keys use the deployment hash tag.
var admitRead = valkey.NewScript(`
local visitor=tonumber(redis.call('GET',KEYS[1]) or '0')
if visitor>=tonumber(ARGV[1]) then return 1 end
if KEYS[3] and tonumber(redis.call('GET',KEYS[3]) or '0')>=tonumber(ARGV[3]) then return 3 end
local total=tonumber(redis.call('GET',KEYS[2]) or '0')
if total>=tonumber(ARGV[2]) then return 2 end
for _,key in ipairs(KEYS) do
 if redis.call('INCR',key)==1 then redis.call('EXPIRE',key,60) end
end
return 0`)

// PublicReadLimit shares one budget between authenticated Web calls and direct
// clients. Only unconfigured local instances use Fiber limits alone.
func PublicReadLimit(client *platform.Valkey, scope, token string, logger zerolog.Logger) (fiber.Handler, fiber.Handler, fiber.Handler) {
	a, v, c, _ := readLimit(client, scope, token, logger, readVisitor, nil)
	return a, v, c
}

// ShareReadLimit separates per-asset downloads from browsing, passwords
// and imports. The caller supplies a validated operation, never a bulk flag.
func ShareReadLimit(client *platform.Valkey, token string, logger zerolog.Logger, download func(fiber.Ctx) string) (fiber.Handler, fiber.Handler, fiber.Handler, fiber.Handler) {
	read, v, c := PublicReadLimit(client, "shares", token, logger)
	get, gv, gc, gl := readLimit(client, "share-download", token, logger, 200, download)
	choose := func(normal, asset fiber.Handler) fiber.Handler {
		return func(c fiber.Ctx) error {
			if download(c) != "" {
				return asset(c)
			}
			return normal(c)
		}
	}
	return choose(read, get), choose(v, gv), gl, choose(c, gc)
}

const linkBudget = 360

func readLimit(client *platform.Valkey, scope, token string, logger zerolog.Logger, perVisitor int, link func(fiber.Ctx) string) (fiber.Handler, fiber.Handler, fiber.Handler, fiber.Handler) {
	bearer := webReadBearer(token)
	deny := func(c fiber.Ctx, source, reason, backend string) error {
		logger.Warn().Str("request_id", requestid.FromContext(c)).Str("route", c.Route().Path).
			Str("scope", scope).Str("subject", source).Str("reason", reason).Str("limiter", backend).Msg("public read limited")
		c.Set(fiber.HeaderCacheControl, "no-store")
		c.Set(fiber.HeaderRetryAfter, "60")
		return fiber.ErrTooManyRequests
	}
	capacityKey := client.Key("rate:read:"+scope, "capacity")
	skipLocal := func(c fiber.Ctx) bool { return fiber.Locals[readClient](c, readClientKey{}).source == "" }
	capacity := limiter.New(limiter.Config{
		Next: skipLocal,
		Max:  readCapacity, Expiration: time.Minute,
		KeyGenerator: func(fiber.Ctx) string { return "capacity" },
		LimitReached: func(c fiber.Ctx) error {
			return deny(c, fiber.Locals[readClient](c, readClientKey{}).source, "capacity", "local")
		},
	})
	visitor := limiter.New(limiter.Config{
		Next: skipLocal,
		Max:  perVisitor, Expiration: time.Minute,
		KeyGenerator: func(c fiber.Ctx) string { return fiber.Locals[readClient](c, readClientKey{}).visitor },
		LimitReached: func(c fiber.Ctx) error {
			return deny(c, fiber.Locals[readClient](c, readClientKey{}).source, "visitor", "local")
		},
	})
	var perLink fiber.Handler
	if link != nil {
		// The fallback counts by an opaque key, just like Valkey.
		perLink = limiter.New(limiter.Config{
			Next: func(c fiber.Ctx) bool { return skipLocal(c) || link(c) == "" }, Max: linkBudget, Expiration: time.Minute,
			KeyGenerator: func(c fiber.Ctx) string { return client.Key("rate:read:"+scope, "link:"+link(c)) },
			LimitReached: func(c fiber.Ctx) error {
				return deny(c, fiber.Locals[readClient](c, readClientKey{}).source, "link", "local")
			},
		})
	}
	admit := func(c fiber.Ctx) error {
		subject := publicReadClient(c, bearer)
		if client != nil {
			ctx, cancel := context.WithTimeout(c.Context(), 250*time.Millisecond)
			keys := []string{client.Key("rate:read:"+scope, subject.visitor), capacityKey}
			if link != nil {
				keys = append(keys, client.Key("rate:read:"+scope, "link:"+link(c)))
			}
			result, err := admitRead.Eval(ctx, client, keys, perVisitor, readCapacity, linkBudget).Int()
			cancel()
			if err == nil {
				switch result {
				case 1:
					return deny(c, subject.source, "visitor", "valkey")
				case 3:
					return deny(c, subject.source, "link", "valkey")
				case 2:
					return deny(c, subject.source, "capacity", "valkey")
				case 0:
					return c.Next()
				}
			}
			return fiber.ErrServiceUnavailable
		}
		fiber.Locals(c, readClientKey{}, subject)
		return c.Next()
	}
	return admit, visitor, capacity, perLink
}
