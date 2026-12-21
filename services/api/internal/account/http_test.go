//go:build integration

package account

import (
	"errors"
	"io"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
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

// Losing the rotation recovery window ends this login. Only active sessions
// can request the step-up challenge for account closure.
func TestExpiredRefreshRecoveryRequiresNewLogin(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	tokens := sample(uuid.NewV7())
	handle, err := s.establish(ctx, tokens, time.Now().Add(time.Minute), nil)
	if err != nil {
		t.Fatal(err)
	}
	q := dbgen.New(s.pool)
	row, err := q.GetSession(ctx, digest(handle))
	if err != nil {
		t.Fatal(err)
	}
	pending := vault{Tokens: tokens, Key: identity.NewRefreshKey(), Started: time.Now().Add(-time.Minute)}
	if err := s.save(ctx, &row, pending, time.Time{}); err != nil {
		t.Fatal(err)
	}
	if n, err := q.QueueSessionRevocation(ctx, dbgen.QueueSessionRevocationParams{Digest: row.Digest, Generation: row.Generation - 1}); err != nil || n != 0 {
		t.Fatal("stale generation could revoke a newer session", err)
	}
	app := fiber.New()
	app.Get("/me", s.Private, s.Me)
	req := httptest.NewRequest("GET", s.origin+"/me", nil)
	req.Header.Set("Cookie", "__Host-"+sessionCookie+"="+handle)
	res, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(res.Body)
	if err != nil || res.StatusCode != 401 || !strings.Contains(string(body), "session_inactive") {
		t.Fatalf("expected session_inactive, got %d %s", res.StatusCode, body)
	}
	if _, err := q.GetSession(ctx, row.Digest); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal("expired pending vault is still usable")
	}
	var queued bool
	if err := s.pool.QueryRow(ctx, "SELECT revoke_at <= now() FROM user_sessions WHERE digest=$1", row.Digest).Scan(&queued); err != nil || !queued {
		t.Fatal("missing revocation for uncertain grant", err)
	}
}
