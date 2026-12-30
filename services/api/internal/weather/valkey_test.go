package weather

import (
	"context"
	"crypto/rand"
	"flag"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var developmentValkey = flag.String("d1-config", "", "Explicit development YAML for opt-in Valkey weather checks")

func TestWeatherValkeyLive(t *testing.T) {
	if *developmentValkey == "" {
		t.Skip("requires explicit development Valkey YAML")
	}
	cfg, err := platform.LoadConfig(*developmentValkey)
	if err != nil {
		t.Fatal("development YAML could not load")
	}
	if cfg.Valkey == nil {
		t.Fatal("Valkey missing")
	}
	isolated := *cfg.Valkey.Cache
	if isolated.KeyPrefix == "" {
		isolated.KeyPrefix = "gofurry:v1:{gofurry}:"
	}
	isolated.KeyPrefix += "test-" + strings.ToLower(rand.Text()) + ":"
	client := platform.NewValkey(&isolated)
	if client == nil {
		t.Fatal("Valkey missing")
	}
	defer client.Close()
	isolatedState := *cfg.Valkey.State
	isolatedState.KeyPrefix = isolated.KeyPrefix
	state := platform.NewValkey(&isolatedState)
	defer state.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if client.Ping(ctx).Err() != nil {
		t.Fatal("Valkey unavailable")
	}
	_, _, normalizedKey, _ := normalized(30.67, 104.07, "zh")
	key := client.Key("weather", normalizedKey)
	index, cooling := client.Key("weather", "index"), state.Key("weather-cooldown", "cooldown")
	defer client.Del(context.Background(), key, index)
	defer state.Del(context.Background(), cooling)
	now := time.Now()
	initial := now
	var calls atomic.Int32
	provider := &fakeFetcher{fetch: func(context.Context, float64, float64, string) (*observation, error) {
		calls.Add(1)
		return sample(now), nil
	}}
	a, b := NewService(nil, client, state), NewService(nil, client, state)
	defer a.Close()
	defer b.Close()
	a.provider = provider
	b.provider = provider
	a.now = func() time.Time { return now }
	b.now = a.now
	if a.Get(ctx, 30.67, 104.07, "zh").State != "ready" || b.Get(ctx, 30.67, 104.07, "zh").State != "ready" || calls.Load() != 1 {
		t.Fatal("weather shared Fresh hit failed")
	}
	ttl, err := client.PTTL(ctx, key).Result()
	if err != nil || ttl < 3590*time.Second || ttl > 3600*time.Second {
		t.Fatal("weather 60 minute storage TTL failed")
	}
	now = initial.Add(20 * time.Minute)
	provider.fetch = func(context.Context, float64, float64, string) (*observation, error) {
		calls.Add(1)
		return nil, &upstreamError{status: 429, cooldown: time.Minute}
	}
	if got := a.Get(ctx, 30.67, 104.07, "zh"); got.State != "stale" || got.Weather == nil || !got.Weather.FetchedAt.Equal(initial) {
		t.Fatal("Valkey Stale/fetched_at contract failed")
	}
	c := NewService(nil, client, state)
	defer c.Close()
	c.provider = provider
	c.now = a.now
	if c.Get(ctx, 30.67, 104.07, "zh").State != "stale" || calls.Load() != 2 {
		t.Fatal("shared 429 cooling failed")
	}
	now = initial.Add(60 * time.Minute)
	if got := c.Get(ctx, 30.67, 104.07, "zh"); got.State != "unavailable" || got.Weather != nil {
		t.Fatal("expired weather served past 60 minutes")
	}
	t.Logf("real Valkey: Fresh <20m, Stale <60m, expiry at 60m, shared 429 cooldown, TTL %.0fs: passed", ttl.Seconds())
	// Two empty local caches share a bounded lease, not a second paid fetch.
	client.Del(ctx, key, key+":lease", index)
	state.Del(ctx, cooling)
	var merged atomic.Int32
	provider = &fakeFetcher{fetch: func(context.Context, float64, float64, string) (*observation, error) {
		merged.Add(1)

		return sample(time.Now()), nil
	}}
	a, b = NewService(nil, client, state), NewService(nil, client, state)
	defer a.Close()
	defer b.Close()
	a.provider = provider
	b.provider = provider
	var wg sync.WaitGroup
	for _, s := range []*Service{a, b} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if s.Get(ctx, 30.67, 104.07, "zh").State != "ready" {
				t.Error("shared weather merge failed")
			}
		}()
	}
	wg.Wait()
	if merged.Load() != 1 {
		t.Fatal("cross-process weather miss was not merged")
	}
	offline := platform.NewValkey(cfg.Valkey.Cache)
	offline.Close()
	fallback := NewService(nil, offline, state)
	defer fallback.Close()
	fallback.provider = provider
	blocked := NewService(nil, offline, offline)
	defer blocked.Close()
	blocked.provider = provider
	before := merged.Load()
	if blocked.Get(ctx, 31, 105, "en").State != "unavailable" || merged.Load() != before {
		t.Fatal("State outage bypassed provider protection")
	}
	if fallback.Get(ctx, 31, 105, "en").State != "ready" {
		t.Fatal("Valkey failure disabled weather fallback")
	}
}
