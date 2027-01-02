// Package maincache stores public business values only. Authentication,
// advertising, random selection and interaction writes stay outside the cache.
package maincache

import (
	"context"
	"encoding/binary"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"hash/crc32"
	"math/rand/v2"
	"strings"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/rs/zerolog"
	"golang.org/x/sync/singleflight"
)

const (
	Home          = "home"
	Sites         = "sites"
	Games         = "games"
	SitesYearbook = "sites-yearbook"
	GamesYearbook = "games-yearbook"
	Regular       = 5 * time.Second
	Annual        = 10 * time.Second
	Prices        = 15 * time.Minute
	MaxValue      = 256 << 10
	prefix        = "main:v1:"
)

func ValidScope(scope string) bool {
	switch scope {
	case Home, Sites, Games, SitesYearbook, GamesYearbook, "all":
		return true
	}
	return false
}

type Store struct {
	pool               *pgxpool.Pool
	valkey             *platform.Valkey
	log                zerolog.Logger
	group              singleflight.Group
	builds, background chan struct{}
	now                func() time.Time
	root               context.Context
	cancel             context.CancelFunc

	hits, misses, stale              atomic.Uint64
	buildsDone, failures             atomic.Uint64
	valkeyErrors, rejected, degraded atomic.Uint64
	timeouts                         atomic.Uint64
	buildMS                          atomic.Int64
	offlineUntil                     atomic.Int64
}

func New(pool *pgxpool.Pool, client *platform.Valkey, logger zerolog.Logger) *Store {
	ctx, cancel := context.WithCancel(context.Background())
	return &Store{pool: pool, valkey: client, log: logger, now: time.Now, root: ctx, cancel: cancel,
		builds: make(chan struct{}, 4), background: make(chan struct{}, 1)}
}
func (s *Store) Enabled() bool { return s.valkey != nil && s.pool != nil }
func (s *Store) Close()        { s.cancel() }

type Stats struct {
	Timeouts     uint64 `json:"timeouts"`
	Degraded     uint64 `json:"degraded"`
	Hits         uint64 `json:"hits"`
	Misses       uint64 `json:"misses"`
	Stale        uint64 `json:"stale"`
	Rebuilds     uint64 `json:"rebuilds"`
	Failures     uint64 `json:"failures"`
	ValkeyErrors uint64 `json:"redis_errors"`
	Skipped      uint64 `json:"skipped"`
	RebuildMS    int64  `json:"rebuild_ms"`
	Active       int    `json:"active"`
	PoolUsed     int32  `json:"pool_used"`
	PoolMax      int32  `json:"pool_max"`
	PoolWaitMS   int64  `json:"pool_wait_ms"`
}

func (s *Store) Stats() Stats {
	p := s.pool.Stat()
	return Stats{Timeouts: s.timeouts.Load(), Degraded: s.degraded.Load(), Hits: s.hits.Load(), Misses: s.misses.Load(), Stale: s.stale.Load(), Rebuilds: s.buildsDone.Load(),
		Failures: s.failures.Load(), ValkeyErrors: s.valkeyErrors.Load(), Skipped: s.rejected.Load(), RebuildMS: s.buildMS.Load(),
		Active: len(s.builds), PoolUsed: p.AcquiredConns(), PoolMax: p.MaxConns(), PoolWaitMS: p.EmptyAcquireWaitTime().Milliseconds()}
}

type requestKey struct{}
type request struct {
	store             *Store
	scope, generation string
}

// LimitExpiry bounds the hard lifetime, including stale reuse, by the next
// known business transition (for example a scheduled event or price expiry).
type expiryKey struct{}

func LimitExpiry(ctx context.Context, at time.Time) {
	if limit, ok := ctx.Value(expiryKey{}).(*time.Time); ok && (limit.IsZero() || at.Before(*limit)) {
		*limit = at
	}
}

func Degraded(ctx context.Context) {
	if r, ok := ctx.Value(requestKey{}).(*request); ok {
		r.store.degraded.Add(1)
	}
}

func Enabled(ctx context.Context) bool {
	_, ok := ctx.Value(requestKey{}).(*request)
	return ok
}

