package account

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	json "encoding/json/v2"
	"errors"
	"net/url"
	"path"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/gofiber/fiber/v3"
	identity "github.com/librecosta/identity-go"
	valkey "github.com/valkey-io/valkey-go/valkeycompat"
)

const (
	bindingCookie      = "gf_login"
	sessionCookie      = "gf_session"
	contentScopeCookie = "gf_content_scope"
)

func (s *Service) cookie(c fiber.Ctx, name, value string, expires time.Time) {
	if s.secure {
		name = "__Host-" + name
	}
	c.Cookie(&fiber.Cookie{Name: name, Value: value, Path: "/", HTTPOnly: true, Secure: s.secure, SameSite: fiber.CookieSameSiteLaxMode, Expires: expires})
}
func (s *Service) read(c fiber.Ctx, name string) string {
	if s.secure {
		name = "__Host-" + name
	}
	var value string
	count := 0
	c.Request().Header.VisitAllCookie(func(k, v []byte) {
		if string(k) == name {
			count++
			value = string(v)
		}
	})
	if count != 1 || len(value) != 43 {
		return ""
	}
	return value
}

// A non-identifying generation, never an access credential. Web alone verifies
// acceptance. Changing the generation invalidates even an in-flight mode response.
func (s *Service) contentScope(c fiber.Ctx, signedIn, reset bool) {
	old := s.read(c, contentScopeCookie)
	scope := strings.Repeat("0", 42)
	if old != "" {
		scope = old[1:]
	}
	if reset {
		var b [32]byte
		rand.Read(b[:])
		scope = base64.RawURLEncoding.EncodeToString(b[:])[:42]
	}
	state := "g"
	if signedIn {
		state = "u"
	}
	s.cookie(c, contentScopeCookie, state+scope, time.Now().Add(400*24*time.Hour))
}

type attempt struct {
	Transaction identity.Transaction
	ReturnTo    string
	ForSession  string
}

