//go:build integration

package account

import (
	"context"
	"encoding/base64"
	"errors"
	"flag"
	"net"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	identity "github.com/librecosta/identity-go"
)

var configFile = flag.String("account-config", "", "explicit migrated loopback gofurry_account_test YAML")

var maintenanceFile = flag.String("account-maintenance-config", "", "isolated migrator for fixture DDL and backdating decisions only")

func maintenance(t *testing.T) *pgxpool.Pool {
	t.Helper()
	runtime, err := platform.LoadConfig(*configFile)
	if err != nil || runtime.Database == nil {
		t.Fatal("missing account test configuration")
	}
	cfg, err := platform.LoadConfig(*maintenanceFile)
	db := cfg.Database
	if err != nil || db == nil || db.User != "gofurry_migrator" || db.Name != "gofurry_account_test" || db.Name != runtime.Database.Name || db.Host != runtime.Database.Host || db.Port != runtime.Database.Port || !net.ParseIP(db.Host).IsLoopback() {
		t.Fatal("requires matching isolated account maintenance configuration")
	}
	pool, err := database.Open(t.Context(), *db)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestAccountDependencies(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	var ok bool
	if err := s.pool.QueryRow(ctx, `SELECT current_database()='gofurry_account_test' AND current_user='gofurry_runtime'
 AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolbypassrls
 AND NOT has_database_privilege(current_database(),'CREATE')
 AND NOT has_column_privilege('share_decisions','until_at','UPDATE')
 AND has_column_privilege('share_decisions','ended_at','UPDATE')
 AND has_function_privilege('retire_gallery_batch(uuid)','EXECUTE')
 AND NOT has_table_privilege('storage_repairs','DELETE')
 AND NOT has_table_privilege('goose_db_version','UPDATE')
 FROM pg_roles WHERE rolname=current_user`).Scan(&ok); err != nil || !ok {
		t.Fatal("expected restricted runtime grants", err)
	}
	cfg, err := platform.LoadConfig(*configFile)
	if err != nil {
		t.Fatal(err)
	}
	client := platform.NewValkey(cfg.Valkey.State)
	if client == nil {
		t.Fatal("Valkey required")
	}
	defer client.Close()
	if client.Ping(ctx).Err() != nil || client.Eval(ctx, "return 1", nil).Val() != int64(1) {
		t.Fatal("isolated Valkey with Lua required")
	}
}

func fixture(t *testing.T) *Service {
	t.Helper()
	cfg, err := platform.LoadConfig(*configFile)
	if err != nil || cfg.Database == nil || cfg.Database.Name != "gofurry_account_test" || !net.ParseIP(cfg.Database.Host).IsLoopback() || cfg.Valkey == nil || cfg.Valkey.State.URL != "" {
		t.Fatal("requires isolated account database and Valkey")
	}
	host, _, err := net.SplitHostPort(cfg.Valkey.State.Address)
	if err != nil || !net.ParseIP(host).IsLoopback() {
		t.Fatal("requires loopback Valkey")
	}
	pool, err := database.Open(t.Context(), *cfg.Database)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	cache := platform.NewValkey(cfg.Valkey.State)
	t.Cleanup(func() { cache.Close() })
	s, err := New(platform.IdentityConfig{Origin: "https://product.example.org", Issuer: "https://identity.example.org", ApplicationID: uuid.NewV7().String(), Secret: "lcapp_" + string(identity.NewRefreshKey()), VaultKey: base64.RawURLEncoding.EncodeToString([]byte(strings.Repeat("a", 32)))}, pool, cache)
	if err != nil {
		t.Fatal(err)
	}
	return s
}
func sample(id uuid.UUID) identity.Tokens {
	return identity.Tokens{ApplicationAccountID: id.String(), SessionPolicy: identity.Persistent, RefreshExpiresAt: time.Now().Add(720 * time.Hour), AccessExpiresAt: time.Now().Add(time.Minute), RefreshToken: identity.NewRefreshKey()}
}

func TestProvisionAndDispose(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	q := dbgen.New(s.pool)
	id := uuid.NewV7()
	makeUser := func(id uuid.UUID, next func() (int32, error)) (user dbgen.User, err error) {
		err = s.locked(ctx, id, true, func(q *dbgen.Queries, _ dbgen.AccountLifecycle) error {
			user, err = provision(ctx, q, id, next)
			return err
		})
		return
	}
	first, err := makeUser(id, randomUID)
	if err != nil || first.Uid < 10000000 || first.Uid > 99999999 || first.DisplayName.Valid || first.MembershipTier != "free" {
		t.Fatal("first login", err)
	}
	if _, err := s.pool.Exec(ctx, "UPDATE users SET membership_tier='plus' WHERE id=$1", id); err != nil {
		t.Fatal(err)
	}
	calls := 0
	other, err := makeUser(uuid.NewV7(), func() (int32, error) {
		calls++
		if calls == 1 {
			return first.Uid, nil
		}
		return randomUID()
	})
	if err != nil || calls != 2 || other.Uid == first.Uid {
		t.Fatal("collision")
	}
	_, err = makeUser(uuid.NewV7(), func() (int32, error) { return 5, nil })
	if err == nil {
		t.Fatal("check constraint must propagate")
	}
	var allocated int32
	abort := errors.New("rollback")
	err = s.locked(ctx, uuid.NewV7(), true, func(q *dbgen.Queries, a dbgen.AccountLifecycle) error {
		user, e := provision(ctx, q, a.ID, randomUID)
		if e != nil {
			return e
		}
		allocated = user.Uid
		return abort
	})
	var exists bool
	if !errors.Is(err, abort) || s.pool.QueryRow(ctx, "SELECT EXISTS(SELECT FROM allocated_uids WHERE uid=$1)", allocated).Scan(&exists) != nil || exists {
		t.Fatal("rollback consumed UID")
	}
	simultaneous := uuid.NewV7()
	var wg sync.WaitGroup
	for range 6 {
		wg.Go(func() {
			if _, e := s.establish(ctx, sample(simultaneous), time.Now().Add(time.Minute), nil); e != nil {
				t.Error(e)
			}
		})
	}
	wg.Wait()
	var users, sessions int
	if e := s.pool.QueryRow(ctx, "SELECT count(DISTINCT u.uid), count(*) FROM users u JOIN user_sessions s ON u.id=s.user_id WHERE u.id=$1", simultaneous).Scan(&users, &sessions); e != nil || users != 1 || sessions != 6 {
		t.Fatal("concurrent provisioning", e)
	}
	set := func(id uuid.UUID, name string) error {
		return s.locked(ctx, id, false, func(q *dbgen.Queries, _ dbgen.AccountLifecycle) error {
			u, e := q.GetUser(ctx, id)
			if e != nil {
				return e
			}
			_, e = rename(ctx, q, u, name)
			return e
		})
	}
	if set(id, "中文 🐾") != nil || set(other.ID, "中文 🐾") != nil {
		t.Fatal("names need not be unique")
	}
	before, _ := q.GetUser(ctx, id)
	if set(id, "中文 🐾") != nil || !errors.Is(set(id, "second"), errCooldown) {
		t.Fatal("cooldown")
	}
	after, _ := q.GetUser(ctx, id)
	if !before.DisplayNameChangedAt.Time.Equal(after.DisplayNameChangedAt.Time) {
		t.Fatal("no-op extended cooldown")
	}
	if _, err = s.pool.Exec(ctx, "UPDATE users SET display_name_changed_at=now()-interval '720 hours' WHERE id=$1", id); err != nil {
		t.Fatal(err)
	}
	results := make(chan error, 2)
	for _, name := range []string{"North", "South"} {
		wg.Go(func() { results <- set(id, name) })
	}
	wg.Wait()
	a, b := <-results, <-results
	if !(a == nil && errors.Is(b, errCooldown) || b == nil && errors.Is(a, errCooldown)) {
		t.Fatal("parallel rename", a, b)
	}
	change := func(state identity.AccountState, revision int64) error {
		return s.apply(ctx, identity.AccountChange{ApplicationAccountID: id.String(), State: state, Revision: revision})
	}
	login := func() error { _, err := s.establish(ctx, sample(id), time.Now().Add(time.Minute), nil); return err }
	if login() != nil || change(identity.AccountDeleting, 2) != nil || !errors.Is(login(), errBlocked) {
		t.Fatal("pause")
	}
	if change(identity.AccountActive, 3) != nil || change(identity.AccountDeleting, 2) != nil || login() != nil {
		t.Fatal("restore or stale update")
	}
	restored, err := q.GetUser(ctx, id)
	if err != nil || restored.Uid != first.Uid || !restored.DisplayName.Valid || restored.MembershipTier != "plus" {
		t.Fatal("restore lost profile")
	}
	if change(identity.AccountDeleted, 4) != nil || change(identity.AccountDeleted, 4) != nil || !errors.Is(login(), errBlocked) {
		t.Fatal("final fence")
	}
	if _, err = q.GetUser(ctx, id); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal("profile retained")
	}
	if n, err := q.ReserveUID(ctx, first.Uid); n != 0 || err != nil {
		t.Fatal("retired number reused")
	}
	if err = s.pool.QueryRow(ctx, "SELECT count(*) FROM user_sessions WHERE user_id=$1", id).Scan(&sessions); err != nil || sessions != 0 {
		t.Fatal("vault retained")
	}
	if o, e := q.GetUser(ctx, other.ID); e != nil || o.DisplayName.String != "中文 🐾" {
		t.Fatal("other user changed")
	}
}

