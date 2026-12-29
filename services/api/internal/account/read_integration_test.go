//go:build integration

package account

import (
	"context"
	"errors"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
)

func TestReadSnapshotFences(t *testing.T) {
	for _, tc := range []struct {
		name, change string
		want         error
	}{
		{"stable", "", nil},
		{"logout", "UPDATE user_sessions SET revoke_at=now() WHERE user_id=$1", errBusy},
		{"rotation", "UPDATE user_sessions SET generation=generation+1 WHERE user_id=$1", errBusy},
		{"expired", "UPDATE user_sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1", errBusy},
		{"closing", "UPDATE account_lifecycle SET close_at=now()+interval '1 day' WHERE id=$1", errBlocked},
		{"deleting", "UPDATE account_lifecycle SET state='deleting' WHERE id=$1", errBlocked},
		{"gallery changed", "UPDATE user_storage SET gallery_version=gallery_version+1 WHERE user_id=$1", errNeedsLock},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a := newStorageTest(t)
			ctx := t.Context()
			q := dbgen.New(a.pool)
			session, err := q.GetSession(ctx, digest(a.handle))
			if err != nil {
				t.Fatal(err)
			}
			a.week(t, 0, 0)
			err = a.readSnapshot(ctx, readResources, session, time.Now().Add(time.Minute), func(r *dbgen.Queries, l dbgen.AccountLifecycle) error {
				// A concurrent writer must be able to take both locks immediately.
				return pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
					if _, err := tx.Exec(ctx, "SELECT a.id FROM account_lifecycle a JOIN user_sessions s ON s.user_id=a.id WHERE a.id=$1 FOR UPDATE OF a,s NOWAIT", l.ID); err != nil {
						return err
					}
					if tc.change != "" {
						tag, err := tx.Exec(ctx, tc.change, l.ID)
						if err != nil {
							return err
						}
						if tag.RowsAffected() != 1 {
							t.Fatal("missing fence")
						}
					}
					return nil
				})
			})
			if !errors.Is(err, tc.want) {
				t.Fatalf("got %v, want %v", err, tc.want)
			}
			if tc.change == "" {
				now, e := q.GetSession(ctx, session.Digest)
				if e != nil || now.Generation != session.Generation || now.ExpiresAt != session.ExpiresAt {
					t.Fatal("read changed idle deadline or generation", e)
				}
			}
		})
	}
}

func TestConcurrentSnapshotCancellation(t *testing.T) {
	a := newStorageTest(t)
	s, err := dbgen.New(a.pool).GetSession(t.Context(), digest(a.handle))
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for range 24 {
		wg.Go(func() {
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			err := a.readSnapshot(ctx, readResources, s, time.Now().Add(time.Minute), func(q *dbgen.Queries, _ dbgen.AccountLifecycle) error {
				cancel()
				_, err := q.GetUser(ctx, a.id)
				return err
			})
			if err == nil {
				t.Error("cancelled snapshot released result")
			}
		})
	}
	wg.Wait()
	// A cancelled query may cause pgx to retire the connection asynchronously.
	// Verify all slots can actually be acquired together again.
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	func() {
		for range a.pool.Config().MaxConns {
			conn, err := a.pool.Acquire(ctx)
			if err != nil {
				t.Fatal(err)
			}
			defer conn.Release()
		}
	}()
	a.call(t, "GET", "/images", "", 200, "")
}

func TestAlbumBoundarySurvivesRemoval(t *testing.T) {
	a := newStorageTest(t)
	ids := []string{a.publish(t, "a", "").Image, a.publish(t, "b", "").Image, a.publish(t, "c", "").Image}
	slices.Sort(ids)
	album := uuid.NewV7()
	a.execStorage(t, "INSERT INTO gallery_albums(owner,id,name,rank) VALUES ($1,$2,'Test',1)", album)
	a.execStorage(t, "INSERT INTO album_members(owner,album,image,rank) SELECT $1,$2,id,7 FROM gallery_images WHERE user_id=$1", album)
	path := "/images?limit=1&include_stats=true&album=" + album.String()
	cursor := ""
	for j, id := range ids {
		r := a.call(t, "GET", path+cursor, "", 200, "")
		if r.TotalCount == nil || *r.TotalCount != int64(len(ids)-j) || len(r.Images) != 1 || r.Images[0].ID != id || (r.Next == "") != (j == len(ids)-1) {
			t.Fatal("unstable album boundary", j)
		}
		cursor = "&cursor=" + r.Next
		a.execStorage(t, "DELETE FROM album_members WHERE owner=$1 AND album=$2 AND image=$3", album, uuid.MustParse(id))
	}
}

func TestUploadReadSettlesOnlyDue(t *testing.T) {
	a := newStorageTest(t)
	live := a.call(t, "POST", "/uploads", uploadBody("b", 33, ""), 200, "")
	expired := a.expiredFixture(t, "a")
	a.space(t, 2_000_000_000, 0, 33)
	if a.call(t, "GET", "/uploads/"+expired, "", 200, "").State != "expired" || a.call(t, "GET", "/uploads/"+live.Upload, "", 200, "").State != "pending" {
		t.Fatal("incorrect upload state")
	}
}

