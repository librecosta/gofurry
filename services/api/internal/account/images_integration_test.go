//go:build integration

package account

import (
	"fmt"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/rs/zerolog"
)

type readURL struct {
	URL     string    `json:"url"`
	Expires time.Time `json:"expires_at"`
}
type imageResult struct {
	Shared    bool      `json:"shared"`
	Content   string    `json:"content_id"`
	Protected bool      `json:"protected"`
	Author    string    `json:"author_name"`
	Host      string    `json:"source_host"`
	Updated   time.Time `json:"updated_at"`
	TagIDs    []string  `json:"tag_ids"`
	ID        string    `json:"id"`
	Folder    *string   `json:"folder_id"`
	Name      string    `json:"original_filename"`
	Thumbnail readURL   `json:"thumbnail"`
	Source    string    `json:"source_url"`
}

func (a storageTest) publish(t *testing.T, hash, folder string) intentResult {
	t.Helper()
	r := a.call(t, "POST", "/uploads", uploadBody(hash, 1200, folder), 200, "")
	a.call(t, "POST", "/uploads/"+r.Upload+"/complete", receiptBody(r, nil), 200, "")
	return r
}

func TestGalleryImagePages(t *testing.T) {
	a := newStorageTest(t)
	other := a
	other.id = uuid.NewV7()
	other.handle = galleryLogin(t, a.Service, other.id)
	folder := a.call(t, "POST", folderPath, `{"name":"One"}`, 200, "").ID
	child := a.call(t, "POST", folderPath, fmt.Sprintf(`{"name":"Two","parent_id":%q}`, folder), 200, "").ID
	one := a.publish(t, "a", "")
	two := a.publish(t, "b", folder)
	three := a.publish(t, "c", child)
	a.call(t, "POST", "/uploads", uploadBody("d", 1, ""), 200, "")
	other.publish(t, "a", "")
	if _, err := a.pool.Exec(t.Context(), "UPDATE gallery_images SET created_at=now() WHERE user_id=$1", a.id); err != nil {
		t.Fatal(err)
	}
	for query, id := range map[string]string{"root": one.Image, folder: two.Image, child: three.Image} {
		r := a.call(t, "GET", "/images?folder="+query, "", 200, "")
		if len(r.Images) != 1 || r.Images[0].ID != id || r.Images[0].Source != "https://example.org/image" || !strings.Contains(r.Images[0].Thumbnail.URL, "/"+r.Images[0].Content+"/thumbnail?token=v1.gallery-read.development.") {
			t.Fatal("scope or metadata")
		}
	}
	first := a.call(t, "GET", "/images?limit=2", "", 200, "")
	if len(first.Images) != 2 || first.Next == "" || first.Images[0].ID != three.Image || first.Images[1].ID != two.Image {
		t.Fatal("unstable page")
	}
	a.publish(t, "e", "")
	rest := a.call(t, "GET", "/images?limit=2&cursor="+first.Next, "", 200, "")
	if len(rest.Images) != 1 || rest.Images[0].ID != one.Image || rest.Next != "" {
		t.Fatal("cursor drift")
	}
	for _, q := range []string{"limit=101", "limit=0", "cursor=no", "folder=invalid"} {
		a.call(t, "GET", "/images?"+q, "", 400, "invalid_request")
	}
	path := "/images/" + two.Image
	for _, variant := range []string{"preview", "thumbnail", "original", "original&disposition=download"} {
		r := a.call(t, "GET", path+"/access?variant="+variant, "", 200, "")
		window := 10 * time.Minute
		if strings.HasPrefix(variant, "original") {
			window = 5 * time.Minute
		}
		if r.URL == "" || time.Until(r.Expires) > window || time.Until(r.Expires) < window-10*time.Second {
			t.Fatal("link deadline")
		}
	}
	a.call(t, "GET", path+"/access?variant=thumbnail&disposition=download", "", 400, "invalid_request")
	other.call(t, "GET", "/images?folder="+folder, "", 404, "folder_not_found")
	other.call(t, "GET", path+"/access?variant=preview", "", 404, "image_not_found")
	other.call(t, "PATCH", path, `{"folder_id":null}`, 404, "image_not_found")
	other.call(t, "DELETE", path, "", 404, "image_not_found")
	foreign := other.call(t, "POST", folderPath, `{"name":"Private"}`, 200, "").ID
	a.call(t, "PATCH", path, fmt.Sprintf(`{"folder_id":%q}`, foreign), 404, "folder_not_found")
	a.call(t, "PATCH", path, "{}", 400, "invalid_request")
	a.call(t, "PATCH", path, `{"folder_id":null}`, 204, "")
	a.call(t, "PATCH", path, fmt.Sprintf(`{"folder_id":%q}`, child), 204, "")
	if len(a.call(t, "GET", "/images?folder="+child, "", 200, "").Images) != 2 {
		t.Fatal("move")
	}
	a.call(t, "DELETE", folderPath+"/"+folder, "", 204, "")
	a.space(t, 2_000_000_000, 4800, 1)
}

