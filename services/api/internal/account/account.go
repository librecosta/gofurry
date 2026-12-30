// Package account owns GoFurry profiles and durable, application-scoped sessions.
package account

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"math/big"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
	"uuid"

	"github.com/clipperhouse/uax29/v2/graphemes"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallery"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/support"
	identity "github.com/librecosta/identity-go"
	"golang.org/x/text/unicode/norm"
)

var (
	errBlocked  = errors.New("account unavailable")
	errCooldown = errors.New("display name cooldown")
	errBusy     = errors.New("session changed")
	errInvalid  = errors.New("invalid session")
	errConfig   = errors.New("invalid identity configuration")
)

type Service struct {
	ReportTarget         func(string) (*gallery.ReportTarget, bool)
	Support              *support.Service
	supportSalt          []byte
	galleryStore         galleryStore
	cleanupWorkers       int
	cleanupBatches       int
	galleryEnvironment   string
	identityAccountURL   string
	avatars              *avatars
	pool                 *pgxpool.Pool
	cache                *platform.Valkey
	client, continuation *identity.Client
	notifyStorage        func(context.Context, identity.StorageNotice) (identity.Submission, error)
	validate             func(context.Context, identity.Secret, identity.Mode) (identity.Identity, error)
	seal                 cipher.AEAD
	origin, host         string
	secure               bool
}

const continuationQuery = "?purpose=reauthenticate"
const CallbackPath = "/api/v1/auth/callback"

func New(cfg platform.IdentityConfig, pool *pgxpool.Pool, cache *platform.Valkey) (*Service, error) {
	u, e := url.Parse(cfg.Origin)
	key, kerr := base64.RawURLEncoding.Strict().DecodeString(cfg.VaultKey)
	if pool == nil || cache == nil || e != nil || u.Scheme+"://"+u.Host != cfg.Origin || u.User != nil || kerr != nil || len(key) != 32 || len(cfg.VaultKey) != 43 {
		return nil, errConfig
	}
	config := identity.Config{
		Issuer: cfg.Issuer, APIBaseURL: cfg.APIBaseURL, RedirectURI: cfg.Origin + CallbackPath,
		ApplicationID:     cfg.ApplicationID,
		ApplicationSecret: identity.Secret(cfg.Secret), ManagedAccount: true,
		AllowPersistent: true, LoopbackHTTP: cfg.LoopbackHTTP,
	}
	client, e := identity.New(config)
	if e != nil {
		return nil, errConfig
	}
	// The submission includes a bounded provider call. Keep the shorter login timeout.
	mailConfig := config
	mailConfig.Timeout = 15 * time.Second
	mail, e := identity.New(mailConfig)
	if e != nil {
		return nil, errConfig
	}
	config.RedirectURI += continuationQuery
	continuation, e := identity.New(config)
	if e != nil {
		return nil, errConfig
	}
	issuer, _ := url.Parse(cfg.Issuer)
	if strings.EqualFold(issuer.Hostname(), u.Hostname()) {
		return nil, errConfig
	}
	block, e := aes.NewCipher(key)
	if e != nil {
		return nil, e
	}
	seal, e := cipher.NewGCMWithRandomNonce(block)
	if e != nil {
		return nil, e
	}
	return &Service{supportSalt: key, identityAccountURL: issuer.JoinPath("account").String(), pool: pool, cache: cache, client: client, notifyStorage: mail.NotifyStorage, validate: client.Validate, continuation: continuation, seal: seal, origin: cfg.Origin, host: u.Host, secure: !cfg.LoopbackHTTP}, nil
}

func timestamp(t time.Time) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: t, Valid: !t.IsZero()}
}

// Lock the generation even if no profile exists. A delivery racing the first
// exchange must see its commit or leave a fence for the later provisioner.
func (s *Service) locked(ctx context.Context, id uuid.UUID, ensure bool, apply func(*dbgen.Queries, dbgen.AccountLifecycle) error) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if ensure {
			if err := q.EnsureLifecycle(ctx, id); err != nil {
				return err
			}
		}
		a, err := q.LockLifecycle(ctx, id)
		if err != nil {
			return err
		}
		return apply(q, a)
	})
}

func randomUID() (int32, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(90000000))
	if err != nil {
		return 0, err
	}
	return int32(n.Int64()) + 10000000, nil
}

func provision(ctx context.Context, q *dbgen.Queries, id uuid.UUID, next func() (int32, error)) (dbgen.User, error) {
	user, err := q.GetUser(ctx, id)
	if !errors.Is(err, pgx.ErrNoRows) {
		return user, err
	}
	for range 12 {
		uid, err := next()
		if err != nil {
			return user, err
		}
		n, err := q.ReserveUID(ctx, uid)
		if err != nil {
			return user, err
		}
		if n == 1 {
			return q.CreateUser(ctx, dbgen.CreateUserParams{ID: id, Uid: uid})
		}
	}
	return user, errors.New("UID allocation exhausted")
}

func normalize(raw string) (string, bool) {
	if len(raw) > 4096 || !utf8.ValidString(raw) {
		return "", false
	}
	for _, r := range raw {
		if unicode.IsControl(r) || unicode.Is(unicode.Zl, r) || unicode.Is(unicode.Zp, r) ||
			(unicode.Is(unicode.Cf, r) && r != '\u200d' && r != '\u200c') {
			return "", false
		}
	}
	name := norm.NFC.String(strings.TrimSpace(raw))
	if name == "" || len(name) > 1024 {
		return "", false
	}
	it := graphemes.FromString(name)
	visible := false
	for i := 0; it.Next(); i++ {
		if i >= 24 {
			return "", false
		}
		for _, r := range it.Value() {
			if unicode.IsLetter(r) || unicode.IsNumber(r) || unicode.IsPunct(r) || unicode.IsSymbol(r) {
				visible = true
			}
		}
	}
	return name, visible
}

func rename(ctx context.Context, q *dbgen.Queries, user dbgen.User, name string) (dbgen.User, error) {
	if user.DisplayName.Valid && user.DisplayName.String == name {
		return user, nil
	}
	updated, err := q.RenameUser(ctx, dbgen.RenameUserParams{ID: user.ID, DisplayName: pgtype.Text{String: name, Valid: true}})
	if errors.Is(err, pgx.ErrNoRows) {
		return user, errCooldown
	}
	return updated, err
}
