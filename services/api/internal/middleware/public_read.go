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
	"github.com/redis/go-redis/v9"
	"github.com/rs/zerolog"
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
// healthy budget for the other visitors. Both keys use the deployment hash tag.
var admitRead = redis.NewScript(`
local visitor=tonumber(redis.call('GET',KEYS[1]) or '0')
if visitor>=tonumber(ARGV[1]) then return 1 end
local total=tonumber(redis.call('GET',KEYS[2]) or '0')
if total>=tonumber(ARGV[2]) then return 2 end
for _,key in ipairs(KEYS) do
 if redis.call('INCR',key)==1 then redis.call('EXPIRE',key,60) end
end
return 0`)

// PublicReadLimit shares one budget between authenticated Web calls and direct
// clients. Fiber provides the same bounds locally only if Redis is unavailable.
func PublicReadLimit(client *redis.Client, region, scope, token string, logger zerolog.Logger) (fiber.Handler, fiber.Handler, fiber.Handler) {
	bearer := webReadBearer(token)
	deny := func(c fiber.Ctx, source, reason, backend string) error {
		logger.Warn().Str("request_id", requestid.FromContext(c)).Str("route", c.Route().Path).
			Str("scope", scope).Str("subject", source).Str("reason", reason).Str("limiter", backend).Msg("public read limited")
		c.Set(fiber.HeaderCacheControl, "no-store")
		c.Set(fiber.HeaderRetryAfter, "60")
		return fiber.ErrTooManyRequests
	}
	capacityKey := platform.RedisKey(region, "rate:read:"+scope, "capacity")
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
		Max:  readVisitor, Expiration: time.Minute,
		KeyGenerator: func(c fiber.Ctx) string { return fiber.Locals[readClient](c, readClientKey{}).visitor },
		LimitReached: func(c fiber.Ctx) error {
			return deny(c, fiber.Locals[readClient](c, readClientKey{}).source, "visitor", "local")
		},
	})
	admit := func(c fiber.Ctx) error {
		subject := publicReadClient(c, bearer)
		if client != nil {
			ctx, cancel := context.WithTimeout(c.Context(), 250*time.Millisecond)
			result, err := admitRead.Run(ctx, client, []string{
				platform.RedisKey(region, "rate:read:"+scope, subject.visitor), capacityKey,
			}, readVisitor, readCapacity).Int()
			cancel()
			if err == nil {
				switch result {
				case 1:
					return deny(c, subject.source, "visitor", "redis")
				case 2:
					return deny(c, subject.source, "capacity", "redis")
				default:
					return c.Next()
				}
			}
		}
		fiber.Locals(c, readClientKey{}, subject)
		return c.Next()
	}
	return admit, visitor, capacity
}
