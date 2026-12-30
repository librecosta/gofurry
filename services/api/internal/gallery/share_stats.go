package gallery

import (
	"context"
	"sync/atomic"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/rs/zerolog"
	valkey "github.com/valkey-io/valkey-go/valkeycompat"
)

// Pure display counters. Never consult these keys for authorization or limits.
// The queue is ordered by first activity, so a hot link can't starve others.
var countShare = valkey.NewScript(`
local t = redis.call('TIME')
local now = t[1]*1000 + math.floor(t[2]/1000)
local row = redis.call('GET', KEYS[2])
local existing = row
if row then
  row = cjson.decode(row)
else
  if redis.call('ZCARD', KEYS[1]) >= 65536 then return 0 end
  redis.call('ZADD', KEYS[1], now, ARGV[1])
  row = {link=ARGV[1],visits=0,downloads=0,last_ms=0}
end
if ARGV[2]=='visit' then
  row.visits = row.visits+1
  row.last_ms = math.max(now,row.last_ms)
else
  row.downloads = row.downloads+1
end
if existing then
  redis.call('SET', KEYS[2], cjson.encode(row), 'KEEPTTL')
else
  redis.call('SET', KEYS[2], cjson.encode(row), 'EX', 3600)
end
redis.call('EXPIRE', KEYS[1], 3600)
return 1
`)

// A single immutable in-flight batch per deployment. New visits always go to
// fresh counters. Another instance may safely resume at any point, including
// after PostgreSQL committed but the acknowledgement was lost.
var claimShares = valkey.NewScript(`
local pending = redis.call('GET', KEYS[2])
if pending then return pending end
local ids = redis.call('ZRANGE', KEYS[1], 0, 199)
local rows = {}
for _,id in ipairs(ids) do
  local data = redis.call('GET', ARGV[1]..id)
  if data then rows[#rows+1] = cjson.decode(data) end
end
if #rows > 0 then
  pending = cjson.encode({id=ARGV[2],at=tonumber(redis.call('TIME')[1]),rows=rows})
  redis.call('SET', KEYS[2], pending, 'EX', 3600)
end
for _,id in ipairs(ids) do
  redis.call('DEL', ARGV[1]..id)
  redis.call('ZREM', KEYS[1], id)
end
if not pending and #ids > 0 then return 'expired' end
return pending or ''
`)

var ackShares = valkey.NewScript(`
if redis.call('GET',KEYS[1]) == ARGV[1] then return redis.call('DEL',KEYS[1]) end
return 0
`)

type shareStats struct {
	cache     *platform.Valkey
	prefix    string
	log       zerolog.Logger
	warnAfter atomic.Int64
}

func (u *Uploader) TrackShares(cache *platform.Valkey, log zerolog.Logger) {
	if cache != nil {
		u.stats = &shareStats{cache: cache, prefix: cache.Namespace("share-stats"), log: log}
	}
}

func (s *shareStats) record(ctx context.Context, id uuid.UUID, op string) {
	if s == nil {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, 150*time.Millisecond)
	defer cancel()
	key := id.String()
	n, err := countShare.Run(ctx, s.cache, []string{s.prefix + "active", s.prefix + key}, key, op).Int()
	if err != nil || n != 1 {
		now, prev := time.Now().Unix(), s.warnAfter.Load()
		if now >= prev && s.warnAfter.CompareAndSwap(prev, now+30) {
			s.log.Warn().Msg("Share display counter unavailable")
		}
	}
}

func (u *Uploader) FlushStats(ctx context.Context, q *dbgen.Queries) error {
	s := u.stats
	if s == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := q.PruneShareStats(ctx); err != nil {
		return err
	}
	keys := []string{s.prefix + "active", s.prefix + "pending"}
	for range 8 {
		batch, err := claimShares.Run(ctx, s.cache, keys, s.prefix, uuid.NewV7().String()).Text()
		if err != nil || batch == "" {
			return err
		}
		if batch == "expired" {
			continue
		}
		if _, err = q.ApplyShareStats(ctx, []byte(batch)); err != nil {
			return err
		}
		if err = ackShares.Run(ctx, s.cache, keys[1:], batch).Err(); err != nil {
			return err
		}
	}
	return nil
}

func (u *Uploader) RunShareStats(ctx context.Context, q *dbgen.Queries) {
	if u.stats == nil {
		return
	}
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := u.FlushStats(ctx, q); err != nil && ctx.Err() == nil {
				u.stats.log.Warn().Msg("Share display counters deferred")
			}
		}
	}
}
