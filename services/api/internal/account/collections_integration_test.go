//go:build integration

package account

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	json "encoding/json/v2"
	"fmt"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallery"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

func TestAlbumShare(t *testing.T) {
	a := newStorageTest(t)
	other := a
	other.id = uuid.NewV7()
	other.handle = galleryLogin(t, a.Service, other.id)
	first := a.publish(t, "a", "")
	second := a.publish(t, "b", "")
	album := a.call(t, "POST", "/albums", `{"action":"create","name":"Photos"}`, 200, "").ID
	add := fmt.Sprintf(`{"action":"add","id":%q,"images":[%q,%q]}`, album, second.Image, first.Image)
	other.call(t, "POST", "/albums", add, 409, "gallery_changed")
	for range 2 {
		a.call(t, "POST", "/albums", add, 200, "")
	}
	a.call(t, "POST", "/albums", `{"action":"list"}`, 200, "")
	rows := a.call(t, "GET", "/images?album="+album+"&limit=1&include_stats=true", "", 200, "")
	if *rows.TotalCount != 2 || rows.Images[0].ID != second.Image || rows.Next == "" {
		t.Fatal("manual order")
	}
	if a.call(t, "GET", "/images?album="+album+"&limit=1&cursor="+rows.Next, "", 200, "").Images[0].ID != first.Image {
		t.Fatal("cursor")
	}
	a.space(t, 2e9, 2400, 0)
	create := fmt.Sprintf(`{"action":"create","kind":"album","target":%q,"sync":true,"options":{"download":"preview","strip":true,"allow_save":true,"nsfw":true},"password":"four"}`, album)
	link := a.call(t, "POST", "/shares", create, 200, "")
	a.call(t, "POST", "/shares", `{"action":"list"}`, 200, "")
	u := gallery.NewUploader(&platform.GalleryConfig{Environment: "development", SigningKey: strings.Repeat("A", 43)})
	u.ShareDelivery(nil, "")
	q := dbgen.New(a.pool)
	r := gallery.GuestRequest{Action: "visit", Slug: link.Slug}
	check := func(gate string, adult bool, count int) {
		t.Helper()
		res, e := u.Guest(t.Context(), q, r, adult)
		if e != nil {
			t.Fatal(e)
		}
		val := fmt.Sprint(res)
		if gate != "" {
			if !strings.Contains(val, "gate:"+gate) || strings.Contains(val, "items:") {
				t.Fatal("access gate", val)
			}
		} else if !strings.Contains(val, fmt.Sprintf("total:%d", count)) || strings.Contains(val, first.Image) || strings.Contains(val, a.id.String()) || strings.Contains(val, "example.org") {
			t.Fatal("scope or private data", val)
		}
	}
	check("password", true, 0)
	r.Password = "bad"
	check("wrong", true, 0)
	r.Password = "four"
	check("adult", false, 0)
	check("", true, 2)
	assertShared := func(want bool) {
		t.Helper()
		images := a.call(t, "GET", "/images?limit=2", "", 200, "").Images
		if len(images) == 0 || images[0].Shared != want {
			t.Fatal("share badge", images, want)
		}
	}
	assertShared(true)
	a.execStorage(t, "UPDATE gallery_shares SET expires=now()-interval '1 minute' WHERE owner=$1 AND id=$2", uuid.MustParse(link.ID))
	assertShared(false)
	a.execStorage(t, "UPDATE gallery_shares SET expires=NULL WHERE owner=$1 AND id=$2", uuid.MustParse(link.ID))
	assertShared(true)
	extra := a.call(t, "POST", "/albums", `{"action":"create","name":"Archive"}`, 200, "").ID
	var unchanged bool
	reorder := func(prev, next []string, status int, code string) {
		t.Helper()
		data, e := json.Marshal(map[string]any{"action": "reorder", "previous": prev, "arrangement": next})
		if e != nil {
			t.Fatal(e)
		}
		a.call(t, "POST", "/albums", string(data), status, code)
	}
	before, after := []string{extra, album}, []string{album, extra}
	reorder(before, after, 200, "")
	reorder(before, after, 409, "gallery_changed")
	reorder(after, []string{extra, extra}, 400, "invalid_request")
	reorder(after, []string{album}, 400, "invalid_request")
	foreign := other.call(t, "POST", "/albums", `{"action":"create","name":"Other"}`, 200, "").ID
	reorder([]string{album, foreign}, []string{foreign, album}, 409, "gallery_changed")
	another := a.call(t, "POST", "/albums", `{"action":"create","name":"New"}`, 200, "").ID
	reorder(after, before, 409, "gallery_changed")
	a.call(t, "POST", "/albums", fmt.Sprintf(`{"action":"delete","id":%q,"version":1}`, another), 200, "")
	reorder([]string{another, album, extra}, []string{extra, album, another}, 409, "gallery_changed")
	list := a.call(t, "POST", "/albums", `{"action":"list"}`, 200, "").Albums
	if len(list) != 2 || list[0].ID != album || list[1].ID != extra {
		t.Fatal("partial order", list)
	}
	if e := a.pool.QueryRow(t.Context(), "SELECT share_synced(s) FROM gallery_shares s WHERE id=$1", uuid.MustParse(link.ID)).Scan(&unchanged); e != nil || !unchanged {
		t.Fatal("album move invalidated source", e)
	}
	if a.call(t, "GET", "/images?album="+album+"&limit=1", "", 200, "").Images[0].ID != second.Image {
		t.Fatal("member order changed")
	}
	a.call(t, "DELETE", "/images/"+first.Image, "", 204, "")
	assertShared(false)
	check("", true, 1)
	assertShared(true)
	a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"pause","id":%q,"version":%d}`, link.ID, link.Version), 200, "")
	check("paused", true, 0)
	assertShared(false)
	a.call(t, "POST", "/albums", fmt.Sprintf(`{"action":"delete","id":%q,"version":2}`, album), 200, "")
	check("revoked", true, 0)
	assertShared(false)
	a.space(t, 2e9, 2400, 0)
}
func TestShareImport(t *testing.T) {
	a := newStorageTest(t)
	b := a
	b.id = uuid.NewV7()
	b.handle = galleryLogin(t, a.Service, b.id)
	original := a.publish(t, "a", "")
	link := a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"create","kind":"image","images":[%q],"options":{"download":"original","strip":false,"allow_save":true,"nsfw":false}}`, original.Image), 200, "")
	var alias string
	if err := a.pool.QueryRow(t.Context(), "SELECT alias::text FROM share_items WHERE link=$1", uuid.MustParse(link.ID)).Scan(&alias); err != nil {
		t.Fatal(err)
	}
	// The Worker emits this envelope only after reading the authorized variant.
	hash := sha256.Sum256([]byte("gofurry-share-v1:fixture"))
	block, _ := aes.NewCipher(hash[:])
	box, _ := cipher.NewGCM(block)
	nonce := make([]byte, 12)
	rand.Read(nonce)
	data, _ := json.Marshal(map[string]any{"digest": strings.Repeat("a", 64), "item": alias, "deadline": time.Now().Unix() + 900, "link": link.ID, "revision": link.Version, "pinned": original.Content})
	token := base64.RawURLEncoding.EncodeToString(box.Seal(nonce, nonce, data, nil))
	start := func(hash string) string {
		return strings.Replace(uploadBody(hash, 1200, ""), "{", `{"import_receipt":"`+token+`",`, 1)
	}
	b.call(t, "POST", "/uploads", start("b"), 409, "gallery_changed")
	b.space(t, 2e9, 0, 0)
	pending := b.call(t, "POST", "/uploads", start("a"), 200, "")
	for range 2 {
		b.call(t, "POST", "/uploads/"+pending.Upload+"/complete", receiptBody(pending, nil), 200, "")
	}
	if pending.Image == original.Image || pending.Content == original.Content {
		t.Fatal("shared identity")
	}
	if b.call(t, "POST", "/uploads", start("a"), 200, "").State != "duplicate" {
		t.Fatal("duplicate")
	}
	b.space(t, 2e9, 1200, 0)
	c := a
	c.id = uuid.NewV7()
	c.handle = galleryLogin(t, a.Service, c.id)
	stale := c.call(t, "POST", "/uploads", start("a"), 200, "")
	next := a.call(t, "POST", "/uploads", replacement(original, "c", 1300), 200, "")
	a.call(t, "POST", "/uploads/"+next.Upload+"/complete", receiptBody(next, nil), 200, "")
	c.call(t, "POST", "/uploads/"+stale.Upload+"/complete", receiptBody(stale, nil), 409, "gallery_changed")
	c.space(t, 2e9, 0, 0)
	a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"revoke","id":%q,"version":%d}`, link.ID, link.Version), 200, "")
	c.call(t, "POST", "/uploads", start("a"), 409, "gallery_changed")
	a.destroy(t, []string{original.Image}, 200)
	b.call(t, "GET", "/images/"+pending.Image+"/access?variant=original", "", 200, "")
	if r := b.call(t, "GET", "/storage", "", 200, ""); r.UploadedFiles != 1 || r.UploadedBytes != 1200 {
		t.Fatal("import settlement", r.UploadedFiles)
	}
}

func TestSharingLimits(t *testing.T) {
	a := newStorageTest(t)
	img := a.publish(t, "b", "")
	create := fmt.Sprintf(`{"action":"create","kind":"image","images":[%q],"options":{"download":"view","strip":true,"nsfw":false}}`, img.Image)
	var last intentResult
	for range 49 {
		last = a.call(t, "POST", "/shares", create, 200, "")
	}
	pause := a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"pause","id":%q,"version":%d}`, last.ID, last.Version), 200, "")
	results := make(chan int, 2)
	for range 2 {
		go func() { results <- a.send(t, "POST", "/shares", create).Code }()
	}
	x, y := <-results, <-results
	if !(x == 409 && y == 200 || x == 200 && y == 409) {
		t.Fatal("concurrent link admission", x, y)
	}
	a.call(t, "POST", "/shares", create, 409, "link_limit")
	a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"revoke","id":%q,"version":%d}`, last.ID, pause.Version), 200, "")
	a.call(t, "POST", "/shares", create, 200, "")
	for range 20 {
		a.call(t, "POST", "/albums", `{"action":"create","name":"Trip"}`, 200, "")
	}
	a.call(t, "POST", "/albums", `{"action":"create","name":"Trip"}`, 409, "album_limit")
}
func TestShareSyncAndRestore(t *testing.T) {
	a := newStorageTest(t)
	root := a.call(t, "POST", folderPath, `{"name":"root"}`, 200, "").ID
	nested := a.call(t, "POST", folderPath, fmt.Sprintf(`{"name":"child","parent_id":%q}`, root), 200, "").ID
	x, y := a.publish(t, "a", nested), a.publish(t, "b", root)
	makeLink := func(sync bool) intentResult {
		return a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"create","kind":"folder","target":%q,"sync":%t,"options":{"download":"view","strip":true,"paths":true,"nsfw":false}}`, root, sync), 200, "")
	}
	snapshot, live := makeLink(false), makeLink(true)
	visit := func(l intentResult, want int) {
		t.Helper()
		db := dbgen.New(a.pool)
		raw, e := db.ShareVisit(t.Context(), dbgen.ShareVisitParams{Slug: l.Slug, Revision: l.Version, Operation: "page", Env: "development"})
		var data struct {
			Total int `json:"total"`
		}
		if e != nil || json.Unmarshal(raw, &data) != nil || data.Total != want || strings.Contains(string(raw), "root") {
			t.Fatal("folder scope", want, data.Total, e)
		}
	}
	visit(live, 2)
	a.call(t, "PATCH", "/images/"+x.Image, `{"folder_id":null}`, 204, "")
	visit(live, 1)
	visit(snapshot, 2)
	var oldAlias, newAlias uuid.UUID
	aliasOf := func(out *uuid.UUID) {
		if err := a.pool.QueryRow(t.Context(), "SELECT alias FROM share_items WHERE link=$1 AND image=$2", uuid.MustParse(live.ID), uuid.MustParse(x.Image)).Scan(out); err != nil {
			t.Fatal(err)
		}
	}
	aliasOf(&oldAlias)
	drain := func() {
		a.execStorage(t, "UPDATE share_items SET left_at=now()-interval '720 hours' WHERE owner=$1 AND NOT present")
		if err := dbgen.New(a.pool).MaintainShareHistory(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	drain()
	a.call(t, "PATCH", "/images/"+x.Image, fmt.Sprintf(`{"folder_id":%q}`, root), 204, "")
	visit(live, 2)
	aliasOf(&newAlias)
	if newAlias == oldAlias {
		t.Fatal("departed alias reused")
	}
	deletion := a.call(t, "POST", lifecycle, payload(map[string]any{"action": "trash", "image_ids": []string{y.Image}}), 200, "")
	visit(live, 1)
	drain() // trash invalidation still requires an explicit owner confirmation
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "restore", "image_ids": []string{y.Image}, "trash_id": deletion.Trash}), 200, "")
	visit(snapshot, 1)
	visit(live, 1)
	fresh := a.publish(t, "c", nested)
	visit(live, 1)
	a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"create","kind":"image","images":[%q],"options":{"download":"view","strip":true,"nsfw":false}}`, fresh.Image), 200, "")
	var alias string
	if e := a.pool.QueryRow(t.Context(), "select alias::text from share_items where link=$1 and image=$2", uuid.MustParse(live.ID), uuid.MustParse(fresh.Image)).Scan(&alias); e != nil {
		t.Fatal(e)
	}
	live = a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"confirm","id":%q,"version":%d,"item":%q,"content":%q,"adult":false}`, live.ID, live.Version, alias, fresh.Content), 200, "")
	visit(live, 2)
	visit(snapshot, 1)
	rotated := a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"rotate","id":%q,"version":%d}`, live.ID, live.Version), 200, "")
	if rotated.Slug == live.Slug || len(rotated.Slug) != 52 {
		t.Fatal("rotation")
	}
	visit(rotated, 2)
	a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"edit","id":%q,"version":%d,"options":{"download":"preview","strip":true,"nsfw":false},"password":"updated"}`, rotated.ID, rotated.Version), 200, "")
	gate, e := dbgen.New(a.pool).ShareGate(t.Context(), dbgen.ShareGateParams{Slug: rotated.Slug, Operation: "page", Env: "development"})
	if e != nil || gate.Secret == "" || gate.Secret == "updated" || gate.Version <= rotated.Version {
		t.Fatal("password reset", e)
	}
}

