package catalog

import (
	"strings"
	"testing"
)

func TestProfileWebsite(t *testing.T) {
	for raw, want := range map[string]string{
		"  ":                          "",
		" Example.COM/about?q=x#bio ": "https://example.com/about?q=x#bio",
		"http://example.com/notes":    "http://example.com/notes",
	} {
		if got, err := ProfileWebsite(raw); err != nil || got != want {
			t.Errorf("ProfileWebsite(%q) = %q, %v", raw, got, err)
		}
	}
	for _, raw := range []string{
		"//example.com", "https:///example.com", "example.com\\a", "example.com\n", "https://me@example.com",
		"javascript:alert(1)", "data:text/plain,hello", "file:///tmp", "https://", "bad host", "example.com:99999",
		"https://example.com/" + strings.Repeat("x", 2048),
	} {
		if _, err := ProfileWebsite(raw); err == nil {
			t.Errorf("accepted invalid URL %.40q", raw)
		}
	}
}
