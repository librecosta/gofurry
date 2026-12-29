// Local replay of a normal request sequence against the shares admission middleware.
// Registered as a temporary overlay by window.mjs. No listener or external upstream.
package middleware

import (
	"crypto/rand"
	"fmt"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
	"github.com/rs/zerolog"
)

func TestA1DownloadVolumes(t *testing.T) {
	token := rand.Text()
	a, b, c := PublicReadLimit(nil, "shares", token, zerolog.Nop())
	app := fiber.New()
	app.Post("/api/v1/shared", a, b, c, func(ctx fiber.Ctx) error { return ctx.SendStatus(fiber.StatusNoContent) })
	steps := strings.Split(os.Getenv("AUDIT_VOLUME_COUNTS"), ",")
	if len(steps) < 2 {
		t.Fatal("expected list and at least one download volume")
	}
	total := 0
	for idx, step := range steps {
		count, err := strconv.Atoi(step)
		if err != nil || count < 1 || count > 100 {
			t.Fatal("invalid volume")
		}
		for i := 1; i <= count; i++ {
			req := httptest.NewRequest(fiber.MethodPost, "/api/v1/shared", nil)
			req.Header.Set(fiber.HeaderAuthorization, "Bearer "+token)
			req.Header.Set(webReadIP, "192.0.2.1")
			res, err := app.Test(req)
			if err != nil {
				t.Fatal(err)
			}
			res.Body.Close()
			total++
			if res.StatusCode == fiber.StatusTooManyRequests {
				fmt.Printf("admission accepted=%d rejected_request=%d volume=%d image=%d status=%d retry_after=%s\n", total-1, total, idx, i, res.StatusCode, res.Header.Get("Retry-After"))
				return
			}
			if res.StatusCode != fiber.StatusNoContent {
				t.Fatal(res.StatusCode)
			}
		}
	}
	fmt.Printf("admission accepted=%d rejected_request=none\n", total)
}
