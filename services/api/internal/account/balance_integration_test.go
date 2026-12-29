//go:build integration

package account

import (
	"context"
	"strings"
	"testing"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallerycheck"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

func TestReconcileOriginalsAndReservations(t *testing.T) {
	a := newStorageTest(t)
	first := a.publish(t, "a", "")
	check := func(want string, expect *string) gallerycheck.Balance {
		t.Helper()
		b := gallerycheck.CheckBalance(t.Context(), a.pool, a.id, expect)
		if b.Status != want || b.WeekUsed != 1200 || b.WeekFiles != 1 || b.WeekHistory != "not_reconstructable" {
			t.Fatalf("%s: %+v", want, b)
		}
		return b
	}
	check("ok", nil)
	for _, amount := range []int64{1201, 1199, 2e9 + 1} {
		a.setUsed(t, amount)
		b := check("drift", nil)
		if b.Used != amount || b.Expected != 1200 || b.Preview == "" || check("drift", nil).Preview != b.Preview {
			t.Fatal("read-only sentinel", b)
		}
		check("repaired", &b.Preview)
		check("ok", &b.Preview)
	}
	var repairs int
	if err := a.pool.QueryRow(t.Context(), "SELECT count(*) FROM storage_repairs WHERE owner=$1", a.id).Scan(&repairs); err != nil || repairs != 3 {
		t.Fatal(repairs, err)
	}
	a.execStorage(t, "UPDATE user_storage SET reserved_bytes=reserved_bytes+1 WHERE user_id=$1")
	old := check("drift", nil)
	upload := a.call(t, "POST", "/uploads", replacement(first, "b", 1400), 200, "")
	check("changed", &old.Preview)
	b := check("drift", nil)
	if b.ExpectedReserved != 200 || b.WeekPending != 1400 || b.WeekPendingFiles != 1 {
		t.Fatal(b)
	}
	check("repaired", &b.Preview)
	a.call(t, "DELETE", "/uploads/"+upload.Upload, "", 204, "")
	check("ok", nil)
	a.call(t, "POST", "/images/protection", payload(map[string]any{"protected": true, "image_ids": []string{first.Image}}), 200, "")
	trash := a.call(t, "POST", lifecycle, payload(map[string]any{"action": "trash", "image_ids": []string{first.Image}}), 200, "")
	if b := check("ok", nil); b.Trash != 1200 || b.Protected != 1200 || b.Active != 0 {
		t.Fatal(b)
	}
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "restore", "trash_id": trash.Trash, "image_ids": []string{first.Image}}), 200, "")
	if b := check("ok", nil); b.Trash != 0 || b.Active != 1 {
		t.Fatal(b)
	}
	a.execStorage(t, "UPDATE account_lifecycle SET state='deleting' WHERE id=$1")
	if b := gallerycheck.CheckBalance(t.Context(), a.pool, a.id, nil); b.Status != "changed" || b.Preview != "" {
		t.Fatal(b)
	}
}

type probe struct {
	head func(string) storage.Observation
	keys []string
}

func (p probe) CheckGallery(_ context.Context, k string) storage.Observation { return p.head(k) }
func (p probe) ListGallery(_ context.Context, _ string, _ string, _ int32) storage.Listing {
	return storage.Listing{Keys: p.keys}
}

func TestGalleryObjectChecks(t *testing.T) {
	a := newStorageTest(t)
	first := a.publish(t, "a", "")
	second := a.call(t, "POST", "/uploads", uploadBody("b", 2300, ""), 200, "")
	ctx := t.Context()
	q := dbgen.New(a.pool)
	var keys []string
	if err := a.pool.QueryRow(ctx, "SELECT array_agg(coalesce(i.resources,u.resources)->'original'->>'key' ORDER BY state) FROM gallery_uploads u LEFT JOIN gallery_images i USING(content_id) WHERE u.user_id=$1", a.id).Scan(&keys); err != nil {
		t.Fatal(err)
	}
	keys = append(keys, strings.Replace(keys[0], first.Content, uuid.NewV7().String(), 1))
	p := probe{keys: keys}
	scanner := gallerycheck.Objects{Rate: 1000, Env: "development", Queries: q, Store: p}
	list := func(want string) {
		t.Helper()
		rows, _ := scanner.Reverse(ctx, a.id, "", 10)
		if len(rows) != 3 || rows[0].Status != "confirmed" || rows[1].Status != want || rows[2].Status != "unreferenced" {
			t.Fatal(rows)
		}
	}
	list("reserved")
	a.call(t, "DELETE", "/uploads/"+second.Upload, "", 204, "")
	list("cleanup")
	input := dbgen.AuditObjectsParams{Owner: a.id, Amount: 10}
	scanner.Store = probe{head: func(k string) storage.Observation { return storage.Observation{Status: "not_found"} }}
	rows, _ := scanner.Forward(ctx, input)
	if len(rows) != 3 || scanner.Heads != 3 || scanner.Lists != 5 {
		t.Fatal(rows, scanner.Heads, scanner.Lists)
	}
	for _, row := range rows {
		if row.Status != "missing" {
			t.Fatal(row)
		}
	}
	a.space(t, 2e9, 1200, 0)
	scanner.Store = probe{head: func(k string) storage.Observation {
		if strings.Contains(k, "original.") {
			a.call(t, "DELETE", "/images/"+first.Image, "", 204, "")
		}
		return storage.Observation{Status: "timeout"}
	}}
	rows, _ = scanner.Forward(ctx, input)
	if len(rows) != 3 || rows[0].Status != "changed" {
		t.Fatal(rows)
	}
	a.space(t, 2e9, 1200, 0)
}

func TestOverdueStillReservesUntilExpiry(t *testing.T) {
	a := newStorageTest(t)
	a.expiredFixture(t, "d")
	check := func(reserved, overdue int64) {
		t.Helper()
		b := gallerycheck.CheckBalance(t.Context(), a.pool, a.id, nil)
		if b.Status != "ok" || b.Reserved != reserved || b.Overdue != overdue {
			t.Fatal(b)
		}
	}
	check(1000, 1)
	if err := dbgen.New(a.pool).ExpireGalleryUploads(t.Context(), a.id); err != nil {
		t.Fatal(err)
	}
	check(0, 0)
	a.execStorage(t, "UPDATE user_storage SET reserved_bytes=1000 WHERE user_id=$1")
	b := gallerycheck.CheckBalance(t.Context(), a.pool, a.id, nil)
	if b.Status != "drift" || b.ExpectedReserved != 0 {
		t.Fatal(b)
	}
}

func TestGalleryRecheckAfterReplacement(t *testing.T) {
	a := newStorageTest(t)
	item := a.publish(t, "a", "")
	pending := a.call(t, "POST", "/uploads", replacement(item, "c", 1300), 200, "")
	scanner := gallerycheck.Objects{Queries: dbgen.New(a.pool), Rate: 500, Env: "development", Store: probe{head: func(k string) storage.Observation {
		if strings.Contains(k, "original.") {
			a.call(t, "POST", "/uploads/"+pending.Upload+"/complete", receiptBody(pending, nil), 200, "")
		}
		return storage.Observation{Status: "not_found"}
	}}}
	rows, _ := scanner.Forward(t.Context(), dbgen.AuditObjectsParams{Owner: a.id, Amount: 1})
	if len(rows) != 3 {
		t.Fatal(rows)
	}
	for _, row := range rows {
		if row.Status != "changed" {
			t.Fatal(row)
		}
	}
	a.space(t, 2e9, 1300, 0)
}
