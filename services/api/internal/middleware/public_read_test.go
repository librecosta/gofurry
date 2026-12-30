package middleware

import (
	"crypto/rand"
	"fmt"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"net/http/httptest"
	"testing"

	"github.com/gofiber/fiber/v3"
	"github.com/rs/zerolog"
)

func TestPublicReadAdmission(t *testing.T) {
	const token = "test credential"
	admit, visitor, capacity := PublicReadLimit(nil, "sites", token, zerolog.Nop())
	app := fiber.New()
	app.Get("/sites", admit, visitor, capacity, func(c fiber.Ctx) error {
		return c.SendStatus(fiber.StatusNoContent)
	})
	request := func(token, claimedIP string, want int) {
		t.Helper()
		req := httptest.NewRequest(fiber.MethodGet, "/sites", nil)
		if token != "" {
			req.Header.Set(fiber.HeaderAuthorization, "Bearer "+token)
		}
		req.Header.Set(webReadIP, claimedIP)
		res, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != want {
			t.Fatalf("status %d, want %d", res.StatusCode, want)
		}
		if want == fiber.StatusTooManyRequests && res.Header.Get(fiber.HeaderRetryAfter) == "" {
			t.Fatal("missing Retry-After")
		}
	}
	for range readVisitor {
		request("", "", fiber.StatusNoContent)
	}
	request("wrong credential", "192.0.2.1", fiber.StatusTooManyRequests)
	for range readVisitor {
		request(token, "192.0.2.1", fiber.StatusNoContent)
	}
	request(token, "::ffff:192.0.2.1", fiber.StatusTooManyRequests)
	for range readVisitor {
		request(token, "", fiber.StatusNoContent)
	}
	request(token, "192.0.2.1, 192.0.2.2", fiber.StatusTooManyRequests)
	for client := 2; client <= 3; client++ {
		for range readVisitor {
			request(token, fmt.Sprintf("192.0.2.%d", client), fiber.StatusNoContent)
		}
	}
	request(token, "192.0.2.4", fiber.StatusTooManyRequests)
}

func TestShareAdmission(t *testing.T) {
	exerciseShares(t, nil)
}
func TestShareAdmissionValkey(t *testing.T) {
	if *developmentValkey == "" {
		t.Skip("explicit isolated Valkey config required")
	}
	cfg, err := platform.LoadConfig(*developmentValkey)
	if err != nil || cfg.Valkey == nil {
		t.Fatal("missing Valkey")
	}
	cfg.Valkey.State.KeyPrefix = "gofurry:v1:{" + rand.Text() + "}:"
	client := platform.NewValkey(cfg.Valkey.State)
	if client == nil || client.Ping(t.Context()).Err() != nil {
		t.Fatal("Valkey unavailable")
	}
	defer client.Close()
	exerciseShares(t, client)
}
func exerciseShares(t *testing.T, client *platform.Valkey) {
	const token = "web-test"
	apps := []*fiber.App{fiber.New()}
	if client != nil {
		apps = append(apps, fiber.New())
	}
	for _, app := range apps {
		admit, visitor, link, capacity := ShareReadLimit(client, token, zerolog.Nop(), func(c fiber.Ctx) string { return c.Get("Test-Download") })
		app.Get("/share", admit, visitor, link, capacity, func(c fiber.Ctx) error { return c.SendStatus(204) })
	}
	count := 0
	request := func(client, share string, status int) {
		t.Helper()
		req := httptest.NewRequest("GET", "/share", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set(webReadIP, client)
		req.Header.Set("Test-Download", share)
		res, err := apps[count%len(apps)].Test(req)
		count++
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != status || status == 429 && res.Header.Get("Retry-After") != "60" {
			t.Fatalf("request %d: got %d, want %d", count, res.StatusCode, status)
		}
	}
	const ip = "192.0.2.1"
	// Browsing and password attempts share the ordinary visitor budget.
	for range readVisitor - 1 {
		request(ip, "", 204)
	}
	for range 144 {
		request(ip, "gallery", 204)
	}
	request(ip, "", 204)
	request(ip, "", 429)
	for range 56 {
		request(ip, "gallery", 204)
	}
	request(ip, "other", 429)
	for range 160 {
		request("192.0.2.2", "gallery", 204)
	}
	request("192.0.2.6", "gallery", 429)
	for range 200 {
		request("192.0.2.3", "other", 204)
	}
	for range 40 {
		request("192.0.2.4", "other", 204)
	}
	request("192.0.2.5", "third", 429)
	request("192.0.2.5", "", 204)
	if client != nil {
		if n, err := client.Get(t.Context(), client.Key("rate:read:share-download", "capacity")).Int(); err != nil || n != 600 {
			t.Fatal("not shared", n, err)
		}
	}
}
