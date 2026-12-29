//go:build integration

package account

import (
	json "encoding/json/v2"
	"errors"
	"fmt"
	"net/url"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	identity "github.com/librecosta/identity-go"
)

func payload(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return string(b)
}

func batch(action string, images []string, tags ...string) string {
	data := map[string]any{"action": action, "image_ids": images}
	if len(tags) > 0 {
		data["tag_ids"] = tags
	}
	return payload(data)
}

func TestGalleryOrganization(t *testing.T) {
	a := newStorageTest(t)
	b := a
	b.id = uuid.NewV7()
	b.handle = galleryLogin(t, a.Service, b.id)
	x := a.publish(t, "a", "").Image
	folder := a.call(t, "POST", folderPath, `{"name":"A"}`, 200, "").ID
	y := a.publish(t, "b", folder).Image
	z := b.publish(t, "a", "").Image
	wolf := a.call(t, "POST", "/tags", `{"name":"  Cafe\u0301 狼 "}`, 200, "")
	if wolf.Name != "Café 狼" || wolf.ID == "" {
		t.Fatal("NFC")
	}
	for _, name := range []string{"", " ", "\tWolf", "a\nb", strings.Repeat("猫", 33)} {
		a.call(t, "POST", "/tags", payload(map[string]string{"name": name}), 400, "invalid_tag_name")
	}
	a.call(t, "POST", "/tags", `{"name":"CAFÉ 狼"}`, 409, "tag_name_taken")
	landscape := a.call(t, "POST", "/tags", `{"name":"風景"}`, 200, "").ID
	foreign := b.call(t, "POST", "/tags", `{"name":"風景"}`, 200, "").ID
	b.call(t, "PATCH", "/tags/"+landscape, `{"name":"xx"}`, 404, "tag_not_found")
	b.call(t, "DELETE", "/tags/"+landscape, "", 404, "tag_not_found")
	a.call(t, "PATCH", "/tags/"+landscape, `{"name":"café 狼"}`, 409, "tag_name_taken")
	a.call(t, "PATCH", "/tags/"+landscape, `{"name":"Scenery"}`, 200, "")
	if len(a.call(t, "GET", "/tags", "", 200, "").Tags) != 2 {
		t.Fatal("tag isolation")
	}
	patch := "/images/" + x
	a.call(t, "PATCH", patch, `{"source_url":"https://user@invalid.test"}`, 400, "invalid_source")
	a.call(t, "PATCH", patch, fmt.Sprintf(`{"author_name":%q}`, strings.Repeat("山", 129)), 400, "invalid_author")
	a.call(t, "PATCH", patch, fmt.Sprintf(`{"author_name":"leak","tag_ids":[%q]}`, foreign), 404, "tag_not_found")
	if _, err := a.pool.Exec(t.Context(), "INSERT INTO gallery_image_tags VALUES ($1,$2,$3)", a.id, uuid.MustParse(x), uuid.MustParse(foreign)); err == nil {
		t.Fatal("cross-owner FK")
	}
	if _, err := a.pool.Exec(t.Context(), "INSERT INTO gallery_image_tags VALUES ($1,$2,$3)", a.id, uuid.MustParse(z), uuid.MustParse(landscape)); err == nil {
		t.Fatal("foreign image FK")
	}
	list := func(query string, n int) []imageResult {
		t.Helper()
		rows := a.call(t, "GET", "/images?"+query, "", 200, "").Images
		if len(rows) != n {
			t.Fatalf("query %s returned %d, want %d", query, len(rows), n)
		}
		return rows
	}
	old := list("folder=root", 1)[0]
	if old.Author != "" || old.Host != "example.org" {
		t.Fatal("initial metadata")
	}
	a.call(t, "PATCH", patch, fmt.Sprintf(`{"author_name":"  Straße 白 ","source_url":"https://Media.Example.NET.:443/Art/1","tag_ids":[%q,%q]}`, wolf.ID, landscape), 200, "")
	a.call(t, "PATCH", patch, payload(map[string]any{"expected_updated_at": old.Updated, "author_name": nil}), 409, "gallery_changed")
	a.call(t, "POST", "/images/batch", batch("add_tags", []string{x, y}, wolf.ID), 204, "")
	tags := wolf.ID + "," + landscape
	for _, q := range []string{"q=cafe\u0301", "q=狼", "q=山.JPG", "mime=image%2Fjpeg", "orientation=landscape"} {
		list(escapeQuery(q), 2)
	}
	for _, q := range []string{"q=STRASSE", "q=/ART/", "q=media.example", "q=SCENERY", "tags=" + tags, "q=白&orientation=landscape&tags=" + tags + "&folder=root&author=STRASSE+白&host=MEDIA.EXAMPLE.NET&sort=size_desc&mime=image/jpeg"} {
		r := list(escapeQuery(q), 1)[0]
		if r.ID != x || r.Host != "media.example.net" || r.Author != "Straße 白" || !r.Updated.After(old.Updated) || len(r.TagIDs) != 2 {
			t.Fatal("metadata or scope")
		}
	}
	for _, q := range []string{"q=%25", "q=_", "q=.*", "tags=" + foreign, "folder=" + folder + "&tags=" + tags, "orientation=portrait", "orientation=square", "mime=image/png", "mime=image/webp", "mime=image/avif"} {
		list(q, 0)
	}
	for _, q := range []string{"sort=foo", "tags=" + wolf.ID + "," + wolf.ID, "orientation=wide", "mime=image/tiff"} {
		a.call(t, "GET", "/images?"+q, "", 400, "invalid_request")
	}
	for field, want := range map[string]string{"author&q=str": "Straße 白", "host&q=media": "media.example.net"} {
		path := "/images/options?field=" + field
		if !slices.Equal(a.call(t, "GET", path, "", 200, "").Values, []string{want}) || len(b.call(t, "GET", path, "", 200, "").Values) > 0 {
			t.Fatal("options", field)
		}
	}
	a.call(t, "DELETE", "/tags/"+landscape, "", 204, "")
	if len(list("folder=root", 1)[0].TagIDs) != 1 {
		t.Fatal("cascade")
	}
	list("q=scenery", 0)
	a.call(t, "PATCH", patch, `{"source_url":null,"author_name":"","tag_ids":[]}`, 200, "")
	if r := list("folder=root", 1)[0]; r.Host != "" || r.Author != "" || r.Source != "" || len(r.TagIDs) != 0 {
		t.Fatal("clear")
	}
	a.space(t, 2_000_000_000, 2400, 0)
}

