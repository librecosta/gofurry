package account

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	json "encoding/json/v2"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
)

// A pending record contains the unchanged original tokens. Only a successful
// fenced write may replace it. Never log serialized records or browser handles.
type vault struct {
	Tokens  identity.Tokens
	Key     identity.Secret
	Started time.Time
}

func aad(row dbgen.UserSession) []byte {
	b := append(row.UserID[:], row.Digest...)
	return binary.BigEndian.AppendUint64(b, uint64(row.Generation))
}
func (s *Service) encrypt(row dbgen.UserSession, v vault) ([]byte, error) {
	raw, err := json.Marshal(v)
	if err != nil {
		return nil, err
	}
	return s.seal.Seal(nil, nil, raw, aad(row)), nil
}
func (s *Service) decrypt(row dbgen.UserSession) (vault, error) {
	var v vault
	if len(row.Vault) < s.seal.Overhead() {
		return v, errInvalid
	}
	raw, err := s.seal.Open(nil, nil, row.Vault, aad(row))
	if err != nil || json.Unmarshal(raw, &v) != nil || v.Tokens.ApplicationAccountID != row.UserID.String() ||
		v.Tokens.SessionPolicy != identity.Persistent || (v.Key == "") != v.Started.IsZero() {
		return vault{}, errInvalid
	}
	return v, nil
}
func digest(handle string) []byte {
	d := sha256.Sum256([]byte(handle))
	return d[:]
}

type loginSource struct {
	digest         []byte
	reauthenticate bool
	resetContent   bool
}

func (s *Service) establish(ctx context.Context, t identity.Tokens, deadline time.Time, previous *loginSource) (string, error) {
	id, err := uuid.Parse(t.ApplicationAccountID)
	if err != nil || t.SessionPolicy != identity.Persistent {
		return "", errBlocked
	}
	var buf [32]byte
	rand.Read(buf[:])
	handle := base64.RawURLEncoding.EncodeToString(buf[:])
	row := dbgen.UserSession{Digest: digest(handle), UserID: id, Generation: 1}
	sealed, err := s.encrypt(row, vault{Tokens: t})
	if err != nil {
		return "", err
	}
	reauth := previous != nil && previous.reauthenticate
	err = s.locked(ctx, id, !reauth, func(q *dbgen.Queries, a dbgen.AccountLifecycle) error {
		// Exchange already performed authoritative validation. Never accept a late
		// result, even if a lifecycle notification won the local race.
		now := time.Now()
		if a.State != "active" || a.CloseAt.Valid && !now.Before(a.CloseAt.Time) || !now.Before(deadline) || !now.Before(t.AccessExpiresAt) {
			return errBlocked
		}
		if !reauth {
			if _, err := provision(ctx, q, id, randomUID); err != nil {
				return err
			}
		}
		if previous != nil {
			previous.resetContent = a.CloseAt.Valid
		}
		if previous != nil && previous.digest != nil {
			old, err := q.SignOut(ctx, previous.digest)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			same := err == nil && old.UserID == id && now.Before(old.ExpiresAt.Time)
			previous.resetContent = previous.resetContent || !same
			if previous.reauthenticate && (!same || !recent(t.AuthenticatedAt, now)) {
				return errBlocked // Roll back provisioning and sign-out together.
			}
		}
		return q.AddSession(ctx, dbgen.AddSessionParams{Digest: row.Digest, UserID: id, Vault: sealed, ExpiresAt: timestamp(t.RefreshExpiresAt)})
	})
	if reauth && errors.Is(err, pgx.ErrNoRows) {
		return "", errBlocked
	}
	if err != nil {
		return "", err
	}
	return handle, nil
}

type rotations interface {
	Refresh(context.Context, identity.Tokens, identity.Secret) (identity.Tokens, error)
	RecoverRefresh(context.Context, identity.Tokens, identity.Secret, time.Time) (identity.Tokens, error)
}

func (s *Service) save(ctx context.Context, row *dbgen.UserSession, v vault, lease time.Time) error {
	next := *row
	next.Generation++
	sealed, err := s.encrypt(next, v)
	if err != nil {
		return err
	}
	n, err := dbgen.New(s.pool).SaveVault(ctx, dbgen.SaveVaultParams{Digest: row.Digest, Generation: row.Generation, Vault: sealed, ExpiresAt: timestamp(v.Tokens.RefreshExpiresAt), LeaseUntil: timestamp(lease)})
	if err != nil {
		return err
	}
	if n != 1 {
		return errBusy
	}
	row.Generation = next.Generation
	return nil
}

