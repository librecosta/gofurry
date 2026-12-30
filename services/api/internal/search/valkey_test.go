package search

import (
	"context"
	"crypto/rand"
	"flag"
	"net/http"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var developmentConfig = flag.String("d1-config", "", "Explicit development YAML for opt-in Valkey checks")

func TestSuggestionsValkeyLive(t *testing.T) {
	if *developmentConfig == "" {
		t.Skip("requires explicit development YAML")
	}
	cfg, err := platform.LoadConfig(*developmentConfig)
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
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if client.Ping(ctx).Err() != nil {
		t.Fatal("Valkey unavailable")
	}
	var calls atomic.Int32
	var cleanup []string
	defer func() { client.Del(context.Background(), cleanup...) }()
	{
		cleanup = append(cleanup, client.Key("suggestions", "index"))
		newService := func() *Service {
			s := New(cfg.SearchSuggestions, client)

			s.client.Transport = roundTrip(func(r *http.Request) (*http.Response, error) {
				calls.Add(1)
				return reply(200, `[{"phrase":"fixture"}]`), nil
			})
			t.Cleanup(s.Close)
			return s
		}
		s := newService()
		for _, query := range []string{"furry", "兽人", "GoFurry"} {
			before := calls.Load()
			phrases, err := s.Suggestions(ctx, query)
			if err != nil {
				kind, status := Diagnostic(err)
				t.Fatalf("real %s failed: %s/%d", query, kind, status)
			}
			if len(phrases) == 0 {
				t.Fatalf("real %s returned no suggestions", query)
			}
			key := client.Key("suggestions", strings.ToLower(query))
			cleanup = append(cleanup, key, key+":lease")
			ttl, err := client.PTTL(ctx, key).Result()
			if err != nil || ttl < 590*time.Second || ttl > 600*time.Second {
				t.Fatal("real suggestion Valkey TTL missing")
			}
			// A different service has no local cache and must reuse Valkey.
			second, err := newService().Suggestions(ctx, query)
			if err != nil || !reflect.DeepEqual(phrases, second) || calls.Load() != before+1 {
				t.Fatal("shared hit repeated the upstream request")
			}
			t.Logf("%s: %d fixture suggestions, Valkey TTL %.0fs, second service hit (no new upstream)", query, len(phrases), ttl.Seconds())
		}
	}
	// A cold key requested by two processes is coalesced through the real lease.
	key := client.Key("suggestions", "merge")
	cleanup = append(cleanup, key, key+":lease", client.Key("suggestions", "index"))
	var merged atomic.Int32
	s1, s2 := New(nil, client), New(nil, client)
	defer s1.Close()
	defer s2.Close()
	transport := roundTrip(func(*http.Request) (*http.Response, error) {
		merged.Add(1)

		return reply(200, `[{"phrase":"merge result"}]`), nil
	})
	s1.client.Transport = transport
	s2.client.Transport = transport
	var wg sync.WaitGroup
	for _, s := range []*Service{s1, s2} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			got, err := s.Suggestions(ctx, "merge")
			if err != nil || len(got) != 1 {
				t.Error("shared merge failed")
			}
		}()
	}
	wg.Wait()
	if merged.Load() != 1 {
		t.Fatal("cross-process miss called upstream twice")
	}
	offline := platform.NewValkey(cfg.Valkey.Cache)
	offline.Close()
	fallback := New(nil, offline)
	defer fallback.Close()
	fallback.client.Transport = roundTrip(func(*http.Request) (*http.Response, error) { return reply(200, `[{"phrase":"local fallback"}]`), nil })
	if got, err := fallback.Suggestions(ctx, "fallback"); err != nil || len(got) != 1 {
		t.Fatal("Valkey outage broke local suggestions")
	}
}

func TestSuggestionsDirectLiveDiagnostic(t *testing.T) {
	if *developmentConfig == "" {
		t.Skip("explicit opt-in network check")
	}
	s := New(nil, nil)
	defer s.Close()
	phrases, err := s.Suggestions(context.Background(), "furry")
	if err != nil {
		kind, status := Diagnostic(err)
		t.Logf("direct DuckDuckGo: %s, upstream_status=%d (explicit YAML proxy is tested separately)", kind, status)
	} else {
		t.Logf("direct DuckDuckGo: %d actual suggestions", len(phrases))
	}
}
