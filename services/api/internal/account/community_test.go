package account

import (
	"strings"
	"testing"
	"uuid"
)

func TestSubmissionInput(t *testing.T) {
	token := uuid.NewV7()
	base := communityRequest{Action: "submit", Kind: "site", Locale: "en", Token: &token, Rating: "unknown", Credit: new(bool), Body: " 🐾 "}
	for _, tc := range []struct{ kind, raw, want string }{
		{"site", "HTTPS://EXAMPLE.org:443/a", "https://example.org/a"},
		{"site", "https://a.example/path?k=v", "https://a.example/path?k=v"},
		{"site", "https://user@example.org", ""},
		{"site", "javascript:alert(1)", ""},
		{"game", "https://store.steampowered.com/app/290340/Armello/?l=schinese", "290340"},
		{"game", "290340", "290340"},
		{"game", "0", ""}, {"game", "4294967296", ""}, {"game", "https://store.steampowered.com.example/app/1", ""},
		{"game", "https://example.org@app.steampowered.com/app/1", ""}, {"game", "https://store.steampowered.com/sub/2", ""},
	} {
		r := base
		r.Kind = tc.kind
		r.Identifier = tc.raw
		if ok := r.valid(); ok != (tc.want != "") || ok && r.Identifier != tc.want {
			t.Errorf("invalid normalization: %q", tc.raw)
		}
	}
	for _, kind := range []string{"site_fix", "game_fix"} {
		r := base
		r.Kind = kind
		r.Rating = ""
		r.Category = "taxonomy"
		r.Target = "1234567890abcdef"
		if !r.valid() {
			t.Fatal(kind)
		}
		r.Category = "media"
		if r.valid() != (kind == "game_fix") {
			t.Fatal("category isolation")
		}
	}
}
func TestCommunityInput(t *testing.T) {
	r := communityRequest{Action: "save", Kind: "game", Locale: "zh", Target: "1234567890abcdef", Body: "   "}
	if r.valid() {
		t.Fatal("missing recommendation")
	}
	r.Positive = new(bool)
	if !r.valid() || r.Body != "" {
		t.Fatal("rating without text")
	}
	r.Spoiler = true
	if r.valid() {
		t.Fatal("spoiler without text")
	}
	r.Body = strings.Repeat("🐾", 2000)
	if !r.valid() {
		t.Fatal("Unicode limit")
	}
	r.Kind = "site"
	if r.valid() {
		t.Fatal("site spoiler")
	}
	r.Spoiler = false
	r.Body += "!"
	if r.valid() {
		t.Fatal("length")
	}
}

func TestRelationInput(t *testing.T) {
	r := communityRequest{Locale: "zh", Action: "relations", Direction: "following", UID: 92000001}
	if !r.valid() {
		t.Fatal("public list")
	}
	r.Action = "my_relations"
	if r.valid() {
		t.Fatal("management reads cannot select a user")
	}
	r.UID = 0
	if !r.valid() {
		t.Fatal("own list")
	}
	r.Cursor = 92000002
	if r.valid() {
		t.Fatal("incomplete cursor")
	}
	r = communityRequest{Locale: "en", Action: "follow"}
	if r.valid() {
		t.Fatal("missing target")
	}
	r.UID = 92000002
	if !r.valid() {
		t.Fatal("follow by public UID")
	}
}

func TestProfileFiltering(t *testing.T) {
	r := communityRequest{Locale: "en", Action: "profile", UID: 92000001, Sort: "popular", Tab: "reviews"}
	if !r.valid() {
		t.Fatal("popular reviews")
	}
	r.Sort = "unsupported"
	if r.valid() {
		t.Fatal("invalid sort")
	}
	for _, field := range []string{"show_following", "show_followers"} {
		p := communityRequest{Locale: "zh", Action: "preferences", Field: field, Enabled: new(bool)}
		if !p.valid() {
			t.Fatal(field)
		}
	}
}

func TestModerationInput(t *testing.T) {
	token := uuid.NewV7()
	for _, tc := range []struct {
		field, category, body string
		want                  bool
	}{
		{"bio", "spam", strings.Repeat("🐾", 500), true},
		{"bio", "spam", strings.Repeat("🐾", 501), false},
		{"avatar", "privacy", "", true},
		{"website", "other", "  ", false},
		{"behavior", "spam", "  ", false},
		{"behavior", "danger", "details", true},
		{"files", "privacy", "details", false},
	} {
		r := communityRequest{Action: "profile_report", UID: 12345678, Field: tc.field, Category: tc.category, Body: tc.body, Locale: "zh", Token: &token}
		if r.valid() != tc.want {
			t.Errorf("unexpected validation for %s/%s (%d bytes)", tc.field, tc.category, len(tc.body))
		}
	}
	r := communityRequest{Action: "service_appeal", Locale: "en", Body: "Please review", Token: &token}
	if r.valid() {
		t.Fatal("missing decision")
	}
	r.Revision = 1
	if !r.valid() {
		t.Fatal("valid appeal")
	}
}