// Claim a bounded lease by generation before network I/O, including on
// recovery. No connection or row lock is held while Identity is running.
func (s *Service) rotate(ctx context.Context, client rotations, row *dbgen.UserSession, v vault) (identity.Tokens, error) {
	now := time.Now().UTC()
	pending := v.Key != ""
	if pending {
		if !now.Before(v.Started.Add(30 * time.Second)) {
			return identity.Tokens{}, identity.ErrReauthenticate
		}
	} else {
		if !now.Before(v.Tokens.RefreshExpiresAt) {
			return identity.Tokens{}, identity.ErrInactive
		}
		v.Key = identity.NewRefreshKey()
		v.Started = now
	}
	if err := s.save(ctx, row, v, now.Add(9*time.Second)); err != nil {
		return identity.Tokens{}, err
	}
	var t identity.Tokens
	var err error
	if pending {
		t, err = client.RecoverRefresh(ctx, v.Tokens, v.Key, v.Started)
	} else {
		t, err = client.Refresh(ctx, v.Tokens, v.Key)
	}
	if err != nil {
		// Release only our lease. Leave the durable intent in place for lookup,
		// even on a lost response or 409. A crash is covered by lease expiry.
		q := dbgen.New(s.pool)
		if e := q.ReleaseLease(ctx, dbgen.ReleaseLeaseParams{Digest: row.Digest, Generation: row.Generation}); e != nil {
			return identity.Tokens{}, e
		}
		current, e := q.GetSession(ctx, row.Digest)
		if e != nil {
			return identity.Tokens{}, e
		}
		if current.Generation != row.Generation {
			return identity.Tokens{}, errBusy
		}
		return identity.Tokens{}, err
	}
	if err := s.save(ctx, row, vault{Tokens: t}, time.Time{}); err != nil {
		return identity.Tokens{}, err
	}
	return t, nil
}

func (s *Service) authorize(ctx context.Context, key []byte) (dbgen.UserSession, identity.Identity, error) {
	q := dbgen.New(s.pool)
	for {
		row, err := q.GetSession(ctx, key)
		if err != nil {
			return row, identity.Identity{}, err
		}
		if !row.LeaseUntil.Valid || !time.Now().Before(row.LeaseUntil.Time) {
			v, err := s.decrypt(row)
			if err != nil {
				return row, identity.Identity{}, err
			}
			t := v.Tokens
			if v.Key != "" || time.Until(t.AccessExpiresAt) < 5*time.Second {
				t, err = s.rotate(ctx, s.client, &row, v)
				if !errors.Is(err, errBusy) && err != nil {
					return row, identity.Identity{}, err
				}
			}
			if err == nil {
				decision, err := s.validate(ctx, t.AccessToken, identity.Authoritative)
				if err != nil {
					return row, identity.Identity{}, err
				}
				if decision.ApplicationAccountID != row.UserID.String() || decision.SessionID != t.SessionID || decision.ApplicationID != t.ApplicationID || decision.UserID != t.UserID || decision.SecurityVersion != t.SecurityVersion || !decision.AuthenticatedAt.Equal(t.AuthenticatedAt) {
					return row, identity.Identity{}, errInvalid
				}
				row.ExpiresAt = timestamp(t.RefreshExpiresAt)
				return row, decision, nil
			}
		}
		select {
		case <-ctx.Done():
			return row, identity.Identity{}, ctx.Err()
		case <-time.After(100 * time.Millisecond):
		}
	}
}

func (s *Service) revoke(ctx context.Context, row dbgen.UserSession) error {
	v, err := s.decrypt(row)
	if err != nil {
		return err
	}
	// Even a rotated predecessor is valid for scoped revocation.
	if err := s.client.Revoke(ctx, identity.Revocation{RefreshToken: v.Tokens.RefreshToken}); err != nil {
		return err
	}
	return dbgen.New(s.pool).RemoveSession(ctx, dbgen.RemoveSessionParams{Digest: row.Digest, Generation: row.Generation})
}
