package platform

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"net"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
)

// One YAML-configured client belongs to the server lifecycle. Redis failures are
// bounded. Public caches may fall back locally. Login requires shared state.
type Redis struct {
	*redis.Client
	keyPrefix string
}

func NewRedis(cfg *RedisConfig) *Redis {
	options, err := redisOptions(cfg)
	if err != nil || options == nil {
		return nil
	}
	options.DialTimeout = 400 * time.Millisecond
	options.ReadTimeout = 200 * time.Millisecond
	options.WriteTimeout = 200 * time.Millisecond
	options.PoolTimeout = 200 * time.Millisecond
	options.PoolSize = 8
	options.MaxActiveConns = 16
	options.MaxRetries = -1
	options.ContextTimeoutEnabled = true
	options.DisableIdentity = true
	return &Redis{Client: redis.NewClient(options), keyPrefix: cfg.KeyPrefix}
}

func redisOptions(cfg *RedisConfig) (*redis.Options, error) {
	if cfg != nil && cfg.KeyPrefix != "" && !redisPrefixPattern.MatchString(cfg.KeyPrefix) {
		return nil, errors.New("redis.key_prefix must be a GoFurry namespace with a Redis hash tag")
	}
	if cfg == nil || (cfg.Address == "" && cfg.URL == "") {
		return nil, nil
	}
	if cfg.URL == "" {
		host, port, err := net.SplitHostPort(cfg.Address)
		n, parseErr := strconv.ParseUint(port, 10, 16)
		if err != nil || host == "" || parseErr != nil || n == 0 || cfg.DB < 0 {
			return nil, errors.New("redis requires address host:port and a non-negative db")
		}
		return &redis.Options{Addr: cfg.Address, Username: cfg.Username, Password: cfg.Password, DB: cfg.DB}, nil
	}
	if cfg.Address != "" || cfg.Username != "" || cfg.Password != "" || cfg.DB != 0 {
		return nil, errors.New("redis.url cannot be combined with address, credentials or a non-zero db")
	}
	invalid := errors.New("redis.url must identify one redis or rediss endpoint with ACL credentials")
	u, err := url.Parse(cfg.URL)
	if err != nil || (u.Scheme != "redis" && u.Scheme != "rediss") || u.Hostname() == "" ||
		strings.Contains(u.Host, ",") || strings.HasSuffix(u.Host, ":") || u.User == nil || u.User.Username() == "" ||
		u.RawQuery != "" || u.ForceQuery || u.Fragment != "" {
		return nil, invalid
	}
	if password, _ := u.User.Password(); password == "" {
		return nil, invalid
	}
	if u.Port() != "" {
		n, err := strconv.ParseUint(u.Port(), 10, 16)
		if err != nil || n == 0 {
			return nil, invalid
		}
	}
	options, err := redis.ParseURL(cfg.URL)
	if err != nil || options.DB < 0 {
		return nil, invalid
	}
	return options, nil
}

var redisPrefixPattern = regexp.MustCompile("^gofurry:v1:[{][A-Za-z0-9_-]+[}]:(?:[A-Za-z0-9_-]+:)*$")

// Namespace retains a shared hash tag for scripts that act on multiple keys.
func (r *Redis) Namespace(kind string) string {
	prefix := "gofurry:v1:{gofurry}:"
	if r != nil && r.keyPrefix != "" {
		prefix = r.keyPrefix
	}
	return prefix + kind + ":"
}

// Key hashes search text, client identities and coordinates.
func (r *Redis) Key(kind, value string) string {
	return fmt.Sprintf("%s%x", r.Namespace(kind), sha256.Sum256([]byte(value)))
}

func RedisRead(ctx context.Context, client *Redis, key string) (data []byte, hit, available bool) {
	if client == nil {
		return nil, false, false
	}
	ctx, cancel := context.WithTimeout(ctx, 250*time.Millisecond)
	defer cancel()
	data, err := client.Get(ctx, key).Bytes()
	return data, err == nil, err == nil || err == redis.Nil
}

// A bounded lease coalesces cold misses across API processes. Ownership-checked
// release cannot delete a replacement lease after expiry; it never logs keys.
func RedisLease(ctx context.Context, client *Redis, key string, ttl time.Duration) (release func(), owned, available bool) {
	noop := func() {}
	if client == nil {
		return noop, true, false
	}
	leaseCtx, cancel := context.WithTimeout(ctx, 250*time.Millisecond)
	defer cancel()
	token := rand.Text()
	ok, err := client.SetNX(leaseCtx, key+":lease", token, ttl).Result()
	if err != nil {
		return noop, true, false
	}
	if !ok {
		return noop, false, true
	}
	return func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 250*time.Millisecond)
		defer cancel()
		client.Eval(cleanup, `if redis.call('GET',KEYS[1]) == ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0`, []string{key + ":lease"}, token)
	}, true, true
}

// One small Redis transaction bounds each domain's shared cache and TTL. Only
// this deployment/domain's own indexed keys can be evicted; no FLUSH/scan job.
func RedisWrite(ctx context.Context, client *Redis, key, index string, data []byte, ttl time.Duration, capacity int) error {
	if client == nil || ttl <= 0 {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 250*time.Millisecond)
	defer cancel()
	return client.Eval(ctx, `
local clock=redis.call('TIME'); local now=clock[1]*1000+math.floor(clock[2]/1000)
redis.call('SET',KEYS[1],ARGV[1],'PX',ARGV[2])
redis.call('ZADD',KEYS[2],now+ARGV[2],KEYS[1])
redis.call('ZREMRANGEBYSCORE',KEYS[2],'-inf',now)
local excess=redis.call('ZCARD',KEYS[2])-tonumber(ARGV[3])
if excess>0 then
 local victims=redis.call('ZRANGE',KEYS[2],0,excess-1)
 for _,key in ipairs(victims) do redis.call('DEL',key);redis.call('ZREM',KEYS[2],key) end
end
if redis.call('PTTL',KEYS[2])<tonumber(ARGV[2]) then redis.call('PEXPIRE',KEYS[2],ARGV[2]) end
return 1`, []string{key, index}, data, ttl.Milliseconds(), capacity).Err()
}