func WithStore(ctx context.Context, s *Store) context.Context {
	if s == nil || !s.Enabled() {
		return ctx
	}
	return context.WithValue(ctx, requestKey{}, &request{store: s})
}

// Check after releasing the visibility transaction. This fresh primary read
// also fences an in-flight build that crossed an editorial commit.
func Current(ctx context.Context) bool {
	r, _ := ctx.Value(requestKey{}).(*request)
	if r == nil || r.generation == "" {
		return true
	}
	v, err := dbgen.New(r.store.pool).MainContentGeneration(ctx, r.scope)
	return err == nil && v.String() == r.generation
}

type Policy struct {
	Scope, Name string
	TTL         time.Duration
}

func (p Policy) budget() time.Duration {
	if strings.HasSuffix(p.Scope, "-yearbook") {
		return Annual
	}
	return Regular
}

func (s *Store) failedValkey() {
	s.valkeyErrors.Add(1)
	s.offlineUntil.Store(s.now().Add(2 * time.Second).UnixNano())
}

// Bind the payload and both deadlines to this exact scope, generation and mode.
func checksum(key string, header, data []byte) uint32 {
	sum := crc32.ChecksumIEEE([]byte(key))
	sum = crc32.Update(sum, crc32.IEEETable, header[:16])
	return crc32.Update(sum, crc32.IEEETable, data)
}

func (s *Store) lookup(ctx context.Context, key string) ([]byte, bool) {
	now := s.now()
	if now.UnixNano() < s.offlineUntil.Load() {
		return nil, false
	}
	read, cancel := context.WithTimeout(ctx, 70*time.Millisecond)
	defer cancel()
	buf, hit, ok := platform.ValkeyRead(read, s.valkey, key)
	if !ok && ctx.Err() == nil {
		s.failedValkey()
	}
	if !hit || len(buf) < 21 || len(buf) > MaxValue+20 || binary.BigEndian.Uint32(buf[16:]) != checksum(key, buf, buf[20:]) || !jsontext.Value(buf[20:]).IsValid() {
		return nil, false
	}
	fresh, hard := int64(binary.BigEndian.Uint64(buf)), int64(binary.BigEndian.Uint64(buf[8:]))
	if fresh > hard || now.UnixNano() >= hard {
		return nil, false
	}
	return buf[20:], now.UnixNano() >= fresh
}

func (s *Store) save(ctx context.Context, p Policy, key string, data []byte, limit time.Time) {
	now := s.now()
	if len(data) > MaxValue || now.UnixNano() < s.offlineUntil.Load() {
		s.rejected.Add(1)
		return
	}
	ttl := p.TTL - time.Duration(rand.Float64()*0.08*float64(p.TTL))
	hard := ttl + min(p.TTL/5, 10*time.Minute)
	if !limit.IsZero() {
		hard = min(hard, limit.Sub(now))
		if hard < time.Millisecond {
			return
		}
		ttl = min(ttl, hard)
	}
	buf := make([]byte, 20, len(data)+20)
	binary.BigEndian.PutUint64(buf, uint64(now.Add(ttl).UnixNano()))
	binary.BigEndian.PutUint64(buf[8:], uint64(now.Add(hard).UnixNano()))
	binary.BigEndian.PutUint32(buf[16:], checksum(key, buf, data))
	write, cancel := context.WithTimeout(ctx, 90*time.Millisecond)
	defer cancel()
	capacity := 64
	if p.Scope == Games {
		capacity = 192
	} else if p.Scope == Sites {
		capacity = 128
	}
	if err := platform.ValkeyWrite(write, s.valkey, key, s.valkey.Namespace(prefix+p.Scope)+"index", append(buf, data...), hard, capacity); err != nil && ctx.Err() == nil {
		s.failedValkey()
	}
}

