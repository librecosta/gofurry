package catalog

import (
	"strings"
	"testing"
)

func TestPublicMediaURL(t *testing.T) {
	const cdn = "https://shared.steamstatic.com"
	const streaming = "https://video.akamai.steamstatic.com"
	long := cdn + "/" + strings.Repeat("a", publicMediaURLBytes-len(cdn)-len("/.png")) + ".png"
	for _, tc := range []struct {
		name, url, format string
		valid             bool
	}{
		{"image", cdn + "/store_item_assets/steam/apps/42/library%20hero.png", "", true},
		{"regional mirror", "https://shared.st.dl.eccdnx.com/steam/apps/42/library_hero.jpg", "", true},
		{"China mirror", "https://shared.cdn.steamchina.queniuam.com/store_item_assets/steam/apps/42/logo.png", "", true},
		{"mirror video", "https://shared.st.dl.eccdnx.com/steam/apps/42/movie.mp4", ".mp4", false},
		{"mirror wrong path", "https://shared.st.dl.eccdnx.com/unrelated/logo.png", "", false},
		{"legacy Steam", "https://steamcdn-a.akamaihd.net/steam/apps/42/header.jpg", "", true},
		{"community", "https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/42/icon.jpg", "", true},
		{"default port", cdn + ":443/image.webp", "", true},
		{"MP4", streaming + "/movie.MP4", ".mp4", true},
		{"WebM", streaming + "/movie.webm", ".webm", true},
		{"HLS", streaming + "/hls.m3u8", ".m3u8", true},
		{"DASH", streaming + "/dash.mpd", ".mpd", true},
		{"exact byte limit", long, "", true},
		{"over byte limit", long[:len(long)-4] + "x.png", "", false},
		{"external", "https://example.com/image.jpg", "", false},
		{"suffix spoof", "https://shared.steamstatic.com.example.com/image.jpg", "", false},
		{"missing boundary", "https://notsteamstatic.com/image.jpg", "", false},
		{"mirror spoof", "https://shared.st.dl.eccdnx.com.example.com/steam/apps/42/logo.png", "", false},
		{"userinfo", "https://user:pass@shared.steamstatic.com/image.jpg", "", false},
		{"fragment", cdn + "/image.jpg#ref", "", false},
		{"query", cdn + "/image.jpg?token=private", "", false},
		{"empty query", cdn + "/image.jpg?", "", false},
		{"port", cdn + ":444/image.jpg", "", false},
		{"empty port", cdn + ":/image.jpg", "", false},
		{"insecure transport", "http://shared.steamstatic.com/image.jpg", "", false},
		{"traversal", cdn + "/a/../image.jpg", "", false},
		{"encoded traversal", cdn + "/a/%2e%2e/image.jpg", "", false},
		{"mixed slashes", cdn + "/a%2fb/image.jpg", "", false},
		{"double encoding", cdn + "/a/%252e%252e/image.jpg", "", false},
		{"backslash", cdn + "/a%5cb/image.jpg", "", false},
		{"invalid encoding", cdn + "/a%qq.jpg", "", false},
		{"non-UTF8", cdn + "/a%ff.jpg", "", false},
		{"control", cdn + "/a%0a.jpg", "", false},
		{"format control", cdn + "/a%E2%80%AE.jpg", "", false},
		{"SVG", cdn + "/asset.svg", "", false},
		{"wrong direct format", streaming + "/movie.webm", ".mp4", false},
		{"wrong manifest", streaming + "/dash.mpd", ".m3u8", false},
		{"thumbnail as video", streaming + "/movie.jpg", ".mp4", false},
		{"extensionless video", streaming + "/movie", ".mp4", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			want := ""
			if tc.valid {
				want = tc.url
			}
			if got := publicMediaURL(tc.url, tc.format); got != want {
				t.Fatalf("unexpected URL validation result (accepted=%t, want accepted=%t)", got != "", tc.valid)
			}
		})
	}
}
