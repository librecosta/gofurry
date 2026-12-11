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
