package catalog

import (
	"testing"
	"time"
)

func TestGameEventTime(t *testing.T) {
	zone, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range []struct{ input, want string }{
		{"2026-03-08T02:30", ""},
		{"2026-05-01T12:45", "2026-05-01T16:45:00Z"},
		{"2026-11-01T01:30", "2026-11-01T05:30:00Z"},
		{"2026-11-01T01:30:00-05:00", "2026-11-01T06:30:00Z"},
		{"2026-11-01T01:30:00+08:00", ""},
	} {
		actual, err := eventInstant(p.input, zone)
		if p.want == "" && err != ErrInvalid || p.want != "" && (err != nil || actual.Format(time.RFC3339) != p.want) {
			t.Errorf("%s resolved to %s (%v), want %s", p.input, actual, err, p.want)
		}
	}
}
