package middleware

import (
	"context"
	"crypto/rand"
	"flag"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var developmentRedis = flag.String("d1-config", "", "Explicit development YAML for opt-in shared-limit checks")

func TestRedisLimitLive(t *testing.T) {
	if *developmentRedis == "" {
		t.Skip("requires explicit development Redis YAML")
	}
	cfg, err := platform.LoadConfig(*developmentRedis)
	if err != nil {
		t.Fatal("development YAML could not load")
	}
	client := platform.NewRedis(cfg.Redis)
	if client == nil {
		t.Fatal("Redis missing")
	}
	defer client.Close()
	route := "test-budget-" + rand.Text()
	var ip string
	defer func() {
		client.Del(context.Background(), client.Key("rate:"+route, "global"), client.Key("rate:"+route, ip))
	}()
	apps := []*fiber.App{fiber.New(), fiber.New()}
	for _, app := range apps {
		app.Use(RedisLimit(client, route, 3, 10))
		app.Get("/test", func(c fiber.Ctx) error { ip = c.IP(); return c.SendStatus(200) })
	}
	for i := range 4 {
		res, err := apps[i%2].Test(httptest.NewRequest("GET", "/test", nil))
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		want := 200
		if i == 3 {
			want = 429
		}
		if res.StatusCode != want {
			t.Fatal("shared deployment limit failed")
		}
		if i == 3 && res.Header.Get("Retry-After") != "60" {
			t.Fatal("rate response missing retry")
		}
	}
	if ttl, err := client.PTTL(context.Background(), client.Key("rate:"+route, "global")).Result(); err != nil || ttl < 55*time.Second || ttl > time.Minute {
		t.Fatal("shared rate bucket has no bounded TTL")
	}
	// A distinct route has its own limit in the shared namespace.
	otherRoute := route + "-other"
	app := fiber.New()
	app.Use(RedisLimit(client, otherRoute, 3, 10))
	app.Get("/test", func(c fiber.Ctx) error { return c.SendStatus(200) })
	res, err := app.Test(httptest.NewRequest("GET", "/test", nil))
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != 200 {
		t.Fatal("rate budget crossed routes")
	}
	client.Del(context.Background(), client.Key("rate:"+otherRoute, "global"), client.Key("rate:"+otherRoute, ip))
	offline := platform.NewRedis(cfg.Redis)
	offline.Close()
	fallback := fiber.New()
	fallback.Use(RedisLimit(offline, route, 3, 10))
	fallback.Get("/test", func(c fiber.Ctx) error { return c.SendStatus(200) })
	res, err = fallback.Test(httptest.NewRequest("GET", "/test", nil))
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != 200 {
		t.Fatal("Redis outage broke local-rate fallback")
	}
	t.Log("real shared Redis quota, 60s TTL, route isolation and outage fallback: passed")
}