func escapeQuery(q string) string {
	v, _ := url.ParseQuery(q)
	return v.Encode()
}

func TestGalleryOrganizationPagination(t *testing.T) {
	a := newStorageTest(t)
	ids := []string{a.publish(t, "a", "").Image, a.publish(t, "b", "").Image, a.publish(t, "c", "").Image}
	if _, err := a.pool.Exec(t.Context(), "UPDATE gallery_images SET created_at=now() WHERE user_id=$1", a.id); err != nil {
		t.Fatal(err)
	}
	slices.Sort(ids)
	for _, order := range []string{"newest", "oldest", "name_asc", "name_desc", "size_asc", "size_desc"} {
		path := "/images?q=.jpg&limit=1&sort=" + order
		next := ""
		want := slices.Clone(ids)
		if order == "newest" || strings.HasSuffix(order, "desc") {
			slices.Reverse(want)
		}
		for i, id := range want {
			r := a.call(t, "GET", path+next, "", 200, "")
			if len(r.Images) != 1 || r.Images[0].ID != id || (r.Next == "") != (i == 2) {
				t.Fatal("unstable", order, i)
			}
			next = "&cursor=" + r.Next
			if i == 0 {
				a.call(t, "GET", path+"&folder=root"+next, "", 400, "invalid_request")
				a.call(t, "GET", strings.Replace(path, "jpg", "png", 1)+next, "", 400, "invalid_request")
			}
		}
	}
}