type uncertainRotation struct {
	key     identity.Secret
	started time.Time
	calls   int
}

func (r *uncertainRotation) Refresh(_ context.Context, _ identity.Tokens, k identity.Secret) (identity.Tokens, error) {
	r.calls++
	r.key = k
	return identity.Tokens{}, identity.ErrUncertain
}
func (r *uncertainRotation) RecoverRefresh(_ context.Context, v identity.Tokens, k identity.Secret, started time.Time) (identity.Tokens, error) {
	if r.calls != 1 || k != r.key || !started.Equal(r.started) {
		return identity.Tokens{}, errInvalid
	}
	v.RefreshToken = identity.NewRefreshKey()
	v.RefreshExpiresAt = v.RefreshExpiresAt.Add(time.Second)
	return v, nil
}
func TestRotationRecoveryAndLogoutFence(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	q := dbgen.New(s.pool)
	original := sample(uuid.NewV7())
	handle, e := s.establish(ctx, original, time.Now().Add(time.Minute), nil)
	if e != nil {
		t.Fatal(e)
	}
	row, e := q.GetSession(ctx, digest(handle))
	if e != nil {
		t.Fatal(e)
	}
	v, e := s.decrypt(row)
	if e != nil {
		t.Fatal(e)
	}
	if _, err := s.pool.Exec(ctx, "UPDATE users SET membership_tier='go' WHERE id=$1", row.UserID); err != nil {
		t.Fatal(err)
	}
	stale := row
	r := &uncertainRotation{}
	if _, e := s.rotate(ctx, r, &row, v); !errors.Is(e, identity.ErrUncertain) {
		t.Fatal("lost response", e)
	}
	if _, e := s.rotate(ctx, r, &stale, v); !errors.Is(e, errBusy) {
		t.Fatal("stale generation dispatched")
	}
	// No process-local state survives. Read the intent from a second pool.
	restarted := fixture(t)
	pending, e := dbgen.New(restarted.pool).GetSession(ctx, row.Digest)
	if e != nil {
		t.Fatal(e)
	}
	saved, e := restarted.decrypt(pending)
	if e != nil || saved.Tokens.RefreshToken != original.RefreshToken || saved.Started.IsZero() {
		t.Fatal("missing intent")
	}
	r.started = saved.Started
	rotated, e := restarted.rotate(ctx, r, &pending, saved)
	if e != nil || rotated.RefreshToken == original.RefreshToken || r.calls != 1 {
		t.Fatal("recovery", e)
	}
	if u, err := q.GetUser(ctx, row.UserID); err != nil || u.MembershipTier != "go" {
		t.Fatal("rotation lost membership", err)
	}
	if _, e = q.SignOut(ctx, row.Digest); e != nil {
		t.Fatal(e)
	}
	if e = s.save(ctx, &pending, v, time.Time{}); !errors.Is(e, errBusy) {
		t.Fatal("late save after logout")
	}
	if _, e = q.GetSession(ctx, row.Digest); !errors.Is(e, pgx.ErrNoRows) {
		t.Fatal("logged out vault became readable")
	}
}

