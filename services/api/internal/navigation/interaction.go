package navigation

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net"
	"net/netip"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	valkey "github.com/valkey-io/valkey-go/valkeycompat"
)

const DetailView = "detail_view"
const OutboundClick = "outbound_click"

var (
	ErrLimited          = errors.New("navigation_interaction_limit")
	ErrReservation      = errors.New("interaction_reservation_failed")
	ErrInteractionRead  = errors.New("interaction_subject_read_failed")
	ErrInteractionWrite = errors.New("interaction_write_failed")
)

// Keep the business reason for errors.Is and discard driver messages and inputs.
type InteractionFailure struct {
	reason   error
	Class    string
	SQLState string
}

func (f *InteractionFailure) Error() string { return f.reason.Error() }
func (f *InteractionFailure) Unwrap() error { return f.reason }

func interactionFailure(reason, cause error) *InteractionFailure {
	f := &InteractionFailure{reason: reason}
	var pg *pgconn.PgError
	var network net.Error
	switch {
	case errors.As(cause, &pg):
		f.Class, f.SQLState = "postgres", pg.Code
		if pg.Code == "42501" {
			f.Class = "permission_denied"
		}
	case errors.Is(cause, context.DeadlineExceeded), pgconn.Timeout(cause):
		f.Class = "timeout"
	case errors.Is(cause, context.Canceled):
		f.Class = "canceled"
	case errors.As(cause, &network):
		f.Class = "connection"
		if network.Timeout() {
			f.Class = "timeout"
		}
	case cause != nil && strings.HasPrefix(cause.Error(), "NOPERM"):
		f.Class = "permission_denied"
	case cause != nil && strings.HasPrefix(cause.Error(), "NOAUTH"), cause != nil && strings.HasPrefix(cause.Error(), "WRONGPASS"):
		f.Class = "authentication"
	case reason == ErrReservation:
		f.Class = "valkey"
	default:
		f.Class = "database"
	}
	return f
}

type Counter struct {
	service *Service
	valkey  *platform.Valkey
	secret  []byte
	prefix  string
}

func NewCounter(service *Service, client *platform.Valkey, secret []byte) *Counter {
	return &Counter{service, client, append([]byte(nil), secret...), client.Namespace("nav")}
}

func (c *Counter) Enabled() bool {
	return c.valkey != nil && len(c.secret) == 32 && c.service.pool != nil
}

func (c *Counter) key(kind, data string) string {
	mac := hmac.New(sha256.New, c.secret)
	_, _ = mac.Write([]byte(c.prefix + kind + ":" + data))
	return c.prefix + kind + ":" + hex.EncodeToString(mac.Sum(nil))
}

// Reserve both attempt budgets first, then apply the per-entity rolling gate.
// Both half-hour keys are checked at the exact timestamp, including across UTC midnight.
var reserve = valkey.NewScript(`
local function attempt(key, max, ttl)
 local n=tonumber(redis.call('GET',key) or '0')
 if n>=max then return false end
 if redis.call('INCR',key)==1 then redis.call('EXPIRE',key,ttl) end
 return true
end
if not attempt(KEYS[1],600,120) then return 2 end
if not attempt(KEYS[2],30,120) then return 2 end
local now=tonumber(ARGV[1])
for i=3,4 do
 local prior=tonumber(redis.call('GET',KEYS[i]) or '0')
 if prior>0 and now-prior<1800 then return 0 end
end
if not attempt(KEYS[5],8,172800) then return 2 end
redis.call('SET',KEYS[3],ARGV[1],'EX',3600)
return 1`)

func (c *Counter) Count(ctx context.Context, ip netip.Addr, id, kind string) (bool, error) {
	return c.count(ctx, ip, id, kind, false, nil)
}

func (c *Counter) CountGame(ctx context.Context, ip netip.Addr, id, kind string, channel *uuid.UUID) (bool, error) {
	return c.count(ctx, ip, id, kind, true, channel)
}

