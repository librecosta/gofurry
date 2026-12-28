package editorial

import (
	"errors"
	"html"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

var ErrDocument = errors.New("invalid publication document")

type Draft struct {
	Schema   int                    `json:"schema"`
	Slug     string                 `json:"slug"`
	Category string                 `json:"category"`
	Tags     []string               `json:"tags"`
	Cover    string                 `json:"cover"`
	Alt      string                 `json:"cover_alt"`
	Texts    map[string]Translation `json:"texts"`
	Topic    string                 `json:"topic"`
	Priority string                 `json:"priority"`
	Audience string                 `json:"audience"`
	UID      int                    `json:"uid,omitempty"`
	Tier     string                 `json:"tier,omitempty"`
	Expires  *time.Time             `json:"expires_at,omitempty"`
}
type Translation struct {
	Title       string `json:"title"`
	Summary     string `json:"summary"`
	SEO         string `json:"seo_title"`
	Description string `json:"seo_description"`
	Doc         Node   `json:"doc"`
}
type Node struct {
	Type    string         `json:"type"`
	Text    string         `json:"text,omitempty"`
	Attrs   map[string]any `json:"attrs,omitempty"`
	Marks   []Mark         `json:"marks,omitempty"`
	Content []Node         `json:"content,omitempty"`
}
type Mark struct {
	Type  string         `json:"type"`
	Attrs map[string]any `json:"attrs,omitempty"`
}
type PublishedTranslation struct {
	Translation
	HTML string `json:"html"`
}
type Rendered struct {
	Draft
	Texts  map[string]PublishedTranslation `json:"texts"`
	Assets []string                        `json:"assets"`
	URL    string                          `json:"cover_url"`
}

var Slug = regexp.MustCompile("^[a-z0-9]+(-[a-z0-9]+)*$")

func bounded(value string, max int) bool {
	return utf8.RuneCountInString(value) <= max && !strings.ContainsRune(value, 0)
}
func (d Draft) Render(kind string, resolve func(string) string) (Rendered, error) {
	out := Rendered{Draft: d, Texts: map[string]PublishedTranslation{}, Assets: []string{}}
	if !slices.Contains([]string{"article", "announcement", "notice"}, kind) || d.Schema != 1 || len(d.Texts) < 1 || len(d.Texts) > 2 ||
		(kind != "notice" && (!Slug.MatchString(d.Slug) || len(d.Slug) > 80)) ||
		!bounded(d.Category, 48) || len(d.Tags) > 16 || !bounded(d.Alt, 180) ||
		!slices.Contains([]string{"normal", "important", "urgent"}, d.Priority) ||
		!slices.Contains([]string{"announcement", "update"}, d.Topic) {
		return out, ErrDocument
	}
	switch d.Audience {
	case "uid":
		if d.UID != 1 && (d.UID < 10000000 || d.UID > 99999999) {
			return out, ErrDocument
		}
	case "tier":
		if !slices.Contains([]string{"free", "go", "plus", "pro"}, d.Tier) {
			return out, ErrDocument
		}
	case "all":
	default:
		return out, ErrDocument
	}
	for _, tag := range d.Tags {
		if strings.TrimSpace(tag) == "" || !bounded(tag, 40) {
			return out, ErrDocument
		}
	}
	image := func(key string) string {
		u := resolve(key)
		if u != "" && !slices.Contains(out.Assets, key) {
			out.Assets = append(out.Assets, key)
		}
		return u
	}
	if d.Cover != "" {
		out.URL = image(d.Cover)
		if out.URL == "" || strings.TrimSpace(d.Alt) == "" {
			return out, ErrDocument
		}
	}
	for lang, t := range d.Texts {
		if (lang != "zh" && lang != "en") || strings.TrimSpace(t.Title) == "" || !bounded(t.Title, 180) || !bounded(t.Summary, 600) || !bounded(t.SEO, 180) || !bounded(t.Description, 320) || t.Doc.Type != "doc" {
			return out, ErrDocument
		}
		r := renderer{image: image}
		if !r.write(t.Doc, 0) || !r.visible || len(out.Assets) > 60 || r.Len() > 480<<10 {
			return out, ErrDocument
		}
		out.Texts[lang] = PublishedTranslation{t, r.String()}
	}
	slices.Sort(out.Assets)
	return out, nil
}

type renderer struct {
	strings.Builder
	image   func(string) string
	visible bool
	count   int
}

func attrs(a map[string]any, keys ...string) bool {
	for k, v := range a {
		if !slices.Contains(keys, k) {
			return false
		}
		if v != nil {
			switch v.(type) {
			case string, float64:
			default:
				return false
			}
		}
	}
	return true
}
func str(a map[string]any, k string) string { v, _ := a[k].(string); return v }
func (r *renderer) write(n Node, depth int) bool {
	r.count++
	if depth > 16 || r.count > 10000 || len(n.Marks) > 8 || r.Len() > 480<<10 {
		return false
	}
	if n.Type != "text" && (n.Text != "" || len(n.Marks) > 0) {
		return false
	}
	if len(n.Attrs) > 0 && !slices.Contains([]string{"heading", "orderedList", "codeBlock", "image"}, n.Type) {
		return false
	}
	var open, close string
	switch n.Type {
	case "doc":
		if depth != 0 {
			return false
		}
	case "paragraph":
		open, close = "<p>", "</p>"
	case "heading":
		if !attrs(n.Attrs, "level") {
			return false
		}
		switch n.Attrs["level"] {
		case float64(2):
			open, close = "<h2>", "</h2>"
		case float64(3):
			open, close = "<h3>", "</h3>"
		default:
			return false
		}
	case "bulletList":
		open, close = "<ul>", "</ul>"
	case "orderedList":
		if !attrs(n.Attrs, "start", "type") {
			return false
		}
		start, ok := n.Attrs["start"].(float64)
		if !ok || start < 1 || start > 1e9 || float64(int(start)) != start {
			return false
		}
		open, close = "<ol start=\""+strconv.Itoa(int(start))+"\">", "</ol>"
	case "listItem":
		open, close = "<li>", "</li>"
	case "blockquote":
		open, close = "<blockquote>", "</blockquote>"
	case "codeBlock":
		if !attrs(n.Attrs, "language") {
			return false
		}
		open, close = "<pre><code>", "</code></pre>"
	case "horizontalRule", "hardBreak":
		if n.Type == "hardBreak" {
			r.WriteString("<br>")
		} else {
			r.WriteString("<hr>")
		}
		return len(n.Content) == 0
	case "image":
		if !attrs(n.Attrs, "src", "alt", "title", "width", "height") {
			return false
		}
		src := r.image(str(n.Attrs, "src"))
		alt := str(n.Attrs, "alt")
		if src == "" || strings.TrimSpace(alt) == "" || !bounded(alt, 180) {
			return false
		}
		r.WriteString(`<img loading="lazy" referrerpolicy="no-referrer" src="` + html.EscapeString(src) + `" alt="` + html.EscapeString(alt) + `">`)
		r.visible = true
		return len(n.Content) == 0
	case "text":
		if len(n.Content) > 0 || !bounded(n.Text, 200000) {
			return false
		}
		for _, mark := range n.Marks {
			if mark.Type != "link" && len(mark.Attrs) != 0 {
				return false
			}
			switch mark.Type {
			case "bold":
				open += "<strong>"
				close = "</strong>" + close
			case "italic":
				open += "<em>"
				close = "</em>" + close
			case "strike":
				open += "<s>"
				close = "</s>" + close
			case "code":
				open += "<code>"
				close = "</code>" + close
			case "link":
				href := str(mark.Attrs, "href")
				u, err := url.Parse(href)
				if !attrs(mark.Attrs, "href", "target", "rel", "class", "title") || !bounded(href, 2048) || err != nil || u.Hostname() == "" || u.User != nil || (u.Scheme != "https" && u.Scheme != "http") || strings.Contains(href, "\\") {
					return false
				}
				open += `<a target="_blank" rel="noopener noreferrer" href="` + html.EscapeString(href) + `">`
				close = "</a>" + close
			default:
				return false
			}
		}
		r.WriteString(open + html.EscapeString(n.Text) + close)
		if strings.TrimSpace(n.Text) != "" {
			r.visible = true
		}
		return true
	default:
		return false
	}
	r.WriteString(open)
	for _, child := range n.Content {
		inline := child.Type == "text" || child.Type == "hardBreak"
		list := n.Type == "bulletList" || n.Type == "orderedList"
		if (child.Type == "listItem") != list || inline != (n.Type == "heading" || n.Type == "paragraph" || n.Type == "codeBlock") ||
			(n.Type == "codeBlock" && (child.Type != "text" || len(child.Marks) > 0)) || !r.write(child, depth+1) {
			return false
		}
	}
	r.WriteString(close)
	return true
}
