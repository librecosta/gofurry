package collection

import (
	"strconv"
	"testing"

	"github.com/librecosta/gofurry/services/api/internal/platform"
)

func BenchmarkSteamCatalogSelection(b *testing.B) {
	d := Discovery{config: platform.DiscoveryConfig{ExplorePerDay: 1}}
	for _, size := range []int{100, 1000, 10000} {
		b.Run(strconv.Itoa(size), func(b *testing.B) {
			rows := make([]catalogRow, size)
			for i := range rows {
				rows[i] = catalogRow{ID: uint32(i + 1), Name: "Index fixture title", Modified: 1794614400}
				if i%11 == 0 {
					rows[i].Name = "Fox Library"
				}
			}
			b.ReportAllocs()
			for b.Loop() {
				for start := 0; start < len(rows); start += 64 {
					d.picks(rows[start:min(start+64, len(rows))], nil, 20000)
				}
			}
		})
	}
}
