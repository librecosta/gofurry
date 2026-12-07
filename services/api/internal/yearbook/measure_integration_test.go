//go:build integration

package yearbook

import (
	"runtime"
	"runtime/metrics"
	"testing"
	"time"
)

func measurePreviewCPU(t *testing.T, svc *Service, id string, year int32) {
	t.Helper()
	const n = 100
	sample := []metrics.Sample{{Name: "/cpu/classes/user:cpu-seconds"}}
	runtime.GC()
	metrics.Read(sample)
	before := sample[0].Value.Float64()
	start := time.Now()
	for range n {
		_, err := svc.Preview(t.Context(), id, year)
		checked(t, err)
	}
	wall := time.Since(start) / n
	runtime.GC()
	metrics.Read(sample)
	t.Logf("generation preview: mean wall=%s, approximate Go user CPU=%s (%d iterations, excludes PostgreSQL CPU)",
		wall, time.Duration((sample[0].Value.Float64()-before)*float64(time.Second)/n), n)
}
