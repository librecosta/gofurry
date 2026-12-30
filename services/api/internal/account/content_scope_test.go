package account

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gofiber/fiber/v3"
)

func TestContentScope(t *testing.T) {
	s := &Service{secure: true}
	app := fiber.New()
	app.Get("/", func(c fiber.Ctx) error {
		s.contentScope(c, c.Query("signed") == "1", c.Query("reset") == "1")
		return c.SendStatus(204)
	})
	next := func(old *http.Cookie, query string) *http.Cookie {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, "https://example.test/?"+query, nil)
		if old != nil {
			req.AddCookie(old)
		}
		res, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		cookies := res.Cookies()
		if len(cookies) != 1 {
			t.Fatal("missing scope")
		}
		c := cookies[0]
		if c.Name != "__Host-gf_content_scope" || !c.Secure || !c.HttpOnly || c.Path != "/" || c.SameSite != http.SameSiteLaxMode || len(c.Value) != 43 {
			t.Fatal("invalid scope cookie")
		}
		return c
	}
	guest := next(nil, "reset=1")
	login := next(guest, "signed=1")
	reauth := next(login, "signed=1")
	other := next(reauth, "signed=1&reset=1")
	logout := next(other, "reset=1")
	if guest.Value[0] != 'g' || login.Value[0] != 'u' || guest.Value[1:] != login.Value[1:] || login.Value != reauth.Value ||
		other.Value == reauth.Value || logout.Value[0] != 'g' || logout.Value[1:] == other.Value[1:] {
		t.Fatal("unexpected visibility boundary")
	}
}
