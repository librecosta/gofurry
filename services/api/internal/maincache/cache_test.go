package maincache

import (
	"context"
	"errors"
	"flag"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/rs/zerolog"
)

func TestContentBoundaries(t *testing.T) {
	for _, invalid := range []string{"", "user", "all:*", "games/1"} {
		if ValidScope(invalid) {
			t.Fatal(invalid)
		}
	}
	header := make([]byte, 20)
	body := []byte("content")
	sum := checksum("sfw", header, body)
	if sum == checksum("nsfw", header, body) || sum == checksum("sfw", header, body[1:]) {
		t.Fatal("key or body not protected")
	}
	header[0]++
	if sum == checksum("sfw", header, body) {
		t.Fatal("expiry not protected")
	}
	var expiry time.Time
	ctx := context.WithValue(t.Context(), expiryKey{}, &expiry)
	for _, n := range []int64{24, 1, 8} {
		LimitExpiry(ctx, time.Unix(n, 0))
	}
	if !expiry.Equal(time.Unix(1, 0)) {
		t.Fatal("missed early transition")
	}
}

var fixture = flag.String("main-cache-config", "", "isolated migrated PostgreSQL and Valkey YAML")

func TestNativeMainCache(t *testing.T) {
	if *fixture == "" {
		t.Skip("requires isolated PostgreSQL and Valkey")
	}
	cfg, err := platform.LoadConfig(*fixture)
	if err != nil {
		t.Fatal(err)
	}
	if !filepath.IsAbs(*fixture) || cfg.Database == nil || cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_native_test") || cfg.Valkey == nil || cfg.Valkey.Cache.URL != "" || !strings.HasPrefix(cfg.Valkey.Cache.Address, "127.0.0.1:") {
		t.Fatal("expected an isolated loopback fixture")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	pool, err := database.Open(ctx, *cfg.Database)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	cfg.Valkey.Cache.KeyPrefix = "gofurry:v1:{test-" + uuid.NewV7().String() + "}:"
	client := platform.NewValkey(cfg.Valkey.Cache)
	if client == nil || client.Ping(ctx).Err() != nil {
		t.Fatal("Valkey fixture missing")
	}
	defer client.Close()
	s := New(pool, client, zerolog.Nop())
	defer s.Close()
	var clock atomic.Int64
	clock.Store(time.Now().UnixNano())
	s.now = func() time.Time { return time.Unix(0, clock.Load()) }
	var count atomic.Int32
	var fail atomic.Bool
	policy := Policy{Scope: Games, Name: "directory", TTL: time.Minute}
	load := func(ctx context.Context) (int32, error) {
		n := count.Add(1)
		if fail.Load() {
			return 0, errors.New("temporary failure")
		}
		return n, nil
	}
	read := func(params string, want int32) {
		t.Helper()
		value, err := Read(WithStore(ctx, s), policy, params, load)
		if err != nil || value != want {
			t.Errorf("%s: %v %v, want %d", params, value, err, want)
		}
	}
	const key = "en/us/USD"
	var group sync.WaitGroup
	for range 24 {
		group.Go(func() { read(key, 1) })
	}
	group.Wait()
	if count.Load() != 1 {
		t.Fatal("unmerged misses", count.Load())
	}
	read(key, 1)
	read("zh/us/USD", 2)
	read("zh/cn/CNY", 3)
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	nsfw, err := database.WithNSFWVisibility(WithStore(ctx, s), tx)
	if err != nil {
		t.Fatal(err)
	}
	if v, err := Read(nsfw, policy, key, load); err != nil || v != 4 {
		t.Fatal("mode isolation", v, err)
	}
	if err := tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	read(key, 1)
	wait := func(t *testing.T) {
		t.Helper()
		for len(s.background) > 0 {
			select {
			case <-ctx.Done():
				t.Fatal("background refresh hung")
			case <-time.After(time.Millisecond):
			}
		}
	}
	clock.Add(int64(time.Minute))
	fail.Store(true)
	read(key, 1)
	wait(t)
	if s.Stats().Failures != 1 {
		t.Fatal("stale error not recorded")
	}
	fail.Store(false)
	read(key, 1)
	wait(t)
	read(key, 6)
	clock.Add(int64(2 * time.Minute))
	read(key, 7)
	q := dbgen.New(pool)
	gen, err := q.MainContentGeneration(ctx, Games)
	if err != nil {
		t.Fatal(err)
	}
	rawKey := client.Key(prefix+Games, policy.Name+"/"+gen.String()+"/SFW/\""+key+"\"")
	if err := client.Set(ctx, rawKey, "broken", time.Minute).Err(); err != nil {
		t.Fatal(err)
	}
	read(key, 8)
	// Pause a rebuild across an editorial commit. A late result may only
	// populate the old generation and the original response must be rejected.
	old := WithStore(ctx, s)
	entered, release, finished := make(chan struct{}), make(chan struct{}), make(chan struct{})
	go func() {
		defer close(finished)
		_, e := Read(old, policy, "race", func(context.Context) (int32, error) { close(entered); <-release; return 100, nil })
		if e != nil {
			t.Error(e)
		}
	}()
	select {
	case <-entered:
	case <-ctx.Done():
		t.Fatal("missing build")
	}
	if err := q.InvalidateMainContent(ctx, Games); err != nil {
		close(release)
		t.Fatal(err)
	}
	read("race", 9)
	close(release)
	<-finished
	if v, err := Read(old, policy, "localized", func(context.Context) (int, error) { return 1, nil }); err != nil || v != 1 {
		t.Fatal("failed to read a dependent projection", err)
	}
	if v, err := Read(WithStore(ctx, s), policy, "localized", func(context.Context) (int, error) { return 2, nil }); err != nil || v != 2 {
		t.Fatal("dependent page leaked into a newer generation", err)
	}
	if Current(old) {
		t.Fatal("accepted obsolete result")
	}
	read("race", 9)
	// A delayed stale refresh must neither join a newer heat generation's
	// flight nor overwrite its first page. Use the cache clock, not sleeps.
	t.Run("heat rollover during stale refresh", func(t *testing.T) {
		p := Policy{Scope: Sites, Name: "directory", TTL: 15 * time.Minute}
		started, release := make(chan struct{}), make(chan struct{})
		var loads atomic.Int32
		page := func(version int) {
			t.Helper()
			value, err := Read(WithStore(ctx, s), p, []any{"heat_7d", "ready", version}, func(ctx context.Context) (int, error) {
				if loads.Add(1) == 2 {
					close(started)
					select {
					case <-release:
					case <-ctx.Done():
						return 0, ctx.Err()
					}
				}
				return version, nil
			})
			if err != nil || value != version {
				t.Errorf("generation %d, got %d, %v", version, value, err)
			}
		}
		page(1)
		clock.Add(int64(p.TTL))
		page(1)
		select {
		case <-started:
		case <-ctx.Done():
			t.Fatal("no stale refresh")
		}
		page(2)
		close(release)
		wait(t)
		page(2)
		if loads.Load() != 3 {
			t.Fatal("lost the current generation's cache hit")
		}
	})
	fail.Store(true)
	if _, err := Read(WithStore(ctx, s), policy, "error", load); err == nil {
		t.Fatal("miss suppressed error")
	}
	fail.Store(false)
	read("error", 11)
	for i := range 67 {
		s.save(ctx, Policy{Scope: Home, TTL: time.Minute}, client.Key(prefix+Home, string(rune('A'+i))), []byte("1"), time.Time{})
	}
	if size, err := client.ZCard(ctx, client.Namespace(prefix+Home)+"index").Result(); err != nil || size != 64 {
		t.Fatal("unbounded index", size, err)
	}
	// Disconnect between the miss and save. The caller still gets the result.
	value, err := Read(WithStore(ctx, s), policy, "failed-write", func(ctx context.Context) (int32, error) {
		client.Close()
		return load(ctx)
	})
	if err != nil || value != 12 || s.Stats().ValkeyErrors == 0 {
		t.Fatal("failed cache save affected the result", value, err)
	}
	clock.Add(int64(3 * time.Second))
	read("offline", 13)
	read("offline", 14)
	if s.Stats().ValkeyErrors != 2 {
		t.Fatal("missing Valkey failure")
	}
}
