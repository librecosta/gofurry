//go:build integration

package account

import (
	"io"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func TestPrivateRoutesDuringRedisLoss(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	handle, e := s.establish(ctx, sample(uuid.NewV7()), time.Now().Add(time.Minute), nil)
	if e != nil {
		t.Fatal(e)
	}
	s.cache.Close()
	app := fiber.New()
	app.Get("/login", s.Private, s.Login)
	app.Get("/me", s.Private, s.Me)
	app.Patch("/name", s.Private, s.Rename)
	app.Post("/close", s.Private, s.Closure)
	check := func(method, path, origin, body string, want int) {
		t.Helper()
		req := httptest.NewRequest(method, s.origin+path, strings.NewReader(body))
		req.Header.Set("Origin", origin)
		req.Header.Set("Content-Type", "application/json")
		r, e := app.Test(req)
		if e != nil {
			t.Fatal(e)
		}
		defer r.Body.Close()
		data, _ := io.ReadAll(r.Body)
		if r.StatusCode != want || !strings.Contains(r.Header.Get("Cache-Control"), "no-store") || strings.Contains(string(data), handle) {
			t.Fatalf("%s: expected %d, got %d", path, want, r.StatusCode)
		}
	}
	check("GET", "/me", "", "", 200)
	check("GET", "/login?return_to=/sites&return_to=/games", "", "", 400)
	check("GET", "/login", "", "", 503)
	check("GET", "/login?reauthenticate=1", "", "", 401)
	check("PATCH", "/name", "https://elsewhere.example.org", `{"display_name":"test"}`, 403)
	check("PATCH", "/name", s.origin, `{"display_name":"test","uid":1}`, 400)
	check("PATCH", "/name", s.origin, `{"display_name":"test"}`, 401)
	check("POST", "/close", s.origin, `{"action":"request","confirm":false}`, 400)
	row, e := dbgen.New(s.pool).GetSession(ctx, digest(handle))
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.decrypt(row); e != nil {
		t.Fatal("Redis loss destroyed persistent session")
	}
	row.Vault[0] ^= 1
	if _, e = s.decrypt(row); e == nil {
		t.Fatal("corrupt vault accepted")
	}
}
