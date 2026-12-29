//go:build integration

package account

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallery"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/rs/zerolog"
)

func replacement(base intentResult, h string, n int64) string {
	return strings.Replace(uploadBody(h, n, ""), `"source_url":"https://example.org/image"`, fmt.Sprintf(`"replace_image_id":%q,"expected_content_id":%q`, base.Image, base.Content), 1)
}

func TestGalleryReplacement(t *testing.T) {
	a := newStorageTest(t)
	base := a.call(t, "POST", "/uploads", strings.Replace(uploadBody("a", 1200, ""), "{", `{"taken_at":"2019-12-02T01:00:00Z",`, 1), 200, "")
	a.call(t, "POST", "/uploads/"+base.Upload+"/complete", receiptBody(base, nil), 200, "")
	other := a.publish(t, "b", "")
	if a.call(t, "POST", "/uploads", replacement(base, "a", 1200), 200, "").State != "unchanged" {
		t.Fatal("same bytes")
	}
	if a.call(t, "POST", "/uploads", replacement(base, "b", 1200), 200, "").Image != other.Image {
		t.Fatal("duplicate")
	}
	folder := a.call(t, "POST", folderPath, `{"name":"New"}`, 200, "").ID
	p := fmt.Sprintf(`{"image_ids":[%q],"protected":true}`, base.Image)
	a.call(t, "POST", "/images/protection", p, 200, "")
	path := "/images/" + base.Image
	ch := make(chan intentResult, 2)
	for _, h := range []string{"c", "d"} {
		go func() { ch <- a.send(t, "POST", "/uploads", replacement(base, h, 2000)) }()
	}
	g, busy := <-ch, <-ch
	if g.Code != 200 {
		g, busy = busy, g
	}
	if g.Image != base.Image || g.Content == base.Content || busy.Error.Message != "upload_in_progress" {
		t.Fatal(g.Code, busy.Code)
	}
	a.space(t, 2e9, 2400, 800)
	a.call(t, "PATCH", path, fmt.Sprintf(`{"folder_id":%q,"author_name":"River","source_url":"https://example.com/new"}`, folder), 200, "")
	check := func(content string) {
		t.Helper()
		r := a.call(t, "GET", "/images?protected=true", "", 200, "")
		if len(r.Images) != 1 {
			t.Fatal("lost protection")
		}
		row := r.Images[0]
		if row.ID != base.Image || row.Content != content || row.Folder == nil || *row.Folder != folder || row.Author != "River" || row.Source != "https://example.com/new" || !strings.Contains(row.Thumbnail.URL, content) {
			t.Fatal("inconsistent version")
		}
	}
	check(base.Content)
	u := gallery.NewUploader(&platform.GalleryConfig{Environment: "development", SigningKey: strings.Repeat("A", 43)})
	a.app.Post("/rollback/:id", a.Private, a.WithUser(func(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID) (any, error) {
		if _, e := u.Complete(c, ctx, q, id); e != nil {
			return nil, e
		}
		return nil, errors.New("rollback")
	}))
	a.call(t, "POST", "/rollback/"+g.Upload, receiptBody(g, nil), 503, "account_unavailable")
	check(base.Content)
	a.space(t, 2e9, 2400, 800)
	for range 2 {
		a.call(t, "POST", "/uploads/"+g.Upload+"/complete", receiptBody(g, nil), 200, "")
	}
	check(g.Content)
	var cleared bool
	if err := a.pool.QueryRow(t.Context(), "SELECT taken_at IS NULL AND NOT camera_local FROM gallery_images WHERE id=$1", uuid.MustParse(g.Image)).Scan(&cleared); err != nil || !cleared {
		t.Fatal("old capture time survived replacement", err)
	}
	a.call(t, "GET", path+"/access?variant=original&content_id="+base.Content, "", 409, "gallery_changed")
	r := a.call(t, "GET", "/storage?summary=true", "", 200, "")
	if r.ProtectedBytes != 2000 || r.Used != 3200 || r.Reserved != 0 || r.UploadedBytes != 4400 || r.UploadedFiles != 3 {
		t.Fatal("incorrect accounting", r.Used, r.UploadedBytes)
	}
	var jobs int
	if err := a.pool.QueryRow(t.Context(), "SELECT count(*) FROM gallery_cleanup WHERE content_id=$1", uuid.MustParse(base.Content)).Scan(&jobs); err != nil || jobs != 1 {
		t.Fatal("cleanup", err)
	}
	a.call(t, "POST", "/uploads", replacement(base, "e", 100), 409, "gallery_changed")
	a.setUsed(t, 2e9+500)
	shrink := a.call(t, "POST", "/uploads", replacement(g, "e", 500), 200, "")
	a.call(t, "POST", "/uploads/"+shrink.Upload+"/complete", receiptBody(shrink, nil), 200, "")
	a.space(t, 2e9, 2e9-1000, 0)
	next := a.call(t, "POST", "/uploads", replacement(shrink, "f", 501), 200, "")
	a.call(t, "DELETE", path, "", 204, "")
	a.call(t, "POST", "/uploads/"+next.Upload+"/complete", receiptBody(next, nil), 409, "upload_inactive")
	a.space(t, 2e9, 2e9-1000, 0)
	a.emptyTrash(t)
	a.space(t, 2e9, 2e9-1500, 0)
}

