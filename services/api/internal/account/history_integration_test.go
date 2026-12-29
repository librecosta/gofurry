//go:build integration

package account

import (
	"errors"
	"fmt"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func TestShareHistoryDeadlines(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	q := dbgen.New(a.pool)
	first := a.publish(t, "a", "")
	const options = `"options":{"title":"Coast","download":"view","strip":true,"nsfw":false}`
	create := func() intentResult {
		return a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"create","kind":"image","images":[%q],%s}`, first.Image, options), 200, "")
	}
	act := func(l intentResult, op string, code int, msg string) intentResult {
		return a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":%q,"id":%q,"version":%d,%s}`, op, l.ID, l.Version, options), code, msg)
	}
	expire := func(l intentResult, hours int) {
		a.execStorage(t, "UPDATE gallery_shares SET expires=now()-make_interval(hours=>$3) WHERE owner=$1 AND id=$2", uuid.MustParse(l.ID), hours)
	}
	maintain := func() {
		for range 2 {
			if err := q.MaintainShareHistory(ctx); err != nil {
				t.Fatal(err)
			}
		}
	}
	check := func(l intentResult, links, items int) {
		t.Helper()
		var count, members int
		if e := a.pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM gallery_shares WHERE id=$1),
   (SELECT count(*) FROM share_items WHERE link=$1)`, uuid.MustParse(l.ID)).Scan(&count, &members); e != nil || count != links || members != items {
			t.Fatal(count, members, e)
		}
	}
	live := create()
	act(live, "forget", 409, "gallery_changed")
	paused := act(create(), "pause", 200, "")
	act(paused, "forget", 409, "gallery_changed")
	expire(paused, 2159)
	paused = act(paused, "edit", 200, "")
	if gate, e := q.ShareGate(ctx, dbgen.ShareGateParams{Slug: paused.Slug, Operation: "page", Env: "development"}); e != nil || gate.Phase != "paused" || gate.Expires.Valid {
		t.Fatal("resumed without consent", e)
	}
	expired := create()
	expire(expired, 2160)
	act(expired, "edit", 409, "share_expiry")
	maintain()
	check(expired, 1, 0)
	if _, e := q.ShareGate(ctx, dbgen.ShareGateParams{Slug: expired.Slug, Operation: "page", Env: "development"}); !errors.Is(e, pgx.ErrNoRows) {
		t.Fatal("expired grant", e)
	}
	expire(expired, 4320)
	maintain()
	check(expired, 0, 0)
	early := create()
	expire(early, 1)
	act(early, "forget", 200, "")
	act(early, "edit", 409, "gallery_changed")
	if _, e := q.ShareGate(ctx, dbgen.ShareGateParams{Slug: early.Slug, Operation: "page", Env: "development"}); !errors.Is(e, pgx.ErrNoRows) {
		t.Fatal(e)
	}
	maintain()
	check(early, 0, 0)
	revoked := act(create(), "revoke", 200, "")
	a.execStorage(t, `UPDATE gallery_shares SET created_at=now()-interval '5 years',updated_at=now()-interval '1 year' WHERE owner=$1 AND phase='revoked'`)
	maintain()
	check(revoked, 1, 1)
	a.execStorage(t, `UPDATE gallery_shares SET revoked_at=now()-interval '720 hours',history_due=now() WHERE owner=$1 AND phase='revoked'`)
	maintain()
	check(revoked, 1, 0)
	var ok bool
	if err := a.pool.QueryRow(ctx, `SELECT history_count=1 AND compacted_at IS NOT NULL AND slug IS NULL
 AND history_due=revoked_at+interval '4320 hours' FROM gallery_shares WHERE id=$1`, uuid.MustParse(revoked.ID)).Scan(&ok); err != nil || !ok {
		t.Fatal("summary", err)
	}
	a.execStorage(t, `UPDATE gallery_shares SET revoked_at=now()-interval '4320 hours',history_due=now() WHERE owner=$1 AND phase='revoked'`)
	maintain()
	check(revoked, 0, 0)
	check(paused, 1, 1)
	check(live, 1, 1)
	a.space(t, 2e9, 1200, 0)
}

func TestUploadProofAndHistory(t *testing.T) {
	a := newStorageTest(t)
	item := a.publish(t, "a", "")
	var ok bool
	err := a.pool.QueryRow(t.Context(), `SELECT NOT (u.resources ? 'preview') AND gallery_proven(u.resources,i.resources)
 AND NOT gallery_proven(u.resources,i.resources-'thumbnail') AND u.original_bytes=i.original_bytes
 AND u.original_sha256=i.original_sha256 FROM gallery_uploads u JOIN gallery_images i USING(content_id)
 WHERE u.user_id=$1`, a.id).Scan(&ok)
	if err != nil || !ok {
		t.Fatal(err)
	}
	if _, err := a.pool.Exec(t.Context(), `UPDATE gallery_uploads SET resources=resources-'manifest_sha256' WHERE user_id=$1`, a.id); err == nil {
		t.Fatal("mutable proof")
	}
	full := a.call(t, "GET", "/uploads/"+item.Upload, "", 200, "")
	if len(full.Resources) != 3 || full.Content != item.Content {
		t.Fatal("missing confirmed manifest")
	}
}

// Advance only the shared scheduling lease. Tests advance each object's
// own deadline separately and still have to complete both passes.
func (a storageTest) advanceSweep(t *testing.T) {
	t.Helper()
	if _, err := a.pool.Exec(t.Context(), "UPDATE gallery_sweeps SET running_until=now()-interval '1 minute' WHERE environment='development'"); err != nil {
		t.Fatal(err)
	}
}
