package catalog

import "testing"

func TestWithinHomepageLimit(t *testing.T) {
	current := []string{"a", "b", "c", "d"}
	for _, tc := range []struct {
		next []string
		want bool
	}{
		{[]string{"a", "new"}, true},
		{[]string{"a", "b", "new"}, false},
		{[]string{"d", "a", "b", "c"}, true},
		{[]string{"d", "c", "a"}, true},
		{append(current, "new"), false},
	} {
		if withinHomepageLimit(tc.next, current, 2) != tc.want {
			t.Errorf("unexpected limit decision for %v", tc.next)
		}
	}
}
