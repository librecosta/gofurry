package editorial

import (
	"html"
	"net/url"
	"slices"
	"strings"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/text"
)

var markdown = goldmark.New(goldmark.WithExtensions(extension.GFM))

func parse(source []byte) ast.Node {
	return markdown.Parser().Parse(text.NewReader(source))
}

// RenderMarkdown uses the same safe HTML rules for previews and public documents.
// resolveImage can translate an exact object key to its deployment's public URL.
func RenderMarkdown(input string, resolveImage func(string) string) (string, error) {
	source := []byte(input)
	root := parse(source)
	var rejected []ast.Node
	_ = ast.Walk(root, func(node ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		switch node := node.(type) {
		case *ast.Image:
			target := resolveImage(string(node.Destination))
			if target == "" {
				target = html.UnescapeString(string(node.Destination))
			}
			if !webURL(target, true) {
				rejected = append(rejected, node)
			} else {
				node.Destination = []byte(target)
				node.SetAttributeString("loading", []byte("lazy"))
				node.SetAttributeString("referrerpolicy", []byte("no-referrer"))
			}
		case *ast.Link:
			target := html.UnescapeString(string(node.Destination))
			if !webURL(target, false) && !strings.HasPrefix(target, "#") {
				node.Destination = []byte("#")
			}
		case *ast.AutoLink:
			target := string(node.URL(source))
			if node.AutoLinkType != ast.AutoLinkEmail && !webURL(target, false) {
				rejected = append(rejected, node)
			}
		}
		return ast.WalkContinue, nil
	})
	for _, node := range rejected {
		if parent := node.Parent(); parent != nil {
			parent.RemoveChild(parent, node)
		}
	}
	var out strings.Builder
	err := markdown.Renderer().Render(&out, source, root)
	return out.String(), err
}

// MarkdownImageKeys recognizes only literal destinations so every managed key can
// also be located by the storage reference query, including reference-style images.
func MarkdownImageKeys(markdown string, objectKey func(string) string) []string {
	source := []byte(markdown)
	var keys []string
	_ = ast.Walk(parse(source), func(node ast.Node, entering bool) (ast.WalkStatus, error) {
		if node, ok := node.(*ast.Image); entering && ok {
			if key := objectKey(string(node.Destination)); key != "" {
				keys = append(keys, key)
			}
		}
		return ast.WalkContinue, nil
	})
	slices.Sort(keys)
	return slices.Compact(keys)
}

func webURL(raw string, image bool) bool {
	if strings.ContainsRune(raw, '\\') || strings.ContainsAny(raw, "\r\n\t") {
		return false
	}
	link, err := url.Parse(raw)
	return err == nil && link.Hostname() != "" && link.User == nil &&
		(link.Scheme == "https" || (!image && link.Scheme == "http"))
}