func TestGalleryBatch(t *testing.T) {
	a := newStorageTest(t)
	b := a
	b.id = uuid.NewV7()
	b.handle = galleryLogin(t, a.Service, b.id)
	x, y := a.publish(t, "a", ""), a.publish(t, "b", "")
	ids := []string{x.Image, y.Image}
	z := b.publish(t, "c", "")
	tag := a.call(t, "POST", "/tags", `{"name":"sun"}`, 200, "").ID
	moon := a.call(t, "POST", "/tags", `{"name":"moon"}`, 200, "").ID
	send := func(body string, status int, code string) {
		t.Helper()
		a.call(t, "POST", "/images/batch", body, status, code)
	}
	send(batch("delete", []string{x.Image, x.Image}), 400, "invalid_request")
	many := make([]string, 101)
	for i := range many {
		many[i] = uuid.NewV7().String()
	}
	send(batch("delete", many), 400, "invalid_request")
	send(batch("delete", []string{x.Image, z.Image}), 404, "image_not_found")
	send(batch("add_tags", ids, tag, uuid.NewV7().String()), 404, "tag_not_found")
	send(batch("add_tags", ids, tag), 204, "")
	send(batch("add_tags", ids, tag, moon), 204, "")
	send(batch("remove_tags", ids, moon), 204, "")
	folder := a.call(t, "POST", folderPath, `{"name":"Travel"}`, 200, "").ID
	move := func(id any) string {
		return payload(map[string]any{"action": "move", "image_ids": ids, "folder_id": id})
	}
	send(move(b.call(t, "POST", folderPath, `{"name":"foreign"}`, 200, "").ID), 404, "folder_not_found")
	send(move(folder), 204, "")
	check := func(scope string) {
		r := a.call(t, "GET", "/images?tags="+tag+"&folder="+scope, "", 200, "")
		if len(r.Images) != 2 || len(r.Images[0].TagIDs) != 1 || len(r.Images[1].TagIDs) != 1 {
			t.Fatal("batch state")
		}
	}
	check(folder)
	a.call(t, "DELETE", folderPath+"/"+folder, "", 204, "")
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "restore", "folder_ids": []string{folder}}), 200, "")
	send(move(nil), 204, "")
	check("root")
	a.space(t, 2_000_000_000, 2400, 0)
	count := func(n int) {
		var got int
		if err := a.pool.QueryRow(t.Context(), "SELECT count(*) FROM gallery_cleanup WHERE user_id=$1", a.id).Scan(&got); err != nil || got != n {
			t.Fatal("cleanup", err, got)
		}
	}
	set := func(n int) {
		if _, err := a.pool.Exec(t.Context(), "UPDATE user_storage SET used_bytes=$2 WHERE user_id=$1", a.id, n); err != nil {
			t.Fatal(err)
		}
	}
	set(0)
	a.destroy(t, ids, 503)
	check("root")
	count(0)
	set(2400)
	a.destroy(t, ids, 200)
	send(batch("delete", ids), 404, "image_not_found")
	count(2)
	for _, r := range []intentResult{x, y} {
		a.call(t, "GET", "/uploads/"+r.Upload, "", 404, "upload_not_found")
	}
	a.space(t, 2_000_000_000, 0, 0)
	b.space(t, 2_000_000_000, 1200, 0)
	if len(a.call(t, "GET", "/tags", "", 200, "").Tags) != 2 {
		t.Fatal("deleted library")
	}
}

func TestGalleryTagLimitsAndLifecycle(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	x := a.publish(t, "a", "").Image
	y := a.publish(t, "b", "").Image
	if _, err := a.pool.Exec(ctx, "INSERT INTO gallery_tags(user_id,name) SELECT $1,'tag'||n FROM generate_series(1,999) n", a.id); err != nil {
		t.Fatal(err)
	}
	compete := func(path, left, right string, status int, code string) {
		t.Helper()
		done := make(chan intentResult, 1)
		go func() { done <- a.send(t, "POST", path, left) }()
		r, s := a.send(t, "POST", path, right), <-done
		if s.Code == status {
			r, s = s, r
		}
		if r.Code != status || s.Error.Message != code {
			t.Fatal("concurrency", r.Code, s.Code, s.Error.Message)
		}
	}
	compete("/tags", `{"name":"left"}`, `{"name":"right"}`, 200, "tag_limit")
	var ids []string
	for _, tag := range a.call(t, "GET", "/tags", "", 200, "").Tags {
		ids = append(ids, tag.ID)
	}
	if len(ids) != 1000 {
		t.Fatal("library size")
	}
	path := "/images/batch"
	images := []string{x}
	a.call(t, "POST", path, batch("add_tags", images, ids[:19]...), 204, "")
	compete(path, batch("add_tags", images, ids[19]), batch("add_tags", images, ids[20]), 204, "image_tag_limit")
	a.call(t, "POST", path, batch("add_tags", []string{y, x}, ids[21]), 409, "image_tag_limit")
	q := dbgen.New(a.pool)
	closeAccount := func(requested bool) {
		if _, err := q.SetClosure(ctx, dbgen.SetClosureParams{ID: a.id, Requested: requested}); err != nil {
			t.Fatal(err)
		}
	}
	closeAccount(true)
	a.call(t, "GET", "/tags", "", 403, "account_unavailable")
	a.call(t, "POST", path, batch("delete", images), 403, "account_unavailable")
	closeAccount(false)
	rows := a.call(t, "GET", "/images", "", 200, "").Images
	if len(rows) != 2 || len(rows[0].TagIDs) != 0 || len(rows[1].TagIDs) != 20 {
		t.Fatal("limit or recovery")
	}
	if err := a.apply(ctx, identity.AccountChange{ApplicationAccountID: a.id.String(), Revision: 1, State: identity.AccountDeleted}); !errors.Is(err, errDisposing) {
		t.Fatal(err)
	}
	var orphan bool
	if err := a.pool.QueryRow(ctx, "SELECT EXISTS(SELECT FROM gallery_tags WHERE user_id=$1 UNION ALL SELECT FROM gallery_image_tags WHERE user_id=$1)", a.id).Scan(&orphan); err != nil || orphan {
		t.Fatal("tag disposal", err)
	}
}

