//go:build integration

package account

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallery"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	identity "github.com/librecosta/identity-go"
)

type storageTest struct {
	*Service
	app    *fiber.App
	id     uuid.UUID
	handle string
}

func newStorageTest(t *testing.T) storageTest {
	t.Helper()
	s, app := galleryFixture(t)
	u := gallery.NewUploader(&platform.GalleryConfig{Environment: "development", SigningKey: strings.Repeat("A", 43)})
	u.ShareDelivery(nil, "fixture")
	app.Post("/api/v1/gallery/albums", s.Private, s.WithUser(u.Collections))
	app.Post("/api/v1/gallery/shares", s.Private, s.WithUser(u.Collections))
	app.Get("/api/v1/gallery/storage", s.Private, s.WithUploadRead(u.Storage))
	app.Post("/api/v1/gallery/uploads", s.Private, s.WithGalleryStart(u.Start))
	app.Post("/api/v1/gallery/uploads/:id/complete", s.Private, s.WithGalleryChange(u.Complete))
	app.Get("/api/v1/gallery/uploads/:id", s.Private, s.WithUploadRead(gallery.Intent))
	app.Delete("/api/v1/gallery/uploads/:id", s.Private, s.WithUser(gallery.Cancel))
	app.Get("/api/v1/gallery/tags", s.Private, s.WithRead(gallery.Tags))
	app.Post("/api/v1/gallery/tags", s.Private, s.WithGalleryChange(gallery.Tags))
	app.Patch("/api/v1/gallery/tags/:id", s.Private, s.WithGalleryChange(gallery.Tags))
	app.Delete("/api/v1/gallery/tags/:id", s.Private, s.WithGalleryChange(gallery.Tags))
	app.Post("/api/v1/gallery/images/thumbnails", s.Private, s.WithRead(u.Thumbnails))
	app.Get("/api/v1/gallery/images/options", s.Private, s.WithRead(u.Options))
	app.Post("/api/v1/gallery/images/protection", s.Private, s.WithGalleryChange(u.Protect))
	app.Post("/api/v1/gallery/images/lifecycle", s.Private, s.WithUser(u.Lifecycle))
	app.Post("/api/v1/gallery/images/manifest", s.Private, s.WithUser(u.Manifest))
	app.Post("/api/v1/gallery/images/batch", s.Private, s.WithGalleryChange(u.Batch))
	app.Get("/api/v1/gallery/images", s.Private, s.WithRead(u.Images))
	app.Get("/api/v1/gallery/images/:id/access", s.Private, s.WithRead(u.Image))
	app.Patch("/api/v1/gallery/images/:id", s.Private, s.WithGalleryChange(u.Image))
	app.Delete("/api/v1/gallery/images/:id", s.Private, s.WithGalleryChange(u.Image))
	id := uuid.NewV7()
	return storageTest{s, app, id, galleryLogin(t, s, id)}
}

type spaceResult struct {
	Limit     int64 `json:"limit_bytes"`
	Used      int64 `json:"used_bytes"`
	Reserved  int64 `json:"reserved_bytes"`
	Available int64 `json:"available_bytes"`
}

