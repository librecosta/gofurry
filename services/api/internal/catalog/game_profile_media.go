package catalog

import (
	"net/url"
	"path"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

const publicMediaURLBytes = 2048

type PublicGameMediaImage struct {
	Type   string `json:"asset_type"`
	Family string `json:"asset_family"`
	URL    string `json:"url"`
}

type PublicGameMovie struct {
	ID        string            `json:"movie_id"`
	Name      string            `json:"name"`
	Thumbnail string            `json:"thumbnail_url,omitempty"`
	Highlight *bool             `json:"highlight,omitempty"`
	Sources   SteamMovieSources `json:"sources"`
	WatchURL  string            `json:"watch_url,omitempty"`
}

func publicMediaImage(image GameSelectedImage) (PublicGameMediaImage, bool) {
	var family string
	switch image.Type {
	case "library_capsule", "library_hero", "library_logo", "library_capsule_2x", "library_hero_2x", "library_logo_2x":
		family = "library"
	case "community_icon":
		family = "community"
	case "header", "header_2x", "capsule", "capsule_v5", "main_capsule", "main_capsule_2x", "small_capsule", "small_capsule_2x",
		"hero_capsule", "hero_capsule_2x", "background", "background_raw", "page_background", "page_background_raw":
		family = "store"
	default:
		return PublicGameMediaImage{}, false
	}
	link := publicMediaURL(image.URL, "")
	return PublicGameMediaImage{Type: image.Type, Family: family, URL: link}, image.Family == family && link != ""
}

func publicMediaID(value string, allowZero bool) bool {
	n, err := strconv.ParseUint(value, 10, 64)
	return err == nil && (allowZero || n > 0) && strconv.FormatUint(n, 10) == value
}

func unsafeMediaRune(r rune) bool { return unicode.IsControl(r) || unicode.Is(unicode.Cf, r) }

// An empty format denotes a static image. StoreBrowse's additional mirrors
// are limited to their known static app-asset paths.
func publicMediaURL(raw, format string) string {
	return steamMediaURL(raw, format, false)
}

func steamMediaURL(raw, format string, allowQuery bool) string {
	if raw == "" || len(raw) > publicMediaURLBytes || strings.ContainsAny(raw, "#\\<>") ||
		!allowQuery && strings.Contains(raw, "?") ||
		strings.ContainsFunc(raw, func(r rune) bool { return unsafeMediaRune(r) || unicode.IsSpace(r) }) {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Opaque != "" || !strings.HasPrefix(u.Path, "/") {
		return ""
	}
	host := strings.ToLower(u.Hostname())
	if !strings.EqualFold(u.Host, host) && !strings.EqualFold(u.Host, host+":443") {
		return ""
	}
	if strings.HasPrefix(host, ".") || strings.Contains(host, "..") {
		return ""
	}
	switch host {
	case "shared.st.dl.eccdnx.com", "shared.cdn.steamchina.queniuam.com":
		assetPath := strings.HasPrefix(u.EscapedPath(), "/store_item_assets/steam/apps/") ||
			strings.HasPrefix(u.EscapedPath(), "/steam/apps/")
		if format != "" || !assetPath {
			return ""
		}
	case "steamcdn-a.akamaihd.net", "steamuserimages-a.akamaihd.net":
	default:
		if !strings.HasSuffix(host, ".steamstatic.com") && !strings.HasSuffix(host, ".steamcontent.com") {
			return ""
		}
	}
	for segment := range strings.SplitSeq(u.EscapedPath()[1:], "/") {
		decoded, err := url.PathUnescape(segment)
		if err != nil || !utf8.ValidString(decoded) || decoded == "" || decoded == "." || decoded == ".." ||
			strings.ContainsAny(decoded, "/\\%<>") || strings.ContainsFunc(decoded, unsafeMediaRune) {
			return ""
		}
	}
	ext := strings.ToLower(path.Ext(u.Path))
	if format != "" {
		if ext != format {
			return ""
		}
	} else {
		switch ext {
		case ".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif":
		default:
			return ""
		}
	}
	link := u.String()
	if len(link) > publicMediaURLBytes {
		return ""
	}
	return link
}
