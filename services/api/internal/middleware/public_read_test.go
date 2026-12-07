package middleware

import (
	"fmt"
	"net/http/httptest"
	"testing"

	"github.com/gofiber/fiber/v3"
	"github.com/rs/zerolog"
)

func TestPublicReadAdmission(t *testing.T) {
	const token = "test credential"
	admit, visitor, capacity := PublicReadLimit(nil, "INTL", "sites", token, zerolog.Nop())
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