func (c *Counter) count(ctx context.Context, ip netip.Addr, id, kind string, game bool, channel *uuid.UUID) (bool, error) {
	if !catalog.ValidPublicID(id) {
		return false, catalog.ErrNotFound
	}
	if kind != DetailView && kind != OutboundClick || !ip.IsValid() || ip.Zone() != "" || ip.IsUnspecified() || ip.IsMulticast() {
		return false, catalog.ErrInvalid
	}
	if !c.Enabled() {
		return false, catalog.ErrUnavailable
	}
	q := database.PublicQueries(ctx, c.service.pool)
	if game && kind == OutboundClick {
		if channel == nil {
			return false, catalog.ErrInvalid
		}
		lookup, cancel := context.WithTimeout(ctx, 800*time.Millisecond)
		allowed, err := q.GameInteractionChannelAllowed(lookup, dbgen.GameInteractionChannelAllowedParams{PublicID: id, ChannelID: *channel})
		cancel()
		if err != nil {
			return false, interactionFailure(ErrInteractionRead, err)
		}
		if !allowed {
			return false, catalog.ErrNotFound
		}
	}
	now := c.service.now().UTC()
	subject := id + "|" + kind
	if game {
		subject = "game|" + subject
	}
	accepted, err := c.reserve(ctx, ip, subject, now)
	if err != nil || !accepted {
		return false, err
	}

	// A failed or ambiguous write is never retried after reservation.
	detail, outbound := int32(0), int32(0)
	if kind == DetailView {
		detail = 1
	} else {
		outbound = 1
	}
	ctx, stop := context.WithTimeout(ctx, 800*time.Millisecond)
	defer stop()
	var n int64
	if game {
		n, err = q.CountGameInteraction(ctx, dbgen.CountGameInteractionParams{
			UtcDay: pgDay(now), Detail: detail, Outbound: outbound, PublicID: id, ChannelID: channel,
		})
	} else {
		n, err = q.CountNavigationInteraction(ctx, dbgen.CountNavigationInteractionParams{
			UtcDay: pgDay(now), Detail: detail, Outbound: outbound, PublicID: id,
		})
	}
	if err != nil {
		return false, interactionFailure(ErrInteractionWrite, err)
	}
	if n == 0 {
		return false, catalog.ErrNotFound
	}
	return true, nil
}

func (c *Counter) reserve(ctx context.Context, ip netip.Addr, subject string, now time.Time) (bool, error) {
	minute := strconv.FormatInt(now.Unix()/60, 10)
	bucket := now.Unix() / 1800
	address := ip.Unmap().String()
	event := address + "|" + subject + "|"
	keys := []string{
		c.prefix + "minute:" + minute,
		c.key("ip", address+"|"+minute),
		c.key("half", event+strconv.FormatInt(bucket, 10)),
		c.key("half", event+strconv.FormatInt(bucket-1, 10)),
		c.key("day", event+now.Format(time.DateOnly)),
	}
	gate, cancel := context.WithTimeout(ctx, 250*time.Millisecond)
	accepted, err := reserve.Eval(gate, c.valkey, keys, now.Unix()).Int()
	cancel()
	if err != nil {
		return false, interactionFailure(ErrReservation, err)
	}
	switch accepted {
	case 0:
		return false, nil
	case 2:
		return false, ErrLimited
	case 1:
	default:
		return false, interactionFailure(ErrReservation, nil)
	}
	return true, nil
}

func (c *Counter) CountAd(ctx context.Context, ip netip.Addr, campaign, creative uuid.UUID, placement, kind string, formats []string) (bool, error) {
	if !c.Enabled() {
		return false, catalog.ErrUnavailable
	}
	now := c.service.now().UTC()
	accepted, err := c.reserve(ctx, ip, "ad|"+creative.String()+"|"+placement+"|"+kind, now)
	if err != nil || !accepted {
		return false, err
	}
	ctx, stop := context.WithTimeout(ctx, 800*time.Millisecond)
	defer stop()
	args := dbgen.CountAdvertisingParams{Placement: placement, CampaignID: campaign, CreativeID: creative, UtcDay: pgDay(now), Formats: formats}
	if kind == "impression" {
		args.Impressions = 1
	} else {
		args.Clicks = 1
	}
	written, err := database.PublicQueries(ctx, c.service.pool).CountAdvertising(ctx, args)
	if err != nil {
		return false, ErrInteractionWrite
	}
	if written == 0 {
		return false, catalog.ErrNotFound
	}
	return true, nil
}
