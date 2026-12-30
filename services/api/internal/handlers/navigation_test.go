package handlers

import (
	"bytes"
	"context"
	json "encoding/json/v2"
	"net"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/requestid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/rs/zerolog"
	vk "github.com/valkey-io/valkey-go"
	valkey "github.com/valkey-io/valkey-go/valkeycompat"
	"github.com/valyala/fasthttp"
)

type closedState struct{ valkey.Cmdable }

func (closedState) Eval(context.Context, string, []string, ...any) *valkey.Cmd {
	c := new(valkey.Cmd)
	c.SetErr(vk.ErrClosing)
	return c
}

func TestInteractionDiagnostics(t *testing.T) {
	const origin = "https://example.org"
	const peer = "192.0.2.1"
	const visitor = "192.0.2.2"
	app := fiber.New(fiber.Config{TrustProxy: true, TrustProxyConfig: fiber.TrustProxyConfig{Proxies: []string{peer}}})
	app.Use(requestid.New())
	// A closed client fails before any database access.
	client := &platform.Valkey{Cmdable: closedState{}}
	counter := navigation.NewCounter(navigation.New(&pgxpool.Pool{}), client, make([]byte, 32))
	var logs bytes.Buffer
	app.Post("/api/v1/sites/:publicID/interactions", NavigationInteraction(counter, origin, true, zerolog.New(&logs)))
	for _, tc := range []struct {
		origin, site, peer, forwarded, reason string
		status                                int
	}{
		{"https://private.invalid", "same-origin", peer, visitor, "origin_mismatch", 403},
		{origin, "", peer, visitor, "fetch_site_mismatch", 403},
		{origin, "same-origin", visitor, visitor, "untrusted_peer", 403},
		{origin, "same-origin", peer, "", "invalid_forwarded_ip", 403},
		{origin, "same-origin", peer, visitor + ", " + peer, "invalid_forwarded_ip", 403},
		{origin, "same-origin", peer, visitor, "interaction_reservation_failed", 503},
	} {
		logs.Reset()
		c := &fasthttp.RequestCtx{}
		c.SetRemoteAddr(&net.TCPAddr{IP: net.ParseIP(tc.peer), Port: 12345})
		c.Request.SetRequestURI("/api/v1/sites/b004000000000011/interactions")
		c.Request.Header.SetMethod("POST")
		c.Request.Header.SetContentType("application/json")
		c.Request.Header.Set("X-Request-ID", "interaction-test")
		c.Request.Header.Set("Origin", tc.origin)
		c.Request.Header.Set("Sec-Fetch-Site", tc.site)
		c.Request.Header.Set("X-Forwarded-For", tc.forwarded)
		c.Request.Header.Set("Authorization", "Bearer private")
		c.Request.SetBodyString(`{"type":"outbound_click"}`)
		app.Handler()(c)
		var fields map[string]any
		if err := json.Unmarshal(logs.Bytes(), &fields); err != nil {
			t.Fatal(err)
		}
		if c.Response.StatusCode() != tc.status || fields["request_id"] != "interaction-test" || fields["reason"] != tc.reason {
			t.Fatalf("unexpected response or log for %s", tc.reason)
		}
		if tc.status == 503 && fields["error_class"] != "valkey" {
			t.Error("missing Valkey error class")
		}
		for _, secret := range []string{peer, visitor, "private", "client is closed", "nav:", "type"} {
			if strings.Contains(logs.String(), secret) {
				t.Errorf("sensitive input or driver detail logged for %s", tc.reason)
			}
		}
	}
}
