package middleware

import (
	"net/http/httptest"
	"testing"

	"github.com/gofiber/fiber/v3"
)

func TestPublicVisibilityRequiresEnabledPreviewAndWebAuthorization(t *testing.T) {
	for _, test := range []struct {
		name, token, authorization string
		status                     int
	}{
		{"preview disabled", "", "Bearer test-token", 200},
		{"missing authorization", "test-token", "", 200},
		{"wrong authorization", "test-token", "Bearer wrong-token", 200},
		{"trusted preview", "test-token", "Bearer test-token", 503},
	} {
		t.Run(test.name, func(t *testing.T) {
			app := fiber.New()
			app.Get("/", PublicVisibility(test.token, nil), func(c fiber.Ctx) error {
				return c.SendString("SFW")
			})
			req := httptest.NewRequest("GET", "/", nil)
			req.Header.Set("X-GoFurry-Content-Mode", "NSFW")
			req.Header.Set("Authorization", test.authorization)
			res, err := app.Test(req)
			if err != nil {
				t.Fatal(err)
			}
			defer res.Body.Close()
			if res.StatusCode != test.status {
				t.Fatalf("got %d, want %d", res.StatusCode, test.status)
			}
			if test.status == 200 && res.Header.Get("X-GoFurry-Content-Mode") != "" {
				t.Fatal("SFW response declared a content mode override")
			}
		})
	}
}