func TestGalleryCaptureOrder(t *testing.T) {
	a := newStorageTest(t)
	fallback := a.publish(t, "a", "")
	var ids []string
	for i, h := range []string{"b", "c", "d"} {
		body := strings.Replace(uploadBody(h, 500, ""), "{", fmt.Sprintf(`{"taken_at":"200%d-10-10T20:10:00+08:00",`, i/2), 1)
		g := a.call(t, "POST", "/uploads", body, 200, "")
		a.call(t, "POST", "/uploads/"+g.Upload+"/complete", receiptBody(g, nil), 200, "")
		ids = append(ids, g.Image)
	}
	ids = append(ids, fallback.Image)
	for _, order := range []string{"taken_asc", "taken_desc"} {
		cursor := ""
		for i := range ids {
			j := i
			if order == "taken_desc" {
				j = len(ids) - i - 1
			}
			r := a.call(t, "GET", "/images?sort="+order+"&limit=1"+cursor, "", 200, "")
			if len(r.Images) != 1 || r.Images[0].ID != ids[j] {
				t.Fatalf("bad cursor %s %d", order, i)
			}
			cursor = "&cursor=" + r.Next
			r = a.call(t, "GET", fmt.Sprintf("/images?sort=%s&page=%d&limit=1", order, i+1), "", 200, "")
			if len(r.Images) != 1 || r.Images[0].ID != ids[j] {
				t.Fatal("page")
			}
		}
	}
}

func TestGalleryMotionAndRetirement(t *testing.T) {
	a := newStorageTest(t)
	original := a.publish(t, "a", "")
	body := strings.Replace(replacement(original, "b", 900), `"mime":"image/jpeg"`, `"mime":"image/gif","animation":{"frames":2,"duration_ms":200,"loops":0}`, 1)
	g := a.call(t, "POST", "/uploads", body, 200, "")
	if !strings.Contains(g.Tokens["original"], ".2,200,0.") {
		t.Fatal("missing bound motion")
	}
	path := "/uploads/" + g.Upload + "/complete"
	a.call(t, "POST", path, receiptBody(g, func(m map[string]string) { m["original"] = strings.Replace(m["original"], ".2,200,0.", ".3,200,0.", 1) }), 400, "invalid_receipt")
	a.call(t, "POST", path, receiptBody(g, nil), 200, "")
	res := a.call(t, "GET", "/images?mime=image%2Fgif", "", 200, "")
	if len(res.Images) != 1 || res.Images[0].Content != g.Content {
		t.Fatal("missing updated MIME")
	}
	download := a.call(t, "GET", "/images/"+g.Image+"/access?variant=original&disposition=download&content_id="+g.Content, "", 200, "")
	if !strings.Contains(download.URL, g.Content) {
		t.Fatal("stale download")
	}
	a.execStorage(t, `UPDATE gallery_cleanup SET next_attempt=now()-interval '1 week' WHERE user_id=$1`)
	store := &recordedDeletes{}
	a.ConfigureGallery("development", store)
	a.advanceSweep(t)
	if err := a.cleanGallery(t.Context(), zerolog.Nop()); err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(store.ids, uuid.MustParse(original.Content)) || slices.Contains(store.ids, uuid.MustParse(g.Content)) {
		t.Fatal("wrong content swept")
	}
}

func TestGalleryReplacementDowngrade(t *testing.T) {
	a := newStorageTest(t)
	base := a.publish(t, "a", "")
	a.execStorage(t, "UPDATE users SET membership_tier='go' WHERE id=$1")
	a.setUsed(t, 2e9)
	g := a.call(t, "POST", "/uploads", replacement(base, "b", 1201), 200, "")
	a.space(t, 15e9, 2e9, 1)
	a.execStorage(t, "UPDATE users SET membership_tier='free' WHERE id=$1")
	a.call(t, "POST", "/uploads/"+g.Upload+"/complete", receiptBody(g, nil), 409, "storage_limit")
	a.space(t, 2e9, 2e9, 0)
	a.call(t, "GET", "/images/"+base.Image+"/access?variant=original&content_id="+base.Content, "", 200, "")
}