func TestDownloadReauthorizesEachItem(t *testing.T) {
	a := newStorageTest(t)
	item := a.publish(t, "d", "")
	link := a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"create","kind":"image","images":[%q],"password":"four","options":{"download":"preview","strip":true,"allow_save":false,"nsfw":false}}`, item.Image), 200, "")
	u := gallery.NewUploader(&platform.GalleryConfig{Environment: "development", SigningKey: strings.Repeat("A", 43)})
	u.ShareDelivery(nil, "fixture")
	q := dbgen.New(a.pool)
	var alias uuid.UUID
	if err := a.pool.QueryRow(t.Context(), "SELECT alias FROM share_items WHERE link=$1", uuid.MustParse(link.ID)).Scan(&alias); err != nil {
		t.Fatal(err)
	}
	r := gallery.GuestRequest{Action: "visit", Slug: link.Slug, Password: "four"}
	check := func(gate string) string {
		t.Helper()
		raw, err := u.Guest(t.Context(), q, r, false)
		if err != nil {
			t.Fatal(err)
		}
		data, err := json.Marshal(raw)
		var response struct {
			Gate  string `json:"gate"`
			Proof string `json:"proof"`
			Items []struct {
				Grant string `json:"grant"`
			} `json:"items"`
		}
		if err != nil || json.Unmarshal(data, &response) != nil || response.Gate != gate {
			t.Fatalf("%s: wanted gate %q, got %q", r.Action, gate, response.Gate)
		}
		if gate == "" && (len(response.Items) != 1 || response.Items[0].Grant == "") || gate != "" && len(response.Items) != 0 {
			t.Fatal("invalid grant scope")
		}
		return response.Proof
	}
	r.Proof = check("")
	r.Password = ""
	r.Action, r.Asset = "download", &alias
	check("")
	r.Action = "save"
	check("missing")
	r.Action = "download"
	a.execStorage(t, "UPDATE gallery_shares SET version=version+1 WHERE owner=$1")
	check("password")
	r.Password = "four"
	r.Proof = check("")
	r.Password = ""
	a.execStorage(t, "UPDATE gallery_shares SET download='view' WHERE owner=$1")
	check("missing")
	a.execStorage(t, "UPDATE gallery_shares SET download='preview',nsfw=true WHERE owner=$1")
	check("adult")
	for _, phase := range []string{"restricted", "paused", "revoked"} {
		a.execStorage(t, "UPDATE gallery_shares SET phase=$2 WHERE owner=$1", phase)
		check(phase)
	}
}
