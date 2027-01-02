package platform

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	mathrand "math/rand/v2"
	"net"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	vk "github.com/valkey-io/valkey-go"
	valkey "github.com/valkey-io/valkey-go/valkeycompat"
)

// ForceSingleClient retains a reconnectable client even if the initial dial fails.
type Valkey struct {
	valkey.Cmdable
	keyPrefix string
}

func NewValkey(cfg *ValkeyConfig) *Valkey {
	o, err := valkeyOptions(cfg)
	if err != nil || o == nil {
		return nil
	}
	o.DisableCache, o.DisableRetry, o.ForceSingleClient = true, true, true
	o.ClientSetInfo = vk.DisableClientSetInfo
	o.Dialer.Timeout = 400 * time.Millisecond
	o.ConnWriteTimeout = 500 * time.Millisecond
	// Command errors remain observable on the reconnectable standalone client.
	c, _ := vk.NewClient(*o)
	if c == nil {
		return nil
	}
	return &Valkey{Cmdable: valkey.NewAdapter(c), keyPrefix: cfg.KeyPrefix}
}

func (r *Valkey) Close() { r.Client().Close() }

func valkeyOptions(cfg *ValkeyConfig) (*vk.ClientOption, error) {
	if cfg != nil && cfg.KeyPrefix != "" && !valkeyPrefixPattern.MatchString(cfg.KeyPrefix) {
		return nil, errors.New("valkey.key_prefix must be a GoFurry namespace with a Valkey hash tag")
	}
	if cfg == nil || (cfg.Address == "" && cfg.URL == "") {
		return nil, nil
	}
	if cfg.URL == "" {
		host, port, err := net.SplitHostPort(cfg.Address)
		n, parseErr := strconv.ParseUint(port, 10, 16)
		if err != nil || host == "" || parseErr != nil || n == 0 || cfg.DB < 0 {
			return nil, errors.New("valkey requires address host:port and a non-negative db")
		}
		return &vk.ClientOption{InitAddress: []string{cfg.Address}, Username: cfg.Username, Password: cfg.Password, SelectDB: cfg.DB}, nil
	}
	if cfg.Address != "" || cfg.Username != "" || cfg.Password != "" || cfg.DB != 0 {
		return nil, errors.New("valkey.url cannot be combined with address, credentials or a non-zero db")
	}
	invalid := errors.New("valkey.url must identify one valkey or valkeys endpoint with ACL credentials")
	u, err := url.Parse(cfg.URL)
	if err != nil || (u.Scheme != "valkey" && u.Scheme != "valkeys") || u.Hostname() == "" ||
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
	options, err := vk.ParseURL(cfg.URL)
	if err != nil || options.SelectDB < 0 {
		return nil, invalid
	}
	return &options, nil
}

var valkeyPrefixPattern = regexp.MustCompile("^gofurry:v1:[{][A-Za-z0-9_-]+[}]:(?:[A-Za-z0-9_-]+:)*$")

// Namespace retains a shared hash tag for scripts that act on multiple keys.
func (r *Valkey) Namespace(kind string) string {
	prefix := "gofurry:v1:{gofurry}:"
	if r != nil && r.keyPrefix != "" {
		prefix = r.keyPrefix
	}
	return prefix + kind + ":"
}

// Key hashes search text, client identities and coordinates.
func (r *Valkey) Key(kind, value string) string {
	return fmt.Sprintf("%s%x", r.Namespace(kind), sha256.Sum256([]byte(value)))
}

func ValkeyRead(ctx context.Context, client *Valkey, key string) (data []byte, hit, available bool) {
	if client == nil {
		return nil, false, false
	}
	ctx, cancel := context.WithTimeout(ctx, 250*time.Millisecond)
	defer cancel()
	data, err := client.Get(ctx, key).Bytes()
	return data, err == nil, err == nil || err == valkey.Nil
}

// A bounded lease coalesces cold misses across API processes. Ownership-checked
// release cannot delete a replacement lease after expiry; it never logs keys.
func ValkeyLease(ctx context.Context, client *Valkey, key string, ttl time.Duration) (release func(), owned, available bool) {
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

// One small Valkey transaction bounds each domain's shared cache and TTL. Only
// this deployment/domain's own indexed keys can be evicted; no FLUSH/scan job.
func ValkeyWrite(ctx context.Context, client *Valkey, key, index string, data []byte, ttl time.Duration, capacity int) error {
	if client == nil || ttl < time.Millisecond || capacity < 1 {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 250*time.Millisecond)
	defer cancel()
	return client.Eval(ctx, `
local clock=redis.call('TIME'); local now=clock[1]*1000+math.floor(clock[2]/1000)
redis.call('ZREMRANGEBYSCORE',KEYS[2],'-inf',now)
-- Keep expiry scores compatible with existing writers. Only incumbents
-- compete for eviction, with equal odds regardless of lifetime.
redis.call('ZREM',KEYS[2],KEYS[1])
if redis.call('ZCARD',KEYS[2])>=tonumber(ARGV[3]) then
 for _,k in ipairs(redis.call('ZRANGE',KEYS[2],0,-1)) do
  if redis.call('EXISTS',k)==0 then redis.call('ZREM',KEYS[2],k) end
 end
end
local excess=redis.call('ZCARD',KEYS[2])+1-tonumber(ARGV[3])
if excess>0 then
 local offset=tonumber(ARGV[4])
 local victims=redis.call('ZRANGE',KEYS[2],offset,offset+excess-1)
 for _,key in ipairs(victims) do redis.call('DEL',key);redis.call('ZREM',KEYS[2],key) end
end
redis.call('SET',KEYS[1],ARGV[1],'PX',ARGV[2])
redis.call('ZADD',KEYS[2],now+ARGV[2],KEYS[1])
if redis.call('PTTL',KEYS[2])<tonumber(ARGV[2]) then redis.call('PEXPIRE',KEYS[2],ARGV[2]) end
return 1`, []string{key, index}, data, ttl.Milliseconds(), capacity, mathrand.IntN(capacity)).Err()
}
