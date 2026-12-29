package server

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestReadinessCoalescesAndStops(t *testing.T) {
	var listening atomic.Bool
	var count atomic.Int32
	started, release := make(chan struct{}), make(chan struct{})
	ready := cachedReadiness(listening.Load, func(ctx context.Context) bool {
		count.Add(1)
		close(started)
		select {
		case <-ctx.Done():
			return false
		case <-release:
			return true
		}
	})
	if ready() || count.Load() != 0 {
		t.Fatal("probe before listen")
	}
	listening.Store(true)
	var wg sync.WaitGroup
	wg.Go(func() {
		if !ready() {
			t.Error("first probe")
		}
	})
	<-started
	for range 1000 {
		if ready() {
			t.Fatal("no positive result yet")
		}
	}
	close(release)
	wg.Wait()
	for range 1000 {
		if !ready() {
			t.Fatal("lost cached result")
		}
	}
	listening.Store(false)
	if ready() || count.Load() != 1 {
		t.Fatal("cache bypassed drain or coalescing")
	}
}

func TestReadinessTimeout(t *testing.T) {
	ready := cachedReadiness(func() bool { return true }, func(ctx context.Context) bool {
		deadline, ok := ctx.Deadline()
		if !ok || time.Until(deadline) > time.Second {
			t.Fatal("probe is unbounded")
		}
		<-ctx.Done()
		return true
	})
	if ready() {
		t.Fatal("timed-out check accepted")
	}
}
