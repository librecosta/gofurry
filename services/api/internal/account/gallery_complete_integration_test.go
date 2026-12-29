//go:build integration

package account

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"strings"
	"testing"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallery"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	identity "github.com/librecosta/identity-go"
	"github.com/rs/zerolog"
)

func receiptBody(r intentResult, change func(map[string]string)) string {
	receipts := map[string]string{}
	for name, token := range r.Tokens {
		parts := strings.Split(token, ".")
		parts[1] = "gallery-complete"
		parts[14] = fmt.Sprint(r.Before.Unix())
		receipts[name] = platform.SignUpload(make([]byte, 32), strings.Join(parts[:len(parts)-1], "."))
	}
	if change != nil {
		change(receipts)
	}
	raw, _ := json.Marshal(map[string]any{"receipts": receipts})
	return string(raw)
}

func TestGalleryComplete(t *testing.T) {
	a := newStorageTest(t)
	r := a.call(t, "POST", "/uploads", uploadBody("a", 300, ""), 200, "")
	path := "/uploads/" + r.Upload + "/complete"
	body := receiptBody(r, nil)
	other := a
	other.handle = galleryLogin(t, a.Service, uuid.NewV7())
	other.call(t, "POST", path, body, 404, "upload_not_found")
	a.call(t, "POST", path, receiptBody(r, func(m map[string]string) { delete(m, "preview") }), 400, "invalid_request")
	for _, change := range []func(map[string]string){
		func(m map[string]string) { m["thumbnail"] = m["preview"] },
		func(m map[string]string) { m["preview"] = r.Tokens["preview"] },
		func(m map[string]string) { m["original"] += "x" },
	} {
		a.call(t, "POST", path, receiptBody(r, change), 400, "invalid_receipt")
	}
	for i, v := range map[int]string{2: "production", 5: uuid.NewV7().String(), 9: "301", 10: "2999", 12: strings.Repeat("b", 64), 14: "1999999999"} {
		a.call(t, "POST", path, receiptBody(r, func(m map[string]string) {
			parts := strings.Split(m["original"], ".")
			parts[i] = v
			m["original"] = platform.SignUpload(make([]byte, 32), strings.Join(parts[:15], "."))
		}), 400, "invalid_receipt")
	}
	u := gallery.NewUploader(&platform.GalleryConfig{Environment: "development", SigningKey: strings.Repeat("A", 43)})
	a.app.Post("/rollback/:id", a.Private, a.WithUser(func(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID) (any, error) {
		if _, e := u.Complete(c, ctx, q, id); e != nil {
			return nil, e
		}
		return nil, errors.New("forced rollback")
	}))
	a.call(t, "POST", "/rollback/"+r.Upload, body, 503, "account_unavailable")
	a.space(t, 2_000_000_000, 0, 300)
	if r := a.call(t, "GET", "/storage", "", 200, ""); r.UploadedBytes != 0 || r.UploadedFiles != 0 || r.PendingBytes != 300 || r.PendingFiles != 1 {
		t.Fatal("uncommitted weekly charge")
	}
	ch := make(chan intentResult, 2)
	for range 2 {
		go func() { ch <- a.send(t, "POST", path, body) }()
	}
	for range 2 {
		got := <-ch
		if got.Code != 200 || got.State != "confirmed" || got.Image != r.Image {
			t.Fatal("confirmation", got.Code, got.Error.Message)
		}
	}
	a.space(t, 2_000_000_000, 300, 0)
	a.call(t, "POST", path, body, 200, "")
	a.space(t, 2_000_000_000, 300, 0)
	expired := a.expiredFixture(t, "b")
	a.call(t, "POST", "/uploads/"+expired+"/complete", body, 409, "upload_inactive")
	var reserved int64
	if err := a.pool.QueryRow(t.Context(), "SELECT reserved_bytes FROM user_storage WHERE user_id=$1", a.id).Scan(&reserved); err != nil || reserved != 0 {
		t.Fatal("expired grant still reserved", err)
	}
	cancelled := a.call(t, "POST", "/uploads", uploadBody("c", 1, ""), 200, "")
	a.call(t, "DELETE", "/uploads/"+cancelled.Upload, "", 204, "")
	a.call(t, "POST", "/uploads/"+cancelled.Upload+"/complete", receiptBody(cancelled, nil), 409, "upload_inactive")
}

type galleryFail struct{ fail bool }

func (f *galleryFail) DeleteGallery(context.Context, uuid.UUID, uuid.UUID, string) error {
	if f.fail {
		return errors.New("partial failure")
	}
	return nil
}

func TestGalleryCleanup(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	r := a.call(t, "POST", "/uploads", uploadBody("a", 300, ""), 200, "")
	a.call(t, "POST", "/uploads/"+r.Upload+"/complete", receiptBody(r, nil), 200, "")
	a.call(t, "POST", "/uploads", uploadBody("b", 1, ""), 200, "")
	item := identity.AccountChange{ApplicationAccountID: a.id.String(), Revision: 1, State: identity.AccountDeleted}
	store := &galleryFail{true}
	a.ConfigureGallery("development", store)
	for i := range 3 {
		if !errors.Is(a.apply(ctx, item), errDisposing) {
			t.Fatal("early ACK")
		}
		tag, e := a.pool.Exec(ctx, "UPDATE gallery_cleanup SET next_attempt=now()-interval '1 week' WHERE user_id=$1 AND swept=$2", a.id, i == 2)
		if e != nil || tag.RowsAffected() != 2 {
			t.Fatal("lost cleanup", i, e)
		}
		a.advanceSweep(t)
		if e = a.cleanGallery(ctx, zerolog.Nop()); e != nil {
			t.Fatal(e)
		}
		store.fail = false
	}
	if err := a.apply(ctx, item); err != nil {
		t.Fatal(err)
	}
}

func TestGalleryCancelledGrantsCount(t *testing.T) {
	a := newStorageTest(t)
	for range 60 {
		r := a.call(t, "POST", "/uploads", uploadBody("a", 1, ""), 200, "")
		a.call(t, "DELETE", "/uploads/"+r.Upload, "", 204, "")
	}
	a.call(t, "POST", "/uploads", uploadBody("a", 1, ""), 429, "upload_rate_limit")
	a.space(t, 2_000_000_000, 0, 0)
}

func TestGalleryGrantLimits(t *testing.T) {
	a := newStorageTest(t)
	for i := range 8 {
		a.call(t, "POST", "/uploads", uploadBody(fmt.Sprint(i), 1, ""), 200, "")
	}
	a.call(t, "POST", "/uploads", uploadBody("8", 1, ""), 429, "upload_rate_limit")
	a.space(t, 2_000_000_000, 0, 8)
	for i := 9; i < galleryRequestsPerMinute; i++ {
		a.call(t, "POST", "/uploads", "{}", 400, "invalid_image_metadata")
	}
	a.call(t, "POST", "/uploads", "{}", 429, "upload_rate_limit")
}
