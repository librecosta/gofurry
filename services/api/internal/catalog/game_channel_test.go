package catalog

import (
	"errors"
	"testing"
)

func TestEditorialTagDirectoryCursor(t *testing.T) {
	market := ChannelMarket{Country: "cn"}
	criteria := ChannelCriteria{Locale: "zh", Tag: "visual-novel", Limit: 1}
	if err := criteria.normalize("directory"); err != nil {
		t.Fatal(err)
	}
	cursor, err := newChannelCursor(criteria, market, "directory", "", 0)
	if err != nil {
		t.Fatal(err)
	}
	cursor.ID = "0000000000000001"
	criteria.After = cursor.encode()
	if _, err := newChannelCursor(criteria, market, "directory", "", 0); err != nil {
		t.Fatal(err)
	}
	criteria.Tag = "adventure"
	if _, err := newChannelCursor(criteria, market, "directory", "", 0); !errors.Is(err, ErrInvalid) {
		t.Fatalf("changed tag yielded %v", err)
	}
	criteria.Tag = "visual_novel"
	if err := criteria.normalize("directory"); !errors.Is(err, ErrInvalid) {
		t.Fatalf("malformed tag yielded %v", err)
	}
}

func TestReferenceMarketCursor(t *testing.T) {
	var base ChannelMarket
	for _, bad := range []string{"gb", "USD", "hk,hk", "us,cn,jp,hk", "us,", ",hk"} {
		if _, ok := base.WithRegions(bad); ok {
			t.Fatalf("accepted markets %q", bad)
		}
	}
	auto, valid := base.WithRegions("cn,hk,us")
	if !valid {
		t.Fatal("valid markets rejected")
	}
	criteria := ChannelCriteria{Locale: "zh", Limit: 15}
	cursor, err := newChannelCursor(criteria, auto, "directory", "", 0)
	if err != nil {
		t.Fatal(err)
	}
	cursor.ID = "0000000000000001"
	criteria.After = cursor.encode()
	manual, _ := base.WithRegions("cn")
	if _, err := newChannelCursor(criteria, manual, "directory", "", 0); !errors.Is(err, ErrInvalid) {
		t.Fatal("cursor reused across market policies")
	}
}