func TestGalleryBatchRaces(t *testing.T) {
	a := newStorageTest(t)
	other := a
	other.handle = galleryLogin(t, a.Service, a.id)
	x, y := a.publish(t, "a", "").Image, a.publish(t, "b", "").Image
	ids := []string{x, y}
	tag := a.call(t, "POST", "/tags", `{"name":"A"}`, 200, "").ID
	const path = "/images/batch"
	race := func(command, method, target, body string) (int, int) {
		t.Helper()
		done := make(chan int, 1)
		go func() { done <- a.send(t, "POST", path, command).Code }()
		right := other.send(t, method, target, body)
		return <-done, right.Code
	}
	check := func(condition bool, left, right int) {
		t.Helper()
		if !condition {
			t.Fatalf("unexpected concurrent result %d %d", left, right)
		}
	}
	left, right := race(batch("add_tags", ids, tag), "POST", path, batch("remove_tags", ids, tag))
	check(left == 204 && right == 204, left, right)
	rows := a.call(t, "GET", "/images", "", 200, "").Images
	if !slices.Equal(rows[0].TagIDs, rows[1].TagIDs) {
		t.Fatal("partial tag update")
	}
	folder := a.call(t, "POST", folderPath, `{"name":"one"}`, 200, "").ID
	move := payload(map[string]any{"action": "move", "image_ids": ids, "folder_id": folder})
	left, right = race(move, "DELETE", folderPath+"/"+folder, "")
	check((left == 204 || left == 404) && right == 204, left, right)
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "restore", "folder_ids": []string{folder}}), 200, "")
	old := a.call(t, "GET", "/images", "", 200, "").Images
	versions := map[string]any{}
	for _, row := range old {
		versions[row.ID] = row.Updated
	}
	other.call(t, "PATCH", "/images/"+x, `{"author_name":"new"}`, 200, "")
	a.call(t, "POST", path, payload(map[string]any{"action": "delete", "image_ids": ids, "expected_updated_at": versions}), 409, "gallery_changed")
	a.call(t, "POST", path, batch("add_tags", ids, tag), 204, "")
	left, right = race(batch("delete", ids), "DELETE", "/tags/"+tag, "")
	check(left == 204 && right == 204, left, right)
	a.space(t, 2e9, 2400, 0)
	a.emptyTrash(t)
	a.space(t, 2_000_000_000, 0, 0)
	ids = []string{a.publish(t, "c", "").Image, a.publish(t, "d", "").Image}
	left, right = race(batch("delete", ids), "DELETE", "/images/"+ids[1], "")
	check(left == 204 && right == 404 || left == 404 && right == 204, left, right)
	a.space(t, 2e9, 2400, 0)
	a.emptyTrash(t)
	if left == 404 {
		a.space(t, 2_000_000_000, 1200, 0)
	} else {
		a.space(t, 2_000_000_000, 0, 0)
	}
}

func TestGalleryOrganizationSortAndFormat(t *testing.T) {
	a := newStorageTest(t)
	// The suffix deliberately disagrees with the MIME on the second upload.
	x := a.publish(t, "a", "").Image
	body := strings.NewReplacer("山.jpg", "A.jpg", "image/jpeg", "image/png",
		`"width":3000,"height":2000`, `"width":2000,"height":3000`,
		`"width":480,"height":320`, `"width":320,"height":480`,
		`"width":1920,"height":1280`, `"width":1280,"height":1920`,
	).Replace(uploadBody("b", 800, ""))
	r := a.call(t, "POST", "/uploads", body, 200, "")
	a.call(t, "POST", "/uploads/"+r.Upload+"/complete", receiptBody(r, nil), 200, "")
	for order, want := range map[string]string{"name_asc": r.Image, "name_desc": x, "size_asc": r.Image, "size_desc": x, "newest": r.Image, "oldest": x} {
		path := "/images?limit=1&sort=" + order
		first := a.call(t, "GET", path, "", 200, "")
		second := a.call(t, "GET", path+"&cursor="+first.Next, "", 200, "")
		if len(first.Images) != 1 || first.Images[0].ID != want || len(second.Images) != 1 || second.Images[0].ID == want || second.Next != "" {
			t.Fatal("order", order)
		}
	}
	rows := a.call(t, "GET", "/images?mime=image/png&orientation=portrait", "", 200, "").Images
	if len(rows) != 1 || rows[0].ID != r.Image {
		t.Fatal("MIME or orientation")
	}
}
