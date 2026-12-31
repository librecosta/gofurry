//go:build integration

package account

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
	"github.com/rs/zerolog"
)

type testObjects struct {
	mu      sync.Mutex
	fail    bool
	removed map[string]int
}

func (o *testObjects) ReadAvatar(_ context.Context, _, _ string) ([]byte, error) {
	return os.ReadFile("../storage/testdata/site-logo.webp")
}

func (o *testObjects) DeleteAvatar(_ context.Context, prefix string) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.fail {
		return errors.New("temporary storage failure")
	}
	o.removed[prefix]++
	return nil
}

func TestAvatarDisposition(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	q := dbgen.New(s.pool)
	objects := &testObjects{removed: map[string]int{}}
	a := &avatars{edgeBase: testMediaEdge(t), signer: avatarSigner{"development", make([]byte, 32)}, publicBase: "https://media.example.org/", store: objects}
	s.avatars = a
	id := uuid.NewV7()
	if _, err := s.establish(ctx, sample(id), time.Now().Add(time.Minute), nil); err != nil {
		t.Fatal(err)
	}
	user := func() dbgen.User {
		u, err := q.GetUser(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		return u
	}
	sql := func(stmt string) {
		if _, err := s.pool.Exec(ctx, stmt, id); err != nil {
			t.Fatal(err)
		}
	}
	sql("UPDATE users SET membership_tier='pro' WHERE id=$1")
	change := func(op avatarAction, rollback bool) (fiber.Map, error) {
		var out fiber.Map
		err := s.locked(ctx, id, false, func(q *dbgen.Queries, _ dbgen.AccountLifecycle) error {
			u, err := q.LockAvatarUser(ctx, id)
			if err != nil {
				return err
			}
			out, err = a.change(ctx, q, u, op, time.Now())
			if rollback && err == nil {
				return errBusy
			}
			return err
		})
		return out, err
	}
	start := func() avatarAction {
		t.Helper()
		r, err := change(avatarAction{}, false)
		if err != nil {
			t.Fatal(err)
		}
		upload := uuid.MustParse(r["upload_id"].(string))
		end := r["confirm_before"].(time.Time).Unix()
		return avatarAction{id: upload, receipt: a.signer.sign("avatar-complete", upload, user().Uid, end-900, end)}
	}
	check := func(op avatarAction, want error) {
		if _, err := change(op, false); !errors.Is(err, want) {
			t.Fatalf("got %v, expected %v", err, want)
		}
	}
	if a.urls(user().AvatarPrefix) != nil {
		t.Fatal("unexpected avatar")
	}
	for range 3 {
		if e := s.admitAvatar(ctx, id); e != nil {
			t.Fatal(e)
		}
	}
	if !errors.Is(s.admitAvatar(ctx, id), errAvatarLimit) {
		t.Fatal("upload rate")
	}
	old, current := start(), start()
	check(old, errAvatarStale)
	other := uuid.NewV7()
	if _, err := s.establish(ctx, sample(other), time.Now().Add(time.Minute), nil); err != nil {
		t.Fatal(err)
	}
	if err := s.locked(ctx, other, false, func(q *dbgen.Queries, _ dbgen.AccountLifecycle) error {
		u, err := q.LockAvatarUser(ctx, other)
		if err != nil {
			return err
		}
		_, err = a.change(ctx, q, u, current, time.Now())
		return err
	}); !errors.Is(err, errAvatarProof) {
		t.Fatal("foreign receipt", err)
	}
	bad := current
	bad.receipt += "!"
	check(bad, errAvatarProof)
	if _, err := change(current, true); !errors.Is(err, errBusy) || user().AvatarChanges != 0 {
		t.Fatal("rollback")
	}
	done := make(chan error, 2)
	for range 2 {
		go func() { _, err := change(current, false); done <- err }()
	}
	for range 2 {
		if err := <-done; err != nil {
			t.Fatal(err)
		}
	}
	first := user()
	if first.MembershipTier != "pro" || first.AvatarChanges != 1 || !first.AvatarPrefix.Valid {
		t.Fatal("duplicate debit")
	}
	// A cleanup claim cannot take a referenced prefix or an unexpired grant.
	if err := q.QueueAvatar(ctx, id); err != nil {
		t.Fatal(err)
	}
	sql("UPDATE avatar_uploads SET confirm_before=now(),next_attempt=now() WHERE object_prefix=(SELECT avatar_prefix FROM users WHERE id=$1)")
	if rows, err := q.ClaimAvatars(ctx); err != nil || len(rows) != 0 {
		t.Fatal("claimed live version", err)
	}
	sql("DELETE FROM avatar_uploads WHERE object_prefix=(SELECT avatar_prefix FROM users WHERE id=$1)")
	sql("UPDATE users SET avatar_changes=19 WHERE id=$1")
	replacement := start()
	check(replacement, nil)
	check(replacement, nil)
	check(current, errAvatarStale)
	if user().AvatarChanges != 20 {
		t.Fatal("success quota")
	}
	check(avatarAction{}, errAvatarLimit)
	remove := avatarAction{remove: true}
	check(remove, nil)
	check(remove, nil)
	check(replacement, errAvatarStale)
	if user().AvatarPrefix.Valid || user().AvatarChanges != 20 {
		t.Fatal("removal quota")
	}
	sql("UPDATE users SET avatar_day=avatar_day-1 WHERE id=$1")
	check(start(), nil)
	original := user()
	if original.AvatarChanges != 1 {
		t.Fatal("UTC day rollover")
	}
	pending := start()
	if _, e := q.ReserveUID(ctx, 1); e != nil {
		t.Fatal(e)
	}
	sql("UPDATE users SET uid=1 WHERE id=$1")

	check(pending, errAvatarProof)
	if !strings.Contains(a.urls(user().AvatarPrefix).(fiber.Map)["large"].(string), original.AvatarPrefix.String) {
		t.Fatal("renumbered URL")
	}
	check(start(), nil)
	if !strings.HasPrefix(user().AvatarPrefix.String, "1/avatar/") {
		t.Fatal("new prefix")
	}
	present := user().AvatarPrefix
	abandoned := start()
	state := func(revision int64, state identity.AccountState) error {
		return s.apply(ctx, identity.AccountChange{ApplicationAccountID: id.String(), Revision: revision, State: state})
	}
	if state(2, identity.AccountDeleting) != nil || state(3, identity.AccountActive) != nil || user().AvatarPrefix != present {
		t.Fatal("recovery")
	}
	check(abandoned, errAvatarStale)
	check(start(), nil)
	_ = start()
	for range 2 {
		if !errors.Is(state(4, identity.AccountDeleted), errDisposing) {
			t.Fatal("premature ACK")
		}
	}
	if _, e := q.GetUser(ctx, id); !errors.Is(e, pgx.ErrNoRows) {
		t.Fatal("profile survived")
	}
	sql("UPDATE account_lifecycle SET retired_at=now()-interval '1 hour' WHERE id=$1")
	if err := q.ReleaseFences(ctx); err != nil {
		t.Fatal(err)
	}
	fresh := fixture(t)
	fresh.avatars = a
	clean := func() {
		if e := fresh.cleanAvatars(ctx, zerolog.Nop()); e != nil {
			t.Fatal(e)
		}
	}
	clean()
	if len(objects.removed) != 0 {
		t.Fatal("live upload grant deleted")
	}
	sql("UPDATE avatar_uploads SET confirm_before=now()-interval '1 minute',next_attempt=now() WHERE user_id=$1")
	objects.fail = true
	clean()
	if !errors.Is(state(4, identity.AccountDeleted), errDisposing) {
		t.Fatal("ACK on storage error")
	}
	objects.fail = false
	sql("UPDATE avatar_uploads SET next_attempt=now() WHERE user_id=$1")
	clean()
	if objects.removed[original.AvatarPrefix.String] != 1 || !errors.Is(state(4, identity.AccountDeleted), errDisposing) {
		t.Fatal("missing late-write fence")
	}
	sql("UPDATE avatar_uploads SET confirm_before=now()-interval '6 minutes',next_attempt=now() WHERE user_id=$1")
	clean()
	if objects.removed[original.AvatarPrefix.String] != 2 || state(4, identity.AccountDeleted) != nil {
		t.Fatal("final sweep")
	}
	if pending, e := q.AvatarWorkExists(ctx, id); pending || e != nil {
		t.Fatal("residual work")
	}
	s.cache.Close()
	if !errors.Is(s.admitAvatar(ctx, id), errAvatarUnavailable) {
		t.Fatal("Valkey error")
	}
}

func TestAvatarProductClosure(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	q := dbgen.New(s.pool)
	id := uuid.NewV7()
	if _, err := s.establish(ctx, sample(id), time.Now().Add(time.Minute), nil); err != nil {
		t.Fatal(err)
	}
	objects := &testObjects{removed: map[string]int{}}
	s.avatars = &avatars{edgeBase: testMediaEdge(t), store: objects}
	prefix := "12000000/avatar/" + uuid.NewV7().String() + "/"
	if _, err := s.pool.Exec(ctx, "UPDATE users SET avatar_prefix=$2 WHERE id=$1", id, prefix); err != nil {
		t.Fatal(err)
	}
	if _, err := q.SetClosure(ctx, dbgen.SetClosureParams{ID: id, Requested: true}); err != nil {
		t.Fatal(err)
	}
	calls := 0
	closeAccount := func(context.Context, string) error {
		calls++
		return nil
	}
	if err := s.closeDue(ctx, id, closeAccount); err != nil || calls != 0 {
		t.Fatal("premature close", err)
	}
	if u, err := q.GetUser(ctx, id); err != nil || u.AvatarPrefix.String != prefix {
		t.Fatal("lost avatar during grace", err)
	}
	exec := func(sql string) {
		t.Helper()
		if _, err := s.pool.Exec(ctx, sql, id); err != nil {
			t.Fatal(err)
		}
	}
	exec("UPDATE account_lifecycle SET close_at=now() WHERE id=$1")
	if err := s.closeDue(ctx, id, closeAccount); err != nil || calls != 0 {
		t.Fatal("closed before deleting objects", err)
	}
	exec("UPDATE avatar_uploads SET confirm_before=now()-interval '6 minutes',next_attempt=now() WHERE user_id=$1")
	if err := s.cleanAvatars(ctx, zerolog.Nop()); err != nil || objects.removed[prefix] != 1 {
		t.Fatal("missing cleanup", err)
	}
	exec("UPDATE account_lifecycle SET retry_at=now() WHERE id=$1")
	if err := s.closeDue(ctx, id, closeAccount); err != nil || calls != 1 {
		t.Fatal("failed to close after cleanup", err)
	}
}

func testMediaEdge(t *testing.T) string {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.Header.Get("Authorization"), "avatar-read-staged") {
			w.Header().Set("Content-Type", "image/webp")
			http.ServeFile(w, r, "../storage/testdata/site-logo.webp")
			return
		}
		w.WriteHeader(204)
	}))
	t.Cleanup(server.Close)
	return server.URL
}
