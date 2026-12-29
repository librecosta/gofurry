//go:build integration

package account

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
)

func TestReviewKeepsExportSnapshot(t *testing.T) {
	a := newStorageTest(t)
	item := a.publish(t, "a", "")
	ctx := t.Context()
	q := dbgen.New(a.pool)
	revision := func() int64 {
		var n int64
		if err := a.pool.QueryRow(ctx, "SELECT gallery_version FROM user_storage WHERE user_id=$1", a.id).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	before := revision()
	for _, force := range []bool{false, true, true} {
		if err := q.ReviewRetention(ctx, dbgen.ReviewRetentionParams{Owner: a.id, ForceReview: force}); err != nil {
			t.Fatal(err)
		}
		if revision() != before {
			t.Fatal("empty review invalidated export")
		}
	}
	folder := a.call(t, "POST", folderPath, `{"name":"Nature"}`, 200, "").ID
	changed := func() {
		t.Helper()
		n := revision()
		if n <= before {
			t.Fatal("mutation did not invalidate export")
		}
		before = n
	}
	changed()
	a.call(t, "PATCH", folderPath+"/"+folder, `{"name":"Waves"}`, 200, "")
	changed()
	a.call(t, "PATCH", "/images/"+item.Image, fmt.Sprintf(`{"folder_id":%q}`, folder), 204, "")
	changed()
	a.call(t, "POST", "/images/protection", payload(map[string]any{"protected": true, "image_ids": []string{item.Image}}), 200, "")
	changed()
	pending := a.call(t, "POST", "/uploads", replacement(item, "e", 1400), 200, "")
	a.call(t, "POST", "/uploads/"+pending.Upload+"/complete", receiptBody(pending, nil), 200, "")
	changed()
	a.execStorage(t, "UPDATE users SET membership_tier='go' WHERE id=$1")
	changed()
	a.call(t, "DELETE", "/images/"+item.Image, "", 204, "")
	if revision() <= before {
		t.Fatal("trash left stale snapshot usable")
	}
}

func TestRetirementCommitsFenceBeforeCleanup(t *testing.T) {
	a := newStorageTest(t)
	item := a.publish(t, "b", "")
	pending := a.call(t, "POST", "/uploads", uploadBody("c", 1200, ""), 200, "")
	ctx := t.Context()
	tx, err := a.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SELECT FROM gallery_images WHERE user_id=$1 FOR UPDATE", a.id); err != nil {
		t.Fatal(err)
	}
	change := identity.AccountChange{ApplicationAccountID: a.id.String(), State: identity.AccountDeleted, Revision: 4}
	locked, cancel := context.WithTimeout(ctx, 300*time.Millisecond)
	defer cancel()
	if err = a.apply(locked, change); err == nil {
		t.Fatal("premature ACK")
	}
	if err = tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}
	if err = a.apply(ctx, identity.AccountChange{ApplicationAccountID: a.id.String(), Revision: 3, State: identity.AccountActive}); err != nil {
		t.Fatal(err)
	}
	if _, err = a.establish(ctx, sample(a.id), time.Now().Add(time.Minute), nil); !errors.Is(err, errBlocked) {
		t.Fatal("interrupted disposal reopened account", err)
	}
	a.call(t, "POST", "/uploads/"+pending.Upload+"/complete", receiptBody(pending, nil), 401, "session_inactive")
	results := make(chan error, 2)
	for _, worker := range []*Service{a.Service, fixture(t)} {
		go func() { results <- worker.apply(ctx, change) }()
	}
	for range 2 {
		if err = <-results; !errors.Is(err, errDisposing) {
			t.Fatal(err)
		}
	}
	var count int
	if err = a.pool.QueryRow(ctx, "SELECT count(*) FROM gallery_cleanup WHERE user_id=$1", a.id).Scan(&count); err != nil || count != 2 {
		t.Fatal("pending and confirmed", count, err)
	}
	var queued bool
	if err = a.pool.QueryRow(ctx, "SELECT EXISTS(SELECT FROM gallery_cleanup WHERE user_id=$1 AND content_id=$2)", a.id, item.Content).Scan(&queued); err != nil || !queued {
		t.Fatal("missing content", err)
	}
}

