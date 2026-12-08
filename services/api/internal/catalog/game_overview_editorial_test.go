package catalog

import (
	"strings"
	"testing"
)

func TestGameOverviewResourceURL(t *testing.T) {
	for _, test := range []struct{ raw, want string }{
		{"https://example.org/guide?tab=1#game%20catalog", "https://example.org/guide?tab=1#game%20catalog"},
		{"https://EXAMPLE.org:443/guide", "https://example.org/guide"},
		{"/guide", ""},
		{"javascript:alert(1)", ""},
		{"https://name:secret@example.org/", ""},
		{"https://example.org/#%0A", ""},
		{"https://example.org/#with space", ""},
		{"https://example.org/" + strings.Repeat("界", 224) + "#long-fragment", ""},
	} {
		got, err := gameOverviewResourceURL(test.raw)
		if got != test.want || (err == nil) != (test.want != "") {
			t.Errorf("resource URL normalization wanted %q, got %q (%v)", test.want, got, err)
		}
	}
}
