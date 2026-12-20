package account

import (
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"strings"
	"testing"
	"time"
)

func TestClosureAuthenticationWindow(t *testing.T) {
	auth := time.Date(2026, 1, 1, 12, 0, 0, 123000, time.UTC)
	for _, elapsed := range []time.Duration{-1, 0, 5 * time.Minute, 306 * time.Second, 6 * time.Minute, 1799 * time.Second, 30*time.Minute - time.Nanosecond, 30 * time.Minute, 31 * time.Minute, 400 * 24 * time.Hour} {
		if recent(auth, auth.Add(elapsed)) != (elapsed >= 0 && elapsed < 1800*time.Second) {
			t.Errorf("unexpected authentication decision at %v", elapsed)
		}
	}
}

func TestDisplayNames(t *testing.T) {
	for raw, want := range map[string]string{"  毛 球  ": "毛 球", "Alice 24": "Alice 24", "Cafe\u0301": "Café", "🌈": "🌈", "👨‍👩‍👧‍👦": "👨‍👩‍👧‍👦", strings.Repeat("👩🏽‍💻", 24): strings.Repeat("👩🏽‍💻", 24)} {
		if got, ok := normalize(raw); !ok || got != want {
			t.Error("valid name rejected")
		}
	}
	for _, bad := range []string{"", "  ", "\u200d", "\u200b", "\nhello", "a\tb", "a\u2028b", "a\u202eb", "\x00", strings.Repeat("🇫🇷", 25)} {
		if _, ok := normalize(bad); ok {
			t.Error("invalid name accepted")
		}
	}
	now := time.Now()
	for _, uid := range []int32{1, 10000000} {
		p := profile(dbgen.User{Uid: uid}, now)
		if p["uid"] != uid || p["display_name"] != (*string)(nil) || p["can_change_display_name"] != true {
			t.Fatal("default name must remain localizable")
		}
	}
	u := dbgen.User{DisplayNameChangedAt: timestamp(now)}
	u.DisplayName.Valid = true
	end := now.Add(720 * time.Hour)
	if profile(u, end.Add(-time.Nanosecond))["can_change_display_name"] != false || profile(u, end)["can_change_display_name"] != true {
		t.Fatal("cooldown boundary")
	}
}

func TestLocalPath(t *testing.T) {
	for _, s := range []string{"/", "/start", "/zh/games/?search=two%20words#results", "/sites/?link=https%3A%2F%2Fexample.org"} {
		if !localPath(s) {
			t.Errorf("rejected %q", s)
		}
	}
	for _, s := range []string{"//evil.example", "https://evil.example", "/\\host", "/%5chost", "/..//host", "/%2fhost", "/%252fhost", "/api/v1/auth/login", "/a%0db", "/\n", "//", "/./x"} {
		if localPath(s) {
			t.Errorf("accepted %q", s)
		}
	}
}