func TestGalleryImageDelete(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	r := a.publish(t, "a", "")
	a.publish(t, "b", "")
	path := "/images/" + r.Image
	id := uuid.MustParse(r.Content)
	set := func(n int) {
		if _, err := a.pool.Exec(ctx, "UPDATE user_storage SET used_bytes=$2 WHERE user_id=$1", a.id, n); err != nil {
			t.Fatal(err)
		}
	}
	count := func(want int) {
		var n int
		if err := a.pool.QueryRow(ctx, "SELECT count(*) FROM gallery_cleanup WHERE user_id=$1", a.id).Scan(&n); err != nil || n != want {
			t.Fatal("cleanup", n, err)
		}
	}
	set(0)
	a.destroy(t, []string{r.Image}, 503)
	count(0)
	a.call(t, "GET", path+"/access?variant=preview", "", 200, "")
	if a.call(t, "GET", "/uploads/"+r.Upload, "", 200, "").State != "confirmed" {
		t.Fatal("lost provenance")
	}
	set(2400)
	a.destroy(t, []string{r.Image}, 200)
	count(1)
	a.call(t, "DELETE", path, "", 404, "image_not_found")
	a.call(t, "GET", path+"/access?variant=preview", "", 404, "image_not_found")
	a.call(t, "GET", "/uploads/"+r.Upload, "", 404, "upload_not_found")
	a.space(t, 2_000_000_000, 1200, 0)
	var due time.Time
	if err := a.pool.QueryRow(ctx, "SELECT next_attempt FROM gallery_cleanup WHERE content_id=$1", id).Scan(&due); err != nil || !due.Equal(r.Expires.Add(2*time.Minute)) {
		t.Fatal("grant deadline lost")
	}
	store := &galleryFail{true}
	a.ConfigureGallery("development", store)
	for i := range 3 {
		if _, err := a.pool.Exec(ctx, "UPDATE gallery_cleanup SET next_attempt=now()-interval '1 week' WHERE content_id=$1", id); err != nil {
			t.Fatal(err)
		}
		a.advanceSweep(t)
		if err := a.cleanGallery(ctx, zerolog.Nop()); err != nil {
			t.Fatal(err)
		}
		if i < 2 {
			count(1)
		}
		store.fail = false
	}
	count(0)
	if len(a.call(t, "GET", "/images", "", 200, "").Images) != 1 {
		t.Fatal("wrong image removed")
	}
	a.publish(t, "a", "")
	a.space(t, 2_000_000_000, 2400, 0)
}

func TestGalleryCoverScope(t *testing.T) {
	a := newStorageTest(t)
	other := a
	other.id = uuid.NewV7()
	other.handle = galleryLogin(t, a.Service, other.id)
	one, two, foreign := a.publish(t, "a", ""), a.publish(t, "b", ""), other.publish(t, "c", "")
	const endpoint = "/images/thumbnails"
	batch := fmt.Sprintf(`{"images":[%q,%q,%q]}`, one.Image, two.Image, foreign.Image)
	links := a.call(t, "POST", endpoint, batch, 200, "").Thumbnails
	if len(links) != 2 || !strings.Contains(links[one.Image].URL, "/thumbnail?") || links[two.Image].URL == "" {
		t.Fatal("cover isolation")
	}
	a.call(t, "DELETE", "/images/"+two.Image, "", 204, "")
	links = a.call(t, "POST", endpoint, batch, 200, "").Thumbnails
	if len(links) != 1 || links[one.Image].URL == "" {
		t.Fatal("trash exposed")
	}
	a.call(t, "POST", endpoint, fmt.Sprintf(`{"images":[%q,%q]}`, one.Image, one.Image), 400, "invalid_request")
	ids := make([]string, 49)
	for i := range ids {
		ids[i] = uuid.NewV7().String()
	}
	a.call(t, "POST", endpoint, `{"images":["`+strings.Join(ids, `","`)+`"]}`, 400, "invalid_request")
}
