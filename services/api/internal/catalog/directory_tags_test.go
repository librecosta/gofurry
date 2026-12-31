package catalog

import (
	"slices"
	"testing"
)

func TestDirectoryRules(t *testing.T) {
	valid := func(code string) bool {
		return slices.Contains([]string{"forum", "portfolio", "directory", "podcast"}, code)
	}
	anyTags, all, exclude := []string{"portfolio", "forum", "forum"}, []string{"directory"}, []string{"podcast"}
	if NormalizeTagSets(4, valid, &anyTags, &all, &exclude) != nil || !slices.Equal(anyTags, []string{"forum", "portfolio"}) {
		t.Fatal("unstable normalization")
	}
	if NormalizeTagSets(3, valid, &anyTags, &all, &exclude) != ErrInvalid {
		t.Fatal("limit must cover the union")
	}
	for _, code := range []string{"forum", "podcast", "adventure", "unknown", ""} {
		all = []string{code}
		if NormalizeTagSets(4, valid, &anyTags, &all, &exclude) != ErrInvalid {
			t.Fatalf("accepted %q", code)
		}
	}
	for _, mode := range []string{"SFW", "NSFW"} {
		if !ValidDirectoryRating("", mode) || !ValidDirectoryRating("sfw", mode) || ValidDirectoryRating("nsfw", mode) != (mode == "NSFW") || ValidDirectoryRating("other", mode) {
			t.Fatal(mode)
		}
	}
}