func (s *Store) build(ctx context.Context, p Policy, key string, read func(context.Context) ([]byte, error)) ([]byte, error) {
	start := time.Now()
	select {
	case s.builds <- struct{}{}:
	case <-ctx.Done():
		s.rejected.Add(1)
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			s.timeouts.Add(1)
		}
		return nil, ctx.Err()
	}
	defer func() { <-s.builds }()
	// A previous flight may have populated Valkey between the miss and admission.
	if data, stale := s.lookup(ctx, key); data != nil && !stale {
		return data, nil
	}
	var limit time.Time
	data, err := read(context.WithValue(ctx, expiryKey{}, &limit))
	elapsed := time.Since(start)
	s.buildsDone.Add(1)
	s.buildMS.Add(elapsed.Milliseconds())
	if err != nil {
		s.failures.Add(1)
	}
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		s.timeouts.Add(1)
	}
	if elapsed >= time.Second || ctx.Err() != nil {
		s.log.Warn().Str("scope", p.Scope).Str("read", p.Name).
			Dur("elapsed_ms", elapsed).Bool("timeout", errors.Is(ctx.Err(), context.DeadlineExceeded)).
			Int32("pool_used", s.pool.Stat().AcquiredConns()).Msg("slow public content read")
	}
	if err == nil && ctx.Err() == nil {
		s.save(ctx, p, key, data, limit)
	}
	return data, err
}

func (s *Store) refresh(p Policy, key, mode string, read func(context.Context) ([]byte, error)) {
	select {
	case s.background <- struct{}{}:
	default:
		s.rejected.Add(1)
		return
	}
	go func() {
		defer func() { <-s.background }()
		_, _, _ = s.group.Do(key, func() (any, error) {
			ctx, cancel := context.WithTimeout(s.root, p.budget())
			defer cancel()
			if mode == "NSFW" {
				tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
				if err != nil {
					s.failures.Add(1)
					return nil, err
				}
				defer tx.Rollback(context.Background())
				ctx, err = database.WithNSFWVisibility(ctx, tx)
				if err != nil {
					s.failures.Add(1)
					return nil, err
				}
			}
			return s.build(ctx, p, key, read)
		})
	}()
}

// Read accepts parsed, bounded parameters. A zero TTL bypasses storage for
// free text and uncommon deep cursors. Never capture a Fiber context in load.
func Read[T any](ctx context.Context, p Policy, params any, load func(context.Context) (T, error)) (T, error) {
	r, _ := ctx.Value(requestKey{}).(*request)
	if r == nil || p.TTL <= 0 {
		return load(ctx)
	}
	encoded, err := json.Marshal(params, json.Deterministic(true))
	if err != nil || len(encoded) > 1024 {
		return load(ctx)
	}
	s := r.store
	// A projection and its localized page must use the same publication
	// fence. Current checks this generation again before sending the response.
	if r.scope != p.Scope || r.generation == "" {
		generation, err := database.PublicQueries(ctx, s.pool).MainContentGeneration(ctx, p.Scope)
		if err != nil {
			var zero T
			return zero, err
		}
		r.scope, r.generation = p.Scope, generation.String()
	}
	mode := database.PublicMode(ctx)
	key := s.valkey.Key(prefix+p.Scope, strings.Join([]string{p.Name, r.generation, mode, string(encoded)}, "/"))
	read := func(ctx context.Context) ([]byte, error) {
		value, err := load(ctx)
		if err != nil {
			return nil, err
		}
		if raw, ok := any(value).(jsontext.Value); ok {
			return raw, nil
		}
		return platform.MarshalJSON(value)
	}
	decode := func(data []byte) (out T, err error) {
		if _, ok := any(out).(jsontext.Value); ok {
			return any(jsontext.Value(data)).(T), nil
		}
		err = json.Unmarshal(data, &out)
		return
	}
	if data, stale := s.lookup(ctx, key); data != nil {
		if out, err := decode(data); err == nil {
			if stale {
				s.stale.Add(1)
				s.refresh(p, key, mode, read)
			} else {
				s.hits.Add(1)
			}
			return out, nil
		}
	}
	s.misses.Add(1)
	// Synchronous misses reuse the authorized transaction. Only immutable
	// bytes cross requests, so callers can safely enrich returned cards.
	value, err, _ := s.group.Do(key, func() (any, error) { return s.build(ctx, p, key, read) })
	if err != nil {
		var zero T
		return zero, err
	}
	return decode(value.([]byte))
}
