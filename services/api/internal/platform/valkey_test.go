package platform

import (
	"context"
	"crypto/rand"
	"flag"

	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

var valkeyConfig = flag.String("d1-config", "", "Explicit development YAML for opt-in Valkey checks")

func TestValkeyLiveBoundsTTLAndLease(t *testing.T) {
	if *valkeyConfig == "" {
		t.Skip("requires explicit development YAML")
	}
	cfg, err := LoadConfig(*valkeyConfig)
	if err != nil {
		t.Fatal("development config failed to load")
	}
	client := NewValkey(cfg.Valkey.Cache)
	if client == nil {
		t.Fatal("Valkey not configured")
	}
	defer client.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if client.Ping(ctx).Err() != nil {
		t.Fatal("development Valkey authentication/PING failed")
	}
	kind := "test-" + rand.Text()
	index := client.Key(kind, "index")
	keys := []string{client.Key(kind, "furry"), client.Key(kind, "8.8.8.8"), client.Key(kind, "30.67,104.07")}
	defer client.Del(context.Background(), append(keys, index, keys[0]+":lease")...)
	for _, key := range keys {
		digest := key[strings.LastIndex(key, ":")+1:]
		if len(digest) != 64 || strings.Contains(digest, "furry") || strings.Contains(digest, "8.8.8.8") || strings.Contains(digest, "30.67") {
			t.Fatal("key leaks raw input")
		}
	}
	ValkeyWrite(ctx, client, keys[0], index, []byte(`{"ok":true}`), 10*time.Minute, 2)
	raw, hit, available := ValkeyRead(ctx, client, keys[0])
	if !hit || !available || string(raw) != `{"ok":true}` {
		t.Fatal("real Valkey write/read failed")
	}
	ttl, err := client.PTTL(ctx, keys[0]).Result()
	if err != nil || ttl < 590*time.Second || ttl > 600*time.Second {
		t.Fatal("10 minute Valkey TTL incorrect")
	}
	for _, key := range keys[1:] {
		ValkeyWrite(ctx, client, key, index, []byte(`{}`), 10*time.Minute, 2)
	}
	if count, _ := client.Exists(ctx, keys...).Result(); count != 2 {
		t.Fatal("shared capacity bound failed")
	}
	if count, _ := client.ZCard(ctx, index).Result(); count != 2 {
		t.Fatal("index capacity bound failed")
	}
	// Eviction may remove a value before its index entry. A stale member
	// must not evict a live value at the next capacity check.
	client.Del(ctx, append(keys, index)...)
	for n, key := range keys {
		if err := ValkeyWrite(ctx, client, key, index, []byte("value"), time.Duration(n+1)*time.Minute, 2); err != nil {
			t.Fatal(err)
		}
		if n == 1 {
			if err := client.Del(ctx, key).Err(); err != nil {
				t.Fatal(err)
			}
		}
	}
	if client.Exists(ctx, keys[0], keys[2]).Val() != 2 || client.ZCard(ctx, index).Val() != 2 {
		t.Fatal("evicted member consumed cache capacity")
	}
	release, owned, ready := ValkeyLease(ctx, client, keys[0], time.Second)
	if !owned || !ready {
		t.Fatal("lease failed")
	}
	_, other, ready := ValkeyLease(ctx, client, keys[0], time.Second)
	if other || !ready {
		t.Fatal("duplicate lease owner")
	}
	client.Set(ctx, keys[0]+":lease", "replacement", time.Second)
	release()
	if value, _ := client.Get(ctx, keys[0]+":lease").Result(); value != "replacement" {
		t.Fatal("old owner deleted a replacement lease")
	}
	testMixedLifetimes(t, client, kind)
	t.Log("real Valkey AUTH/PING, GET/SET, 10m TTL, bounded index, ownership-checked lease: passed")
}

func TestValkeyConfigSingleYAML(t *testing.T) {
	// Existing single-source cases cover unknown fields and environment isolation.
	if NewValkey(nil) != nil || NewValkey(&ValkeyConfig{}) != nil {
		t.Fatal("blank Valkey must permit local fallback")
	}
	offline := NewValkey(&ValkeyConfig{Address: "127.0.0.1:1"})
	offline.Close()
	_, hit, available := ValkeyRead(t.Context(), offline, "test")
	if hit || available {
		t.Fatal("Valkey outage reported success")
	}
}

func TestValkeyTransport(t *testing.T) {
	o, err := valkeyOptions(&ValkeyConfig{Address: "librecosta-valkey:6379", Username: "gofurry", Password: "synthetic"})
	if err != nil || o.InitAddress[0] != "librecosta-valkey:6379" || o.Username != "gofurry" || o.Password != "synthetic" || o.TLSConfig != nil {
		t.Fatal("invalid options")
	}
	for _, mode := range []string{"valkey", "valkeys"} {
		t.Run(mode, func(t *testing.T) {
			yaml := validYAML +
				"valkey:\n  state:\n    url: " + mode + "://gofurry_cn:synthetic@librecosta-valkey:6379/0\n"
			file := filepath.Join(t.TempDir(), "config.yaml")
			if err := os.WriteFile(file, []byte(yaml), 0600); err != nil {
				t.Fatal(err)
			}
			cfg, err := LoadConfig(file)
			if err != nil {
				t.Fatal("production Valkey URL rejected", err)
			}
			o, err := valkeyOptions(cfg.Valkey.State)
			if err != nil {
				t.Fatal(err)
			}
			if o.InitAddress[0] != "librecosta-valkey:6379" || o.Username != "gofurry_cn" || o.Password != "synthetic" ||
				(o.TLSConfig != nil) != (mode == "valkeys") {
				t.Fatal("configured Valkey connection or pool options changed")
			}
			if o.TLSConfig != nil && (o.TLSConfig.InsecureSkipVerify || o.TLSConfig.ServerName != "librecosta-valkey") {
				t.Fatal("Valkey TLS identity verification changed")
			}
		})
	}
}

func TestValkeyRejectsInvalidURLs(t *testing.T) {
	for _, cfg := range []ValkeyConfig{
		{URL: "valkey://gofurry_cn@librecosta-valkey:6379/0"},
		{URL: "valkey://gofurry_cn:synthetic@librecosta-valkey:65536/0"},
		{URL: "valkeys://gofurry_cn:synthetic@librecosta-valkey:6379/0?skip_verify=true"},
		{URL: "unix:///path/valkey.sock"},
		{URL: "valkey://gofurry_cn:synthetic@librecosta-valkey:6379/0", Address: "other:6379"},
	} {
		if _, err := valkeyOptions(&cfg); err == nil || strings.Contains(err.Error(), "synthetic") {
			t.Fatal("accepted an invalid Valkey connection or disclosed its password")
		}
	}
}

// Run against the real Cache service in the existing live Valkey CI job.
func testMixedLifetimes(t *testing.T, client *Valkey, kind string) {
	ctx := t.Context()
	const capacity = 128
	index := client.Key(kind, "mixed")
	var keys []string
	for i := range 2*capacity + 1 {
		keys = append(keys, client.Key(kind, strconv.Itoa(i)))
	}
	defer client.Del(context.Background(), append(keys, index)...)
	write := func(i int, ttl time.Duration) {
		if err := ValkeyWrite(ctx, client, keys[i], index, []byte("value"), ttl, capacity); err != nil {
			t.Error(err)
		}
	}
	for i := range capacity {
		write(i, 2*time.Hour)
	}
	write(capacity, 15*time.Minute)
	for range 20 {
		if _, hit, _ := ValkeyRead(ctx, client, keys[capacity]); !hit {
			t.Fatal("short entry evicted on admission")
		}
	}
	if client.Exists(ctx, keys[:capacity]...).Val() != capacity-1 {
		t.Fatal("lost live entries")
	}
	var wg sync.WaitGroup
	for w := range 8 {
		wg.Go(func() {
			for i := range capacity / 8 {
				write(capacity+w+i*8, time.Duration(1+w%2*119)*time.Minute)
			}
		})
	}
	wg.Wait()
	live, err := client.ZRange(ctx, index, 0, -1).Result()
	if err != nil || len(live) != capacity || client.Exists(ctx, live...).Val() != capacity || client.Exists(ctx, keys...).Val() != capacity {
		t.Fatal("mixed cache diverged", err)
	}
	write(2*capacity, 50*time.Millisecond)
	deadline := time.Now().Add(2 * time.Second)
	for client.Exists(ctx, keys[2*capacity]).Val() != 0 && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	if _, hit, _ := ValkeyRead(ctx, client, keys[2*capacity]); hit {
		t.Fatal("expired entry survived")
	}
	write(0, time.Hour)
	if client.ZCard(ctx, index).Val() != client.Exists(ctx, keys...).Val() {
		t.Fatal("stale index member")
	}
}
