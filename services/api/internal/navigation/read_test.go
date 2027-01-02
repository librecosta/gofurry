package navigation

import "testing"

func TestDirectoryPageSize(t *testing.T) {
	for _, tc := range []struct{ requested, want int32 }{{0, 48}, {1, 1}, {24, 24}, {48, 48}} {
		f, err := normalize(Filters{Locale: "en", PageSize: tc.requested})
		if err != nil || f.PageSize != tc.want {
			t.Fatalf("requested %d, got %d, err %v", tc.requested, f.PageSize, err)
		}
	}
	for _, size := range []int32{-1, 49} {
		if _, err := normalize(Filters{Locale: "zh", PageSize: size}); err == nil {
			t.Fatalf("accepted page size %d", size)
		}
	}
}