func TestReauthenticationStaysOnOriginalAccount(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	q := dbgen.New(s.pool)
	id, other := uuid.NewV7(), uuid.NewV7()
	deadline := time.Now().Add(time.Minute)
	handle, err := s.establish(ctx, sample(id), deadline, nil)
	if err != nil {
		t.Fatal(err)
	}
	source := &loginSource{digest: digest(handle), reauthenticate: true}
	for _, account := range []uuid.UUID{other, id} {
		value := sample(account)
		value.AuthenticatedAt = time.Now()
		if account == id {
			value.AuthenticatedAt = value.AuthenticatedAt.Add(-time.Hour)
		}
		if _, err := s.establish(ctx, value, deadline, source); !errors.Is(err, errBlocked) {
			t.Fatal("accepted a different account or stale continuation")
		}
		if _, err := q.GetSession(ctx, source.digest); err != nil {
			t.Fatal("lost original session")
		}
	}
	if _, err := q.GetUser(ctx, other); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal("wrong account provisioned")
	}
	value := sample(id)
	value.AuthenticatedAt = time.Now()
	if _, err := s.establish(ctx, value, deadline, source); err != nil {
		t.Fatal(err)
	}
	if _, err := q.GetSession(ctx, source.digest); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal("old session survived")
	}
	if _, err := s.establish(ctx, value, deadline, source); !errors.Is(err, errBlocked) {
		t.Fatal("replaced session reused")
	}
}