func localPath(raw string) bool {
	if len(raw) > 2048 || !strings.HasPrefix(raw, "/") || strings.ContainsAny(raw, "\\\r\n") {
		return false
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host != "" || u.IsAbs() || u.User != nil || !utf8.ValidString(u.Path) || strings.ContainsAny(u.Path, "\\%") || strings.IndexFunc(u.Path, unicode.IsControl) >= 0 {
		return false
	}
	clean := path.Clean(u.Path)
	return (u.Path == clean || u.Path == clean+"/" && clean != "/") && !strings.HasPrefix(strings.ToLower(clean), "/api/") && clean != "/api"
}

func redirect(c fiber.Ctx, target string) error {
	c.Set("Location", target)
	return c.Status(303).Send(nil)
}

func (s *Service) Login(c fiber.Ctx) error {
	back := c.Query("return_to", "/")
	if len(c.Request().URI().QueryArgs().PeekMulti("return_to")) > 1 {
		return failure(c, 400, "invalid_return_path")
	}
	if !localPath(back) {
		return failure(c, 400, "invalid_return_path")
	}
	client := s.client
	if c.Query("reauthenticate") == "1" {
		client = s.continuation
	}
	a := client.Begin()
	login := attempt{Transaction: a.Transaction, ReturnTo: back}
	target := string(a.URL)
	if c.Query("reauthenticate") == "1" {
		handle := s.read(c, sessionCookie)
		if handle == "" {
			return failure(c, 401, "sign_in_required")
		}
		login.ForSession = sessionTag(digest(handle))
		target += "#reauthenticate" // Identity Web hint only. No authority.
	}
	key := s.cache.Key("login", string(a.Transaction.State))
	raw, err := json.Marshal(login)
	if err != nil {
		return failure(c, 503, "login_unavailable")
	}
	data := s.seal.Seal(nil, nil, raw, []byte(key))
	ok, err := s.cache.SetNX(c.Context(), key, data, time.Until(a.Transaction.ExpiresAt)).Result()
	if err != nil || !ok {
		return failure(c, 503, "login_unavailable")
	}
	s.cookie(c, bindingCookie, string(a.Binding), a.Transaction.ExpiresAt)
	return redirect(c, target)
}

// Use the existing GET/DEL script ACL. Never remove a replacement receipt.
const takeAttempt = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0`

func (s *Service) consume(ctx context.Context, raw, binding string) (identity.Grant, attempt, error) {
	var grant identity.Grant
	continuation := strings.HasPrefix(raw, s.origin+CallbackPath+continuationQuery+"&")
	client := s.client
	if continuation {
		client = s.continuation
	}
	cb, err := client.ParseCallback(raw)
	if err != nil {
		return grant, attempt{}, err
	}
	key := s.cache.Key("login", string(cb.State()))
	data, err := s.cache.Get(ctx, key).Bytes()
	if errors.Is(err, valkey.Nil) {
		return grant, attempt{}, identity.ErrTransaction
	}
	if err != nil {
		return grant, attempt{}, err
	}
	plain, err := s.seal.Open(nil, nil, data, []byte(key))
	var a attempt
	if err != nil || json.Unmarshal(plain, &a) != nil || !localPath(a.ReturnTo) || (a.ForSession != "") != continuation {
		return grant, attempt{}, identity.ErrTransaction
	}
	grant, err = client.ValidateCallback(cb, a.Transaction, identity.Secret(binding))
	if err != nil && !errors.Is(err, identity.ErrCancelled) {
		return grant, attempt{}, err
	}
	// Immutable random keys. Only the caller that removes this exact receipt wins.
	consumed, e := s.cache.Eval(ctx, takeAttempt, []string{key}, data).Int()
	if e != nil {
		return grant, attempt{}, e
	}
	if consumed != 1 {
		return grant, attempt{}, identity.ErrTransaction
	}
	return grant, a, err
}

func (s *Service) Callback(c fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(c.Context(), 8*time.Second)
	defer cancel()
	raw := s.origin + string(c.Request().Header.RequestURI())
	grant, a, err := s.consume(ctx, raw, s.read(c, bindingCookie))
	if err != nil && !errors.Is(err, identity.ErrCancelled) {
		if errors.Is(err, identity.ErrTransaction) || errors.Is(err, identity.ErrCallback) {
			return redirect(c, "/?login_error=invalid_callback")
		}
		return redirect(c, "/?login_error=unavailable")
	}
	s.cookie(c, bindingCookie, "", time.Unix(1, 0))
	if errors.Is(err, identity.ErrCancelled) {
		return redirect(c, a.ReturnTo)
	}
	previous := &loginSource{}
	if old := s.read(c, sessionCookie); old != "" {
		previous.digest = digest(old)
		previous.reauthenticate = a.ForSession != ""
	}
	if a.ForSession != "" && (previous.digest == nil || sessionTag(previous.digest) != a.ForSession) {
		return redirect(c, "/?login_error=session_changed")
	}
	client := s.client
	if a.ForSession != "" {
		client = s.continuation
	}
	tokens, err := client.Exchange(ctx, grant)
	if err != nil {
		return redirect(c, "/?login_error=exchange_failed")
	}
	handle, err := s.establish(ctx, tokens, a.Transaction.ExpiresAt, previous)
	if err != nil {
		cleanup, stop := context.WithTimeout(context.Background(), time.Second)
		defer stop()
		_ = s.client.Revoke(cleanup, identity.Revocation{RefreshToken: tokens.RefreshToken})
		if errors.Is(err, errBlocked) {
			return redirect(c, "/?login_error=account_unavailable")
		}
		return redirect(c, "/?login_error=unavailable")
	}
	// A guest login carries forward a valid browser choice. An expired
	// browser session (marker but no handle) is not a first login.
	reset := previous.resetContent || previous.digest == nil && strings.HasPrefix(s.read(c, contentScopeCookie), "u")
	s.contentScope(c, true, reset)
	s.cookie(c, sessionCookie, handle, tokens.RefreshExpiresAt)
	return redirect(c, a.ReturnTo)
}
