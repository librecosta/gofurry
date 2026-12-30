package account

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	identity "github.com/librecosta/identity-go"
)

func TestIdentityTransport(t *testing.T) {
	const issuer = "https://accounts.librecosta.com"
	const origin = "https://gofurry.com"
	id, secret := uuid.NewV7().String(), "lcapp_"+string(identity.NewRefreshKey())
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, password, ok := r.BasicAuth()
		if !ok || user != id || password != secret || r.Method != "GET" || r.URL.Path != "/api/v1/client/accounts/pending" {
			t.Error("unexpected lifecycle request")
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"items":[],"next_cursor":null}`)
	}))
	defer api.Close()
	browser := httptest.NewServer(http.NotFoundHandler())
	defer browser.Close()
	const local = "http://127.0.0.2:5174"
	for _, tc := range []struct {
		name, issuer, origin, api string
		invalid                   bool
	}{
		{"default", issuer, origin, "", false},
		{"docker", issuer, origin, "http://identity-api:8080", false},
		{"public HTTP rejected", issuer, origin, "http://api.example.org:8080", true},
		{"loopback default", api.URL, local, "", false},
		{"loopback split", browser.URL, local, api.URL, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "config.yaml")
			data := fmt.Sprintf(`server:
  address: 127.0.0.1:17321
logging:
  slow_request: 1s
identity:
  issuer: %s
  origin: %s
  application_id: %s
  application_secret: %s
  vault_key: %s
  loopback_http: %t
`, tc.issuer, tc.origin, id, secret, strings.Repeat("A", 43), tc.origin == local)
			if tc.api != "" {
				data += "  api_base_url: " + tc.api + "\n"
			}
			if err := os.WriteFile(path, []byte(data), 0600); err != nil {
				t.Fatal(err)
			}
			cfg, err := platform.LoadConfig(path)
			if err != nil || cfg.Identity == nil || cfg.Identity.APIBaseURL != tc.api {
				t.Fatal("identity configuration", err)
			}
			s, err := New(*cfg.Identity, &pgxpool.Pool{}, &platform.Valkey{})
			if tc.invalid {
				if err != errConfig {
					t.Fatal("invalid API origin accepted")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			a := s.client.Begin()
			if !strings.HasPrefix(string(a.URL), tc.issuer+"/authorize?") || a.Transaction.Issuer != tc.issuer ||
				a.Transaction.RedirectURI != tc.origin+CallbackPath || s.identityAccountURL != tc.issuer+"/account" {
				t.Fatal("API origin changed browser navigation or issuer")
			}
			if tc.origin == local {
				if _, err := s.client.ListPendingAccounts(t.Context(), ""); err != nil {
					t.Fatal(err)
				}
			}
		})
	}
}