func TestGalleryPlanIsTransactionLocal(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	c, err := s.pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Release()
	settings := func() string {
		var v string
		if err := c.QueryRow(ctx, "SHOW plan_cache_mode").Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	original := settings()
	for _, abort := range []bool{true, false} {
		tx, err := c.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
		if err != nil {
			t.Fatal(err)
		}
		if err = dbgen.New(tx).PlanGallerySearch(ctx); err != nil {
			t.Fatal(err)
		}
		if settings() != "force_custom_plan" {
			t.Fatal("search settings not applied")
		}
		if abort {
			err = tx.Rollback(ctx)
		} else {
			err = tx.Commit(ctx)
		}
		if err != nil || settings() != original {
			t.Fatal("search settings leaked", err)
		}
	}
}

func TestPendingUploadHistory(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := tx.Rollback(ctx); err != nil {
			t.Error(err)
		}
	}()
	raw, err := os.ReadFile("../../migrations/202612310008_gallery_pending.sql")
	if err != nil {
		t.Fatal(err)
	}
	up, _, _ := strings.Cut(string(raw), "-- +goose Down")
	// Shadow the table and both old index names. Roll back the fixture and DDL.
	_, err = tx.Exec(ctx, `CREATE TEMP TABLE gallery_uploads (
 user_id uuid NOT NULL,image_id uuid NOT NULL, original_sha256 text NOT NULL,
 state text NOT NULL,issued_at timestamptz NOT NULL,confirm_before timestamptz NOT NULL);
 CREATE UNIQUE INDEX gallery_upload_pending ON gallery_uploads(user_id,original_sha256) WHERE state='pending';
 CREATE INDEX gallery_upload_due ON gallery_uploads(confirm_before,user_id) WHERE state='pending';
 CREATE UNIQUE INDEX gallery_upload_target ON gallery_uploads(image_id) WHERE state='pending';
 INSERT INTO gallery_uploads SELECT uuidv7(),uuidv7(),i::text,'pending',now()-interval '2 days',now()-interval '1 day' FROM generate_series(1,2000) i;
 UPDATE gallery_uploads SET state='confirmed';`+up)
	if err != nil {
		t.Fatal(err)
	}
	q := dbgen.New(tx)
	owner := uuid.NewV7()
	for j := range 2 {
		ids, err := q.GalleryExpiryOwners(ctx)
		if err != nil || len(ids) != j || j == 1 && ids[0] != owner {
			t.Fatalf("due owners %v: %v", ids, err)
		}
		busy, err := q.GalleryUploadPending(ctx, dbgen.GalleryUploadPendingParams{UserID: owner, OriginalSha256: "first"})
		if err != nil || busy != (j == 1) {
			t.Fatal("pending hash", err)
		}
		if j == 0 {
			_, err = tx.Exec(ctx, `INSERT INTO gallery_uploads VALUES ($1,uuidv7(),'first','pending',now(),now()-interval '1 minute'),
 ($1,uuidv7(),'next','pending',now(),now()+interval '1 hour')`, owner)
			if err != nil {
				t.Fatal(err)
			}
		}
	}
	if _, err = tx.Exec(ctx, `INSERT INTO gallery_uploads VALUES ($1,uuidv7(),'first','pending',now(),now())`, owner); err == nil {
		t.Fatal("pending uniqueness lost")
	}
}

type slideRotation struct{ uncertainRotation }

func (r *slideRotation) Refresh(_ context.Context, v identity.Tokens, _ identity.Secret) (identity.Tokens, error) {
	r.calls++
	v.RefreshExpiresAt = time.Now().UTC().Truncate(time.Microsecond).Add(30 * 24 * time.Hour)
	v.AccessExpiresAt = time.Now().Add(time.Hour)
	return v, nil
}

func TestReadRenewalGeneration(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	tokens := sample(a.id)
	tokens.AccessExpiresAt = time.Now().Add(4 * time.Second)
	tokens.RefreshExpiresAt = time.Now().Add(time.Minute)
	h, err := a.establish(ctx, tokens, time.Now().Add(time.Minute), nil)
	if err != nil {
		t.Fatal(err)
	}
	q := dbgen.New(a.pool)
	row, err := q.GetSession(ctx, digest(h))
	if err != nil {
		t.Fatal(err)
	}
	stale := row
	v, err := a.decrypt(row)
	if err != nil {
		t.Fatal(err)
	}
	issuer := &slideRotation{}
	fresh, err := a.rotate(ctx, issuer, &row, v)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = a.rotate(ctx, issuer, &stale, v); !errors.Is(err, errBusy) || issuer.calls != 1 {
		t.Fatal("stale renewal", err)
	}
	current, err := q.GetSession(ctx, digest(h))
	if err != nil || !fresh.RefreshExpiresAt.After(tokens.RefreshExpiresAt) || !current.ExpiresAt.Time.Equal(fresh.RefreshExpiresAt) {
		t.Fatal("wrong idle deadline", err)
	}
	if _, err = q.SignOut(ctx, current.Digest); err != nil {
		t.Fatal(err)
	}
	if err = a.save(ctx, &current, v, time.Time{}); !errors.Is(err, errBusy) {
		t.Fatal("revoked session restored")
	}
}