type intentResult struct {
	Albums []struct {
		ID string `json:"id"`
	} `json:"albums"`
	Slug       string `json:"slug"`
	Version    int64  `json:"version"`
	Thumbnails map[string]struct {
		URL string `json:"url"`
	} `json:"thumbnails"`
	Marker   string `json:"next"`
	Snapshot string `json:"snapshot"`
	Trash    string `json:"trash_id"`
	Location string `json:"location"`
	Count    int    `json:"count"`
	Items    []struct {
		ID      string     `json:"id"`
		Content string     `json:"content_id"`
		Name    string     `json:"name"`
		Pending *time.Time `json:"pending_since"`
		Path    []struct {
			Name string `json:"name"`
		} `json:"path"`
	} `json:"items"`
	TrashBytes int64 `json:"trash_bytes"`
	PlanCount  int64 `json:"plan_count"`
	PlanBytes  int64 `json:"plan_bytes"`

	Content        string                        `json:"content_id"`
	ProtectedBytes int64                         `json:"protected_bytes"`
	ProtectedFiles int64                         `json:"protected_files"`
	WeekBytes      int64                         `json:"weekly_bytes"`
	WeekFiles      int64                         `json:"weekly_files"`
	UploadedBytes  int64                         `json:"uploaded_bytes"`
	UploadedFiles  int64                         `json:"uploaded_files"`
	PendingBytes   int64                         `json:"pending_bytes"`
	PendingFiles   int64                         `json:"pending_files"`
	NextReset      time.Time                     `json:"next_reset"`
	OverSince      *time.Time                    `json:"over_since"`
	TotalCount     *int64                        `json:"total_count"`
	TotalBytes     *int64                        `json:"total_bytes"`
	FolderCount    int64                         `json:"folder_count"`
	TagCount       int64                         `json:"tag_count"`
	Usage          []dbgen.GalleryFolderUsageRow `json:"usage"`
	Name           string                        `json:"name"`
	Tags           []struct {
		ID string `json:"id"`
	} `json:"tags"`
	Values []string      `json:"values"`
	Images []imageResult `json:"images"`
	Next   string        `json:"next_cursor"`
	URL    string        `json:"url"`
	spaceResult
	Code      int               `json:"-"`
	ID        string            `json:"id"`
	Upload    string            `json:"upload_id"`
	Image     string            `json:"image_id"`
	Folder    *string           `json:"folder_id"`
	Source    *string           `json:"source_url"`
	State     string            `json:"status"`
	Tokens    map[string]string `json:"upload_tokens"`
	Resources map[string]struct {
		Key   string `json:"key"`
		Bytes int64  `json:"bytes"`
	} `json:"resources"`
	Expires time.Time   `json:"expires_at"`
	Before  time.Time   `json:"confirm_before"`
	Storage spaceResult `json:"storage"`
	Error   struct {
		Message string `json:"message"`
	} `json:"error"`
}

