package management

import (
	json "encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"testing"
	"uuid"

	"github.com/gofiber/fiber/v3"
)

const mediaFixtureGame = "cajktrpb3s5gmkr1"
const mediaOps = "/internal/v1/ops/"

func mediaCursorRequest(t *testing.T, app *fiber.App, token, path string, status int, out any) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, mediaOps+path, nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("X-LC-Actor-ID", uuid.NewV7().String())
		req.Header.Set("X-LC-Actor-Name", "Native media tester")
		req.Header.Set("X-LC-Actor-Role", "operator")
		req.Header.Set("X-LC-Region", "CN")
		req.Header.Set("X-Request-ID", uuid.NewV7().String())
	}
	res, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != status {
		t.Fatalf("GET %s returned %d, want %d", path, res.StatusCode, status)
	}
	if out != nil {
		if err := json.UnmarshalRead(res.Body, out); err != nil {
			t.Fatal(err)
		}
	}
}
