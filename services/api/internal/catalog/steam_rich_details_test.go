package catalog

import (
	"strings"
	"testing"
)

func TestRichDetailsCanonicalMarkup(t *testing.T) {
	raw := `<h2>About</h2><p>Words <strong>bold</strong></p><ul><li>One<li>Two</ul>
		<script>alert(1)</script><iframe src="https://example.org"></iframe>
		<svg><a href="javascript:alert(1)">x</a></svg>
		<a href="https://example.org/path" onclick="alert(2)">official</a>
		<a href="javascr&#105;pt:alert(3)">invalid</a>
		<img src="https://shared.steamstatic.com/abc.png" onerror="alert(4)">
		<img src="https://shared.steamstatic.com.evil.test/tracker.png">
		<video controls autoplay src="https://example.org/video"></video>`
	got, overflow := richMarkup(raw)
	if overflow {
		t.Fatal("unexpected markup limit")
	}
	for _, expected := range []string{"<h4>About</h4>", "<strong>bold</strong>", "<li>One</li><li>Two</li>", "https://example.org/path",
		"noopener noreferrer nofollow", "referrerpolicy", "https://shared.steamstatic.com/abc.png"} {
		if !strings.Contains(got, expected) {
			t.Errorf("missing %q in %q", expected, got)
		}
	}
	for _, banned := range []string{"script", "alert(", "onerror", "<video", "iframe", "evil.test", "<svg"} {
		if strings.Contains(got, banned) {
			t.Errorf("unsafe markup contains %s", banned)
		}
	}
	if v, overflow := richMarkup("[b]Steam[/b]"); overflow || !strings.Contains(v, "<b>Steam</b>") && !strings.Contains(v, "<strong>Steam</strong>") {
		t.Fatalf("Steam BBCode missing: %q", v)
	}
}

func TestRichDetailsMarkupBudgetAndSourceLanguage(t *testing.T) {
	long := strings.Repeat("<div>", 130) + "nested" + strings.Repeat("</div>", 130)
	review := reviewRichContent(SteamRichContent{Detailed: &long})
	if review.Detailed != nil || len(review.Truncated) != 1 || review.Truncated[0] != "detailed_description" {
		t.Fatal("oversized review did not diagnose the complete field")
	}
}

func TestSteamRichDetailsMediaAndTables(t *testing.T) {
	const alba = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1337010/extras/1bd7a9e6ba288a595ef961e295f2694b"
	const image = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/413150/extras/4aa7123b7bff518a6c3b640f51feb310.avif?t=1786554168"
	const lyca = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3421300/extras/9642b407746d28a546571d3a2bd2c76e"
	raw := `<p>Before</p><span class="bb_img_ctn"><video class="bb_img" autoplay muted loop playsinline width=628 height=250 poster="` + alba + `.poster.avif?t=1789140377">
		<source src="` + alba + `.webm?t=1789140377" type="video/webm; codecs=vp9">
		<source src="` + alba + `.mp4?t=1789140377" type="video/mp4">
		<source src="https://shared.akamai.steamstatic.com.invalid/video.mp4">
		<source src="https://shared.akamai.steamstatic.com/app/video.html">
		<source src="https://shared.akamai.steamstatic.com:444/app/video.mp4">
		</video></span><img src="` + image + `" width=600 height=105 onerror="alert(1)">
		<picture><source srcset="` + lyca + `.gif?t=1796493278&amp;quality=2">
		<source srcset="` + lyca + `.gif,https://external.invalid/pixel.gif">
		<img src="` + lyca + `.poster.avif?t=1796493278"></picture>
		<table><caption>Features</caption><tr><th scope="col">Edition</th><td colspan="2" style="color:red">Full</td></tr></table><p>After</p>`
	got, overflow := richMarkup(raw)
	if overflow {
		t.Fatal("unexpected markup limit")
	}
	last := -1
	for _, want := range []string{"<p>Before</p>", `<video controls="" playsinline="" preload="none" width="628" height="250"`,
		alba + ".poster.avif?t=1789140377", alba + ".webm?t=1789140377", alba + ".mp4?t=1789140377", image,
		`<picture><source srcset="` + lyca + `.gif?t=1796493278&amp;quality=2"`, lyca + `.poster.avif?t=1796493278`,
		`<table><caption>Features</caption><tbody><tr><th scope="col">Edition</th><td colspan="2">Full</td></tr></tbody></table>`, "<p>After</p>"} {
		if index := strings.Index(got, want); index <= last {
			t.Fatalf("missing or misplaced %q in %s", want, got)
		} else {
			last = index
		}
	}
	for _, bad := range []string{"autoplay", "onerror", ".invalid", ".html", ":444", "style="} {
		if strings.Contains(got, bad) {
			t.Errorf("unexpected %q in %s", bad, got)
		}
	}
	if publicMediaURL(image, "") != "" {
		t.Fatal("gallery media must retain its existing URL rules")
	}
	onlyVideo := raw[strings.Index(raw, "<video") : strings.Index(raw, "</video>")+len("</video>")]
	if result := sourceGameDescription(SteamRichContent{About: &onlyVideo}); result == nil || !strings.Contains(*result, "<video ") {
		t.Fatal("media-only body must be published")
	}
}

func TestGameSourceDescription(t *testing.T) {
	about, fallback := "<p>The game</p>", "<p>Fallback</p>"
	if result := sourceGameDescription(SteamRichContent{About: &about, Detailed: &fallback}); result == nil || *result != about {
		t.Fatalf("about description = %v", result)
	}
	empty := "<script>invalid</script>"
	if result := sourceGameDescription(SteamRichContent{About: &empty, Detailed: &fallback}); result == nil || *result != fallback {
		t.Fatalf("fallback description = %v", result)
	}
}