func (a storageTest) send(t *testing.T, method, path, body string) intentResult {
	t.Helper()
	if path == "/shares" || path == "/albums" || strings.HasPrefix(path, "/tags") || strings.HasPrefix(path, "/images") || strings.HasPrefix(path, "/storage") || strings.HasPrefix(path, "/uploads") {
		path = "/api/v1/gallery" + path
	}
	req := httptest.NewRequest(method, a.origin+path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", a.origin)
	if a.handle != "" {
		req.Header.Set("Cookie", "__Host-"+sessionCookie+"="+a.handle)
		req.Header.Set("X-GoFurry-Session", sessionTag(digest(a.handle)))
	}
	res, e := a.app.Test(req, fiber.TestConfig{Timeout: 5 * time.Second})
	if e != nil {
		t.Error(e)
		return intentResult{}
	}
	defer res.Body.Close()
	var out intentResult
	raw, e := io.ReadAll(res.Body)
	if e != nil || res.Header.Get("Cache-Control") != "private, no-store" || res.StatusCode != 204 && json.Unmarshal(raw, &out) != nil {
		t.Error("invalid response", path, res.StatusCode, e)
	}
	out.Code = res.StatusCode
	return out
}

func (a storageTest) call(t *testing.T, method, path, body string, status int, code string) intentResult {
	t.Helper()
	out := a.send(t, method, path, body)
	if out.Code != status || out.Error.Message != code {
		t.Fatalf("%s %s: want %d %s, got %d %s", method, path, status, code, out.Code, out.Error.Message)
	}
	return out
}

func (a storageTest) space(t *testing.T, limit, used, reserved int64) {
	t.Helper()
	got := a.call(t, "GET", "/storage", "", 200, "").spaceResult
	want := spaceResult{limit, used, reserved, max(0, limit-used-reserved)}
	if got != want {
		t.Fatalf("got %+v want %+v", got, want)
	}
}

func uploadBody(hash string, size int64, folder string) string {
	target := "null"
	if folder != "" {
		target = fmt.Sprintf("%q", folder)
	}
	return fmt.Sprintf(`{"folder_id":%s,"original_filename":"山.jpg","source_url":"https://example.org/image",
 "original":{"mime":"image/jpeg","bytes":%d,"width":3000,"height":2000,"sha256":"%s"},
 "thumbnail":{"mime":"image/webp","bytes":30000,"width":480,"height":320,"sha256":"%s"},
 "preview":{"mime":"image/webp","bytes":100000,"width":1920,"height":1280,"sha256":"%s"}}`, target, size, strings.Repeat(hash, 64), strings.Repeat("e", 64), strings.Repeat("f", 64))
}

func TestGalleryUploadAPI(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	a.space(t, 2_000_000_000, 0, 0)
	a.app.Post("/disabled", a.Private, a.WithUser(gallery.NewUploader(nil).Start))
	a.call(t, "POST", "/disabled", uploadBody("a", 1000, ""), 503, "gallery_upload_unavailable")
	var exists bool
	if err := a.pool.QueryRow(ctx, "SELECT EXISTS(SELECT FROM user_storage WHERE user_id=$1)", a.id).Scan(&exists); err != nil || exists {
		t.Fatal("eager allocation", err)
	}
	other := a
	other.id = uuid.NewV7()
	other.handle = galleryLogin(t, a.Service, other.id)
	guest := a
	guest.handle = ""
	guest.call(t, "GET", "/storage", "", 401, "sign_in_required")
	body := uploadBody("a", 50000000, "")
	for _, tc := range []struct {
		origin, tag string
		status      int
	}{{"https://other.example.org", sessionTag(digest(a.handle)), 403}, {a.origin, "wrong", 409}} {
		req := httptest.NewRequest("POST", a.origin+"/api/v1/gallery/uploads", strings.NewReader(body))
		req.Header.Set("Origin", tc.origin)
		req.Header.Set("X-GoFurry-Session", tc.tag)
		req.Header.Set("Cookie", "__Host-"+sessionCookie+"="+a.handle)
		res, e := a.app.Test(req)
		if e != nil || res.StatusCode != tc.status {
			t.Fatal("preconditions", e)
		}
		res.Body.Close()
	}
	foreign := other.call(t, "POST", folderPath, `{"name":"Foreign"}`, 200, "").ID
	a.call(t, "POST", "/uploads", uploadBody("a", 1, foreign), 404, "folder_not_found")
	for _, bad := range []string{strings.Replace(body, "{", `{"user_id":null,`, 1), strings.Replace(body, `"original":{`, `"original":{"key":"x",`, 1)} {
		a.call(t, "POST", "/uploads", bad, 400, "invalid_request")
	}
	a.call(t, "POST", "/uploads", uploadBody("a", -10, ""), 400, "invalid_image_metadata")
	a.call(t, "POST", "/uploads", uploadBody("a", 1<<62, ""), 400, "invalid_image_metadata")
	a.space(t, 2_000_000_000, 0, 0)
	r := a.call(t, "POST", "/uploads", body, 200, "")
	if r.State != "pending" || r.Image == "" || r.Upload == "" || r.Storage.Reserved != 50000000 || r.Content == r.Image || r.Content == "" || r.Storage.Available != 1_950_000_000 || len(r.Tokens) != 3 ||
		r.Before.Sub(r.Expires) != 15*time.Minute {
		t.Fatal("invalid reservation response")
	}
	path := "/uploads/" + r.Upload
	info := a.call(t, "GET", path, "", 200, "")
	if info.Folder != nil || info.Source == nil || *info.Source != "https://example.org/image" || len(info.Tokens) != 0 || info.State != "pending" || !info.Before.Equal(r.Before) {
		t.Fatal("intent details")
	}
	for v, file := range map[string]string{"original": "original.jpg", "thumbnail": "thumbnail.webp", "preview": "preview.webp"} {
		if info.Resources[v].Key != "gallery/"+a.id.String()+"/"+r.Content+"/"+file || !strings.HasPrefix(r.Tokens[v], "v1.gallery-upload.development.") {
			t.Fatal("invalid resource", v)
		}
	}
	if e := a.pool.QueryRow(ctx, "SELECT EXISTS(SELECT FROM gallery_images WHERE user_id=$1)", a.id).Scan(&exists); e != nil || exists {
		t.Fatal("visible before confirmation", e)
	}
	other.call(t, "GET", path, "", 404, "upload_not_found")
	other.call(t, "DELETE", path, "", 404, "upload_not_found")
	other.call(t, "POST", "/uploads", body, 200, "")
	a.call(t, "POST", "/uploads", body, 409, "upload_in_progress")
	a.setUsed(t, 1_900_000_000)
	a.call(t, "POST", "/uploads", uploadBody("b", 50000000, ""), 200, "")
	a.space(t, 2_000_000_000, 1_900_000_000, 100000000)
	a.call(t, "POST", "/uploads", uploadBody("c", 1, ""), 409, "storage_limit")
	if _, err := a.pool.Exec(ctx, "UPDATE gallery_uploads SET state='confirmed' WHERE id=$1", uuid.MustParse(r.Upload)); err == nil {
		t.Fatal("missing image accepted")
	}
	for range 2 {
		a.call(t, "DELETE", path, "", 204, "")
	}
	if got := a.call(t, "GET", path, "", 200, ""); got.State != "cancelled" || len(got.Resources) != 3 || !got.Expires.Equal(r.Expires) {
		t.Fatal("cleanup evidence lost")
	}
	if _, err := a.pool.Exec(ctx, "UPDATE gallery_uploads SET state='expired' WHERE id=$1", uuid.MustParse(r.Upload)); err == nil {
		t.Fatal("terminal mutation")
	}
	a.space(t, 2_000_000_000, 1_900_000_000, 50000000)
	other.space(t, 2_000_000_000, 0, 50000000)
}

func TestConcurrentGalleryReservations(t *testing.T) {
	a := newStorageTest(t)
	b := a
	b.handle = galleryLogin(t, a.Service, a.id)
	race := func(x, y, conflict string) intentResult {
		t.Helper()
		ch := make(chan intentResult, 2)
		go func() { ch <- a.send(t, "POST", "/uploads", x) }()
		go func() { ch <- b.send(t, "POST", "/uploads", y) }()
		one, two := <-ch, <-ch
		if one.Code != 200 {
			one, two = two, one
		}
		if one.Code != 200 || two.Code != 409 || two.Error.Message != conflict {
			t.Fatalf("race %d/%d %s", one.Code, two.Code, two.Error.Message)
		}
		return one
	}
	body := uploadBody("a", 50000000, "")
	race(body, body, "upload_in_progress")
	a.space(t, 2_000_000_000, 0, 50000000)
	a.setUsed(t, 1_900_000_000)
	race(uploadBody("b", 40000000, ""), uploadBody("c", 40000000, ""), "storage_limit")
	a.space(t, 2_000_000_000, 1_900_000_000, 90000000)
	// A failure after both the insert and its accounting trigger must roll back both.
	u := gallery.NewUploader(&platform.GalleryConfig{Environment: "development", SigningKey: strings.Repeat("A", 43)})
	a.app.Post("/rollback", a.Private, a.WithUser(func(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID) (any, error) {
		if _, e := u.Start(c, ctx, q, id); e != nil {
			return nil, e
		}
		return nil, errors.New("forced rollback")
	}))
	a.call(t, "POST", "/rollback", uploadBody("d", 1000, ""), 503, "account_unavailable")
	a.space(t, 2_000_000_000, 1_900_000_000, 90000000)
	a.call(t, "POST", "/uploads", uploadBody("d", 1000, ""), 200, "")
}

// Seed a past issuance directly in the disposable database. The API never
// accepts client timestamps, changes deadlines or renews grants.
func (a storageTest) expiredFixture(t *testing.T, hash string) string {
	t.Helper()
	ctx := t.Context()
	body := uploadBody(hash, 1000, "")
	first := a.call(t, "POST", "/uploads", body, 200, "")
	a.call(t, "DELETE", "/uploads/"+first.Upload, "", 204, "")
	q := dbgen.New(a.pool)
	old, err := q.GetGalleryUpload(ctx, dbgen.GetGalleryUploadParams{UserID: a.id, ID: uuid.MustParse(first.Upload)})
	if err != nil {
		t.Fatal(err)
	}
	id, image := uuid.NewV7(), uuid.NewV7()
	params := dbgen.StartGalleryUploadParams{
		ID: id, ContentID: image, ImageID: uuid.NewV7(), UserID: a.id, Environment: "development", OriginalFilename: old.OriginalFilename,
		Resources: []byte(strings.ReplaceAll(string(old.Resources), old.ContentID.String(), image.String())),
		IssuedAt:  timestamp(old.IssuedAt.Time.Add(-time.Hour)), ExpiresAt: timestamp(old.ExpiresAt.Time.Add(-time.Hour)),
		ConfirmBefore: timestamp(old.ConfirmBefore.Time.Add(-time.Hour)),
	}
	if err = q.StartGalleryUpload(ctx, params); err != nil {
		t.Fatal(err)
	}
	return id.String()
}

func TestGalleryExpiryAndUnderflow(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	id := a.expiredFixture(t, "a")
	fresh := a.call(t, "POST", "/uploads", uploadBody("a", 1000, ""), 200, "")
	if fresh.Upload == id || fresh.Storage.Reserved != 1000 {
		t.Fatal("expired reservation not replaced")
	}
	if a.call(t, "GET", "/uploads/"+id, "", 200, "").State != "expired" {
		t.Fatal("expiry")
	}
	a.call(t, "DELETE", "/uploads/"+id, "", 204, "")
	id = a.expiredFixture(t, "b")
	for range 2 {
		if e := a.expireGallery(ctx); e != nil {
			t.Fatal(e)
		}
	}
	var state string
	if e := a.pool.QueryRow(ctx, "SELECT state FROM gallery_uploads WHERE id=$1", uuid.MustParse(id)).Scan(&state); e != nil || state != "expired" {
		t.Fatal(state, e)
	}
	a.space(t, 2_000_000_000, 0, 1000)
	for _, bad := range []string{"used_bytes=-1", "reserved_bytes=-1", "used_bytes=9223372036854775807"} {
		if _, err := a.pool.Exec(ctx, "UPDATE user_storage SET "+bad+" WHERE user_id=$1", a.id); err == nil {
			t.Fatal("invalid counter", bad)
		}
	}
	// Simulate a damaged counter. Cancellation must fail without losing its pending row.
	if _, err := a.pool.Exec(ctx, "UPDATE user_storage SET reserved_bytes=0 WHERE user_id=$1", a.id); err != nil {
		t.Fatal(err)
	}
	a.call(t, "DELETE", "/uploads/"+fresh.Upload, "", 503, "account_unavailable")
	if a.call(t, "GET", "/uploads/"+fresh.Upload, "", 200, "").State != "pending" {
		t.Fatal("lost intent")
	}
	if _, err := a.pool.Exec(ctx, "UPDATE user_storage SET reserved_bytes=1000 WHERE user_id=$1", a.id); err != nil {
		t.Fatal(err)
	}
	a.call(t, "DELETE", "/uploads/"+fresh.Upload, "", 204, "")
	a.space(t, 2_000_000_000, 0, 0)
}

func TestGalleryFolderDisposition(t *testing.T) {
	a := newStorageTest(t)
	root := a.call(t, "POST", folderPath, `{"name":"Album"}`, 200, "").ID
	child := a.call(t, "POST", folderPath, fmt.Sprintf(`{"name":"Child","parent_id":%q}`, root), 200, "").ID
	a.call(t, "POST", "/uploads", uploadBody("a", 120, root), 200, "")
	nested := a.call(t, "POST", "/uploads", uploadBody("b", 340, child), 200, "")
	a.call(t, "POST", "/uploads", uploadBody("c", 560, ""), 200, "")
	path := "/uploads/" + nested.Upload
	key := a.call(t, "GET", path, "", 200, "").Resources["original"].Key
	a.call(t, "PATCH", folderPath+"/"+root, `{"name":"Renamed"}`, 200, "")
	a.call(t, "DELETE", folderPath+"/"+root, "", 204, "")
	a.space(t, 2_000_000_000, 0, 560)
	got := a.call(t, "GET", path, "", 200, "")
	if got.State != "cancelled" || got.Folder == nil || *got.Folder != child || got.Resources["original"].Key != key {
		t.Fatal("subtree destination or manifest lost")
	}
	a.call(t, "POST", path+"/complete", receiptBody(nested, nil), 409, "upload_inactive")
	a.call(t, "DELETE", path, "", 204, "")
	a.space(t, 2_000_000_000, 0, 560)
}

// Exercise the database trigger independently of the receipt verifier.
func (a storageTest) seedImage(t *testing.T, r intentResult) {
	t.Helper()
	ctx := t.Context()
	err := pgx.BeginFunc(ctx, a.pool, func(tx pgx.Tx) error {
		id := uuid.MustParse(r.Upload)
		_, err := tx.Exec(ctx, `INSERT INTO gallery_images(id,content_id,user_id,folder_id,original_filename,source_url,resources)
 SELECT image_id,content_id,user_id,folder_id,original_filename,source_url,resources FROM gallery_uploads WHERE id=$1`, id)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, "UPDATE gallery_uploads SET state='confirmed' WHERE id=$1", id)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestGalleryImageOwnershipAndDowngrade(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	q := dbgen.New(a.pool)
	other := a
	other.id = uuid.NewV7()
	other.handle = galleryLogin(t, a.Service, other.id)
	folder := a.call(t, "POST", folderPath, `{"name":"Private"}`, 200, "").ID
	tier := func(value string) {
		if _, e := a.pool.Exec(ctx, "UPDATE users SET membership_tier=$2 WHERE id=$1", a.id, value); e != nil {
			t.Fatal(e)
		}
	}
	tier("go")
	first := a.call(t, "POST", "/uploads", uploadBody("a", 50000000, folder), 200, "")
	a.seedImage(t, first)
	a.space(t, 15_000_000_000, 50000000, 0)
	if _, e := a.pool.Exec(ctx, `INSERT INTO gallery_images(id,content_id,user_id,original_filename,resources)
 SELECT uuidv7(),uuidv7(),user_id,original_filename,resources FROM gallery_images WHERE id=$1`, uuid.MustParse(first.Image)); e == nil {
		t.Fatal("duplicate hash accepted")
	}
	body := uploadBody("a", 50000000, "")
	second := other.call(t, "POST", "/uploads", body, 200, "")
	other.seedImage(t, second)
	if _, e := a.pool.Exec(ctx, "UPDATE gallery_images SET folder_id=$1 WHERE id=$2", uuid.MustParse(folder), uuid.MustParse(second.Image)); e == nil {
		t.Fatal("foreign image parent accepted")
	}
	sameFolder := a.call(t, "POST", "/uploads", uploadBody("e", 10, folder), 200, "")
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "trash", "folder_ids": []string{folder}, "snapshot": "obsolete"}), 409, "gallery_changed")
	// The failed folder delete must roll back the subtree cancellation as well.
	if a.call(t, "GET", "/uploads/"+sameFolder.Upload, "", 200, "").State != "pending" {
		t.Fatal("failed delete cancelled a pending upload")
	}
	a.call(t, "DELETE", "/uploads/"+sameFolder.Upload, "", 204, "")
	a.call(t, "DELETE", "/uploads/"+first.Upload, "", 409, "upload_confirmed")
	a.seedImage(t, a.call(t, "POST", "/uploads", uploadBody("b", 50000000, ""), 200, ""))
	a.setUsed(t, 2_000_000_001)
	last := a.call(t, "POST", "/uploads", uploadBody("c", 1, ""), 200, "")
	tier("free")
	a.space(t, 2_000_000_000, 2_000_000_001, 1)
	a.call(t, "POST", "/uploads", uploadBody("d", 1, ""), 409, "storage_limit")
	a.call(t, "POST", "/uploads/"+last.Upload+"/complete", receiptBody(last, nil), 409, "storage_limit")
	if a.call(t, "GET", "/uploads/"+last.Upload, "", 200, "").State != "cancelled" {
		t.Fatal("reservation retained after downgrade")
	}
	a.space(t, 2_000_000_000, 2_000_000_001, 0)
	a.call(t, "POST", "/uploads", uploadBody("d", 1, ""), 409, "storage_limit")
	dupe := a.call(t, "POST", "/uploads", strings.Replace(body, "example.org", "example.net", 1), 200, "")
	if dupe.State != "duplicate" || dupe.Image != first.Image || dupe.Folder == nil || *dupe.Folder != folder || dupe.Upload != "" {
		t.Fatal("duplicate location")
	}
	var source string
	if err := a.pool.QueryRow(ctx, "SELECT source_url FROM gallery_images WHERE id=$1", uuid.MustParse(first.Image)).Scan(&source); err != nil || source != "https://example.org/image" {
		t.Fatal("duplicate overwrote source")
	}
	tier("plus")
	pending := a.call(t, "POST", "/uploads", uploadBody("d", 1, ""), 200, "")
	if _, err := q.SetClosure(ctx, dbgen.SetClosureParams{ID: a.id, Requested: true}); err != nil {
		t.Fatal(err)
	}
	a.call(t, "GET", "/storage", "", 403, "account_unavailable")
	a.call(t, "DELETE", "/uploads/"+pending.Upload, "", 403, "account_unavailable")
	a.call(t, "POST", "/uploads/"+pending.Upload+"/complete", receiptBody(pending, nil), 403, "account_unavailable")
	if _, err := q.SetClosure(ctx, dbgen.SetClosureParams{ID: a.id, Requested: false}); err != nil {
		t.Fatal(err)
	}
	a.space(t, 50_000_000_000, 2_000_000_001, 1)
	if err := a.apply(ctx, identity.AccountChange{ApplicationAccountID: a.id.String(), Revision: 1, State: identity.AccountDeleted}); !errors.Is(err, errDisposing) {
		t.Fatal(err)
	}
	for _, table := range []string{"user_storage", "gallery_images", "gallery_uploads", "gallery_folders"} {
		var count int
		if e := a.pool.QueryRow(ctx, "SELECT count(*) FROM "+table+" WHERE user_id=$1", a.id).Scan(&count); e != nil || count != 0 {
			t.Fatal("orphaned", table, e)
		}
	}
	other.space(t, 2_000_000_000, 50000000, 0)
}

func (a storageTest) setUsed(t *testing.T, n int64) {
	t.Helper()
	if _, err := a.pool.Exec(t.Context(), "UPDATE user_storage SET used_bytes=$2 WHERE user_id=$1", a.id, n); err != nil {
		t.Fatal(err)
	}
}
