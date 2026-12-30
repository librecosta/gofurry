package account

import (
	"context"
	"errors"
	"time"
	"uuid"
)

const galleryRequestsPerMinute = 120

// A Valkey-time rolling minute, using the existing bounded script ACL.
func (s *Service) admitUpload(ctx context.Context, scope string, owner uuid.UUID, limit int) (bool, error) {
	if s.cache == nil {
		return false, errors.New("upload limiter unavailable")
	}
	ctx, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
	defer cancel()
	n, err := s.cache.Eval(ctx, `
local t=redis.call('TIME')
local now=t[1]*1000000+t[2]
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-60000000)
if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[2]) then return 0 end
redis.call('ZADD',KEYS[1],now,ARGV[1])
redis.call('EXPIRE',KEYS[1],61)
return 1`, []string{s.cache.Key(scope, owner.String())}, uuid.NewV7().String(), limit).Int()
	return n == 1, err
}
