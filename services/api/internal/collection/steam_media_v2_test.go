package collection

import (
	"encoding/json/jsontext"
	"errors"
	"strings"
	"testing"
)

func TestSteamMediaWireValidation(t *testing.T) {
	base := jsontext.Value(`{"app_id":434000,"images":{},"movies":[{"movie_id":"9007199254740993","name":"Test","order":1,"sources":{"hls_h264":"https://video.steamstatic.com/t.m3u8","dash_h264":"https://video.steamstatic.com/t.mpd"}}],"screenshots":[{"screenshot_id":"0","full_url":"https://shared.steamstatic.com/t.png","order":2}],"truncated":true}`)
	o := observation{identity: identity{Capability: intakeCapability, Schema: 2}, Data: base, State: "present",
		Scope:                 segmentScope{scope: scope{Locale: "en", Region: "us", EgressRegion: "cn"}, Dimensions: map[string]string{"section": "media"}},
		ExecutionEgressRegion: "hk"}
	c, err := normalizeSteam(o, "434000")
	if err != nil {
		t.Fatal(err)
	}
	if !sameParams(c.Data, base) {
		t.Fatal("structured projection changed wire facts")
	}
	for _, invalid := range []string{
		strings.Replace(string(base), "video.steamstatic.com", "video.steamstatic.com.example", 1),
		strings.Replace(string(base), "t.m3u8", "t.mp4", 1),
		strings.Replace(string(base), `"truncated":true`, `"truncated":true,"unknown":true`, 1),
		strings.Replace(string(base), `"movie_id":"9007199254740993"`, `"movie_id":9007199254740993`, 1),
		strings.Repeat(" ", steamMediaBytes) + string(base),
	} {
		o.Data = jsontext.Value(invalid)
		if _, err := normalizeSteam(o, "434000"); err == nil {
			t.Fatal("accepted invalid known payload")
		}
	}
	o.Data = base
	if _, err := normalizeSteam(o, "1332010"); !errors.Is(err, errMediaIdentity) {
		t.Fatal("wrong AppID was not distinguished from malformed media")
	}
}