// More than one retirement batch and multiple export pages. Recreate only
// synthetic, confirmed intents in the isolated integration fixture.
func TestRetirementAcrossPages(t *testing.T) {
	a := newStorageTest(t)
	a.publish(t, "a", "")
	ctx := t.Context()
	a.execStorage(t, `WITH seed AS MATERIALIZED (
 SELECT g.user_id,g.original_filename,g.environment,g.issued_at,g.expires_at,g.confirm_before,g.content_id,i.resources,uuidv7() AS cid
 FROM gallery_uploads g JOIN gallery_images i USING(content_id) CROSS JOIN generate_series(1,500)
 WHERE g.user_id=$1)
 INSERT INTO gallery_uploads(id,user_id,image_id,content_id,original_filename,resources,environment,issued_at,expires_at,confirm_before)
 SELECT uuidv7(),user_id,uuidv7(),cid,original_filename,
 jsonb_set(replace(resources::text,content_id::text,cid::text)::jsonb,'{original,sha256}',to_jsonb(encode(sha256(uuid_send(cid)),'hex'))),
 environment,issued_at,expires_at,confirm_before FROM seed`)
	a.execStorage(t, `INSERT INTO gallery_images(id,user_id,content_id,original_filename,resources)
 SELECT image_id,user_id,content_id,original_filename,resources FROM gallery_uploads WHERE user_id=$1 AND state='pending'`)
	a.execStorage(t, `UPDATE gallery_uploads SET state='confirmed' WHERE user_id=$1 AND state='pending'`)
	q := dbgen.New(a.pool)
	page := func(after string) (v struct {
		Revision string `json:"revision"`
		Next     string `json:"next"`
		Items    []any  `json:"items"`
	}) {
		req := map[string]string{"scope": "all"}
		if after != "" {
			req["after"] = after
		}
		raw, err := q.GalleryManifest(ctx, dbgen.GalleryManifestParams{Owner: a.id, Environment: "development", Payload: []byte(payload(req))})
		if err != nil || json.Unmarshal(raw, &v) != nil || len(v.Items) != 100 {
			t.Fatal(err, len(v.Items))
		}
		return
	}
	first := page("")
	if err := q.ReviewRetention(ctx, dbgen.ReviewRetentionParams{Owner: a.id, ForceReview: true}); err != nil {
		t.Fatal(err)
	}
	if first.Next == "" || first.Revision != page(first.Next).Revision {
		t.Fatal("maintenance split the manifest")
	}
	a.call(t, "POST", folderPath, `{"name":"New"}`, 200, "")
	if first.Revision == page(first.Next).Revision {
		t.Fatal("mixed manifest")
	}
	change := identity.AccountChange{ApplicationAccountID: a.id.String(), State: identity.AccountDeleted, Revision: 6}
	for _, want := range []int{1, 0, 0} {
		if e := a.apply(ctx, change); !errors.Is(e, errDisposing) {
			t.Fatal("unexpected ACK", e)
		}
		var left, queued int
		err := a.pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM gallery_images WHERE user_id=$1),
 (SELECT count(*) FROM gallery_cleanup WHERE user_id=$1)`, a.id).Scan(&left, &queued)
		if err != nil || left != want || queued+left != 501 {
			t.Fatal(left, queued, err)
		}
		a.Service = fixture(t)
	}
}

func TestReviewChangesOnlyOnCandidateTransition(t *testing.T) {
	a := newStorageTest(t)
	item := a.publish(t, "a", "")
	a.setUsed(t, 2e9+1)
	a.execStorage(t, "UPDATE storage_overages SET started_at=now()-interval '181 days',review_at=now() WHERE user_id=$1")
	q := dbgen.New(a.pool)
	ctx := t.Context()
	b, err := q.AuditBalance(ctx, a.id)
	if err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := q.ReviewRetention(ctx, dbgen.ReviewRetentionParams{Owner: a.id, ForceReview: true}); err != nil {
			t.Fatal(err)
		}
		next, err := q.AuditBalance(ctx, a.id)
		if err != nil || next.Generation != b.Generation+1 {
			t.Fatal("candidate generation", next.Generation, err)
		}
	}
	if _, err := a.pool.Exec(ctx, "DELETE FROM gallery_images WHERE user_id=$1 AND id=$2", a.id, item.Image); err == nil || !strings.Contains(err.Error(), "Recovery items cannot be purged") {
		t.Fatal("recovery guard", err)
	}
	change := identity.AccountChange{ApplicationAccountID: a.id.String(), State: identity.AccountDeleted, Revision: 3}
	if err := a.apply(ctx, change); !errors.Is(err, errDisposing) {
		t.Fatal("closure blocked", err)
	}
}