func TestSingleUseCallback(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	a := s.client.Begin()
	key := s.cache.Key("login", string(a.Transaction.State))
	raw := a.Transaction.RedirectURI + "?error=access_denied&state=" + string(a.Transaction.State)
	store := func() {
		data, err := platform.MarshalJSON(attempt{Transaction: a.Transaction, ReturnTo: "/games"})
		if err != nil || s.cache.Set(ctx, key, s.seal.Seal(nil, nil, data, []byte(key)), time.Minute).Err() != nil {
			t.Fatal("receipt storage")
		}
	}
	store()
	if _, _, e := s.consume(ctx, raw, "wrong"); !errors.Is(e, identity.ErrCallback) {
		t.Fatal("binding")
	}
	results := make(chan error, 2)
	for range 2 {
		go func() { _, _, e := s.consume(ctx, raw, string(a.Binding)); results <- e }()
	}
	x, y := <-results, <-results
	if !(errors.Is(x, identity.ErrCancelled) && errors.Is(y, identity.ErrTransaction) || errors.Is(y, identity.ErrCancelled) && errors.Is(x, identity.ErrTransaction)) {
		t.Fatal("callback did not have a single winner")
	}
	a.Transaction.CreatedAt = time.Now().Add(-5 * time.Minute)
	a.Transaction.ExpiresAt = time.Now()
	store()
	if _, _, e := s.consume(ctx, raw, string(a.Binding)); !errors.Is(e, identity.ErrTransaction) {
		t.Fatal("expired login")
	}
	s.cache.Del(ctx, key)
}

func TestContinuationCallback(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	a := s.continuation.Begin()
	if !strings.HasSuffix(a.Transaction.RedirectURI, CallbackPath+continuationQuery) {
		t.Fatal("continuation callback")
	}
	key := s.cache.Key("login", string(a.Transaction.State))
	raw := a.Transaction.RedirectURI + "&error=access_denied&state=" + string(a.Transaction.State)
	store := func(previous string) {
		data, err := platform.MarshalJSON(attempt{Transaction: a.Transaction, ReturnTo: "/account", ForSession: previous})
		if err != nil || s.cache.Set(ctx, key, s.seal.Seal(nil, nil, data, []byte(key)), time.Minute).Err() != nil {
			t.Fatal("attempt")
		}
	}
	store("")
	if _, _, err := s.consume(ctx, raw, string(a.Binding)); !errors.Is(err, identity.ErrTransaction) {
		t.Fatal("normal login used continuation")
	}
	store("previous")
	if _, _, err := s.consume(ctx, strings.Replace(raw, continuationQuery+"&", "?", 1), string(a.Binding)); err == nil || errors.Is(err, identity.ErrCancelled) {
		t.Fatal("purpose removed")
	}
	if _, receipt, err := s.consume(ctx, raw, string(a.Binding)); !errors.Is(err, identity.ErrCancelled) || receipt.ForSession != "previous" {
		t.Fatal("continuation cancellation", err)
	}
}
