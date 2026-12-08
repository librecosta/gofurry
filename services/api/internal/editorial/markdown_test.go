package editorial

import (
	"strings"
	"testing"
)

func TestRenderMarkdown(t *testing.T) {
	const key = "games/images/example.webp"
	input := `# Heading

**Bold**, *emphasis*, ~~Strike~~, and ` + "`inline`" + `

- First
- Second

1. Ordered

> Quoted

[Safe](https://example.org/a)
[Unsafe](javasc&#114;ipt:foo)
<javascript:foo>
![Data](data:image/svg+xml,unsafe)
![Protocol relative](//example.org/image.webp)
![Local][hero]

[hero]: games/images/example.webp

| Key | Value |
| --- | --- |
| One | Two |

---

    indented <tag>

~~~go
x := 1
~~~

<img src=x onerror=bad()>
<script>bad()</script>
`
	got, err := RenderMarkdown(input, func(raw string) string {
		if raw == key {
			return "https://cdn.example.org/" + key
		}
		return ""
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		"<h1>Heading</h1>", "<strong>Bold</strong>", "<em>emphasis</em>", "<del>Strike</del>",
		"<ul>", "<ol>", "<blockquote>", "<code>inline</code>", "<table>", "<hr>",
		"indented &lt;tag&gt;", "x := 1", "https://example.org/a",
		"<img src=\"https://cdn.example.org/" + key + "\" alt=\"Local\"", "referrerpolicy=\"no-referrer\"",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %q in %s", want, got)
		}
	}
	for _, forbidden := range []string{"<script", "onerror", "bad()", "href=\"javascript:", "src=\"data:", "src=\"//"} {
		if strings.Contains(got, forbidden) {
			t.Errorf("unexpected %q in %s", forbidden, got)
		}
	}
	keys := MarkdownImageKeys(input+"\n    ![Example](games/images/ignored.webp)\n", func(raw string) string {
		if strings.HasPrefix(raw, "games/images/") {
			return raw
		}
		return ""
	})
	if len(keys) != 1 || keys[0] != key {
		t.Fatalf("got image keys %v", keys)
	}
}
