//go:build integration

package account

import (
	json "encoding/json/v2"
	"errors"
	"io"
	"maps"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/librecosta/gofurry/services/api/internal/account/membership"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
)

func TestMembershipProfile(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	id := uuid.NewV7()
	if _, err := s.establish(ctx, sample(id), time.Now().Add(time.Minute), nil); err != nil {
		t.Fatal(err)
	}
	const update = "UPDATE users SET membership_tier=$2 WHERE id=$1"
	for invalid, code := range map[any]string{"none": "23514", "gold": "23514", nil: "23502"} {
		_, err := s.pool.Exec(ctx, update, id, invalid)
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != code {
			t.Fatalf("tier %v: expected SQLSTATE %s, got %v", invalid, code, err)
		}
	}
	q := dbgen.New(s.pool)
	for _, tier := range []membership.ProductTier{membership.ProductFree, membership.ProductGo, membership.ProductPlus, membership.ProductPro} {
		if _, err := s.pool.Exec(ctx, update, id, tier); err != nil {
			t.Fatal(err)
		}
		user, err := q.GetUser(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		data, err := json.Marshal(profile(user, time.Now())["membership"])
		want := map[string]string{"product_tier": string(tier), "ecosystem_tier": "none", "effective_tier": string(tier)}
		var got map[string]string
		if err != nil || json.Unmarshal(data, &got) != nil || !maps.Equal(got, want) {
			t.Fatalf("%s membership: %s, %v", tier, data, err)
		}
	}
}

func TestPrivateRoutesDuringValkeyLoss(t *testing.T) {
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
		if path == "/me" && string(data) != `{"authenticated":false}` {
			t.Fatalf("unexpected guest response: %s", data)
		}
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
	check("PATCH", "/name", s.origin, `{"display_name":"test","membership_tier":"pro"}`, 400)
	check("PATCH", "/name", s.origin, `{"display_name":"test"}`, 401)
	check("POST", "/close", s.origin, `{"action":"request","confirm":false}`, 400)
	row, e := dbgen.New(s.pool).GetSession(ctx, digest(handle))
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.decrypt(row); e != nil {
		t.Fatal("Valkey loss destroyed persistent session")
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
