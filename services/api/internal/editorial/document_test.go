package editorial

import (
	json "encoding/json/v2"
	"strings"
	"testing"
)

func TestAllowlistedDocument(t *testing.T) {
	resolve := func(key string) string {
		if key == "managed" {
			return "https://cdn.example.org/managed"
		}
		return ""
	}
	const doc = `{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"<read>","marks":[{"type":"link","attrs":{"href":"https://example.org/"}},{"type":"strike"}]}]},{"type":"image","attrs":{"src":"managed","alt":"a & b"}}]}`
	render := func(src string) (Rendered, error) {
		var n Node
		if err := json.Unmarshal([]byte(src), &n, json.RejectUnknownMembers(true)); err != nil {
			return Rendered{}, err
		}
		d := Draft{Schema: 1, Slug: "first", Priority: "normal", Topic: "announcement", Audience: "all", Texts: map[string]Translation{"en": {Title: "News", Doc: n}}, Cover: "managed", Alt: "Cover"}
		return d.Render("announcement", resolve)
	}
	r, err := render(doc)
	if err != nil || len(r.Assets) != 1 || !strings.Contains(r.Texts["en"].HTML, `target="_blank" rel="noopener"`) || !strings.Contains(r.Texts["en"].HTML, "<s>&lt;read&gt;</s>") || !strings.Contains(r.Texts["en"].HTML, `alt="a &amp; b"`) {
		t.Fatal(r, err)
	}
	for _, v := range []string{
		strings.Replace(doc, "https://example.org/", "data:text/plain,hello", 1),
		strings.Replace(doc, "managed", "https://example.org/not-managed.png", 1),
		strings.Replace(doc, "paragraph", "iframe", 1),
		strings.Replace(doc, "strike", "custom", 1),
		strings.Replace(doc, "a & b", "", 1),
		strings.Replace(doc, `"alt"`, `"style"`, 1),
		strings.Repeat(`{"type":"blockquote","content":[`, 18) + doc + strings.Repeat("]}", 18),
	} {
		if _, err = render(v); err == nil {
			t.Fatal("accepted unsupported document")
		}
	}
}
