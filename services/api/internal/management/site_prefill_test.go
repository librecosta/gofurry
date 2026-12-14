package management

import (
	"slices"
	"testing"
)

func TestSitePrefill(t *testing.T) {
	for _, test := range []struct{ page, locale, name, summary string }{
		{`{"language":"en-GB","open_graph":{"locale":"en_US","site_name":"Studio","title":"Long tagline","description":"About"},"title":"Home"}`, "en", "Studio", "About"},
		{`{"language":"zh-Hans","json_ld":[{"kind":"Organization","name":"Publisher"},{"kind":"WebSite","name":"画廊","description":"作品"}]}`, "zh", "画廊", "作品"},
		{`{"open_graph":{"locale":"zh_CN"},"title":"画廊"}`, "zh", "画廊", ""},
		{`{"language":"en","description":"About"}`, "en", "", "About"},
		{`{"language":"ja","open_graph":{"locale":"en_US","title":"Example"}}`, "", "Example", ""},
		{`{"language":"en","open_graph":{"locale":"zh_CN"},"title":"Conflicting"}`, "", "Conflicting", ""},
		{`{"language":"en","metadata_scope":"prefix","title":"Partial"}`, "", "Partial", ""},
		{`{"language":"zh-TW","title":"繁體"}`, "", "繁體", ""},
		{`{"twitter":{"title":"Unverified","description":"Unknown language"}}`, "", "Unverified", "Unknown language"},
	} {
		var result editorialPrefill
		result.readHTML([]byte(test.page))
		if len(result.Texts) != 1 || result.Texts[0].Locale != test.locale || result.Texts[0].Name != test.name || result.Texts[0].Summary != test.summary {
			t.Fatalf("unexpected site suggestion for %s: %+v", test.page, result.Texts)
		}
	}
	var result editorialPrefill
	result.readHTML([]byte(`{"icons":["https://example.org/apple.png","http://127.0.0.1/private","https://example.org/i?key=private"],"open_graph":{"image":"https://example.org/share.jpg"}}`))
	if !slices.Equal(result.Icons, []string{"https://example.org/apple.png"}) || len(result.Texts) != 0 {
		t.Fatal("icon-only page lost the safe candidate or invented copy")
	}
}
