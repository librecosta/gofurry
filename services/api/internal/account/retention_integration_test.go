//go:build integration

package account

import (
	"context"
	"fmt"
	"testing"
	"time"

	identity "github.com/librecosta/identity-go"
)

const lifecycle = "/images/lifecycle"
const manifest = "/images/manifest"

func (a storageTest) destroy(t *testing.T, ids []string, status int) {
	t.Helper()
	opts := map[string]any{"action": "destroy", "preview": true, "image_ids": ids}
	opts["snapshot"] = a.call(t, "POST", lifecycle, payload(opts), 200, "").Snapshot
	delete(opts, "preview")
	code := ""
	if status == 503 {
		code = "gallery_unavailable"
	}
	a.call(t, "POST", lifecycle, payload(opts), status, code)
}
func (a storageTest) emptyTrash(t *testing.T) {
	t.Helper()
	snap := a.call(t, "POST", lifecycle, `{"action":"empty","preview":true}`, 200, "").Snapshot
	a.call(t, "POST", lifecycle, payload(map[string]string{"action": "empty", "snapshot": snap}), 200, "")
}

func TestRetentionTree(t *testing.T) {
	a := newStorageTest(t)
	parent := a.call(t, "POST", folderPath, `{"name":"photo"}`, 200, "").ID
	child := a.call(t, "POST", folderPath, payload(map[string]string{"name": "山", "parent_id": parent}), 200, "").ID
	one, two := a.publish(t, "a", child), a.publish(t, "b", parent)
	a.call(t, "POST", "/images/protection", payload(map[string]any{"protected": true, "image_ids": []string{one.Image}}), 200, "")
	pending := a.call(t, "POST", "/uploads", uploadBody("e", 123, child), 200, "")
	opts := map[string]any{"action": "trash", "folder_ids": []string{parent, child}, "image_ids": []string{one.Image}}
	saved := a.call(t, "POST", lifecycle, payload(opts), 200, "")
	if saved.Trash == "" {
		t.Fatal("no deletion identity")
	}
	a.space(t, 2e9, 2400, 0)
	if a.call(t, "GET", "/uploads/"+pending.Upload, "", 200, "").State != "cancelled" {
		t.Fatal("pending")
	}
	sum := a.call(t, "GET", "/storage?summary=true", "", 200, "")
	if sum.TrashBytes != 2400 || sum.ProtectedBytes != 1200 || sum.UploadedFiles != 2 || sum.FolderCount != 0 || *sum.TotalCount != 0 {
		t.Fatal("trash accounting")
	}
	if a.call(t, "POST", "/uploads", uploadBody("a", 1200, ""), 200, "").Location != "trash" {
		t.Fatal("duplicate")
	}
	access := "/images/" + one.Image + "/access?variant=original&content_id=" + one.Content
	a.call(t, "GET", access, "", 404, "image_not_found")
	a.call(t, "GET", access+"&scope=trash", "", 200, "")
	other := newStorageTest(t)
	other.call(t, "GET", access+"&scope=trash", "", 404, "image_not_found")
	other.call(t, "POST", lifecycle, payload(opts), 409, "gallery_changed")
	roots := a.call(t, "POST", manifest, `{"scope":"trash"}`, 200, "")
	if len(roots.Items) != 1 || roots.Items[0].ID != parent {
		t.Fatal("trash grouping")
	}
	nested := a.call(t, "POST", manifest, payload(map[string]string{"scope": "trash", "parent_id": child}), 200, "")
	if len(nested.Items) != 1 || len(nested.Items[0].Path) != 2 || nested.Items[0].Content != one.Content {
		t.Fatal("missing path")
	}
	listPage := a.call(t, "POST", manifest, payload(map[string]any{"scope": "trash", "parent_id": child, "thumbnails": true}), 200, "")
	if len(listPage.Thumbnails) != 1 || listPage.Thumbnails[one.Content].URL == "" || len(nested.Thumbnails) != 0 {
		t.Fatal("thumbnail must be limited to the interactive page")
	}
	a.call(t, "POST", manifest, `{"scope":"all","thumbnails":true}`, 400, "invalid_request")
	if a.call(t, "POST", manifest, `{"scope":"all"}`, 200, "").Count != 0 || a.call(t, "POST", manifest, `{"scope":"all","include_trash":true}`, 200, "").Count != 2 {
		t.Fatal("export isolation")
	}
	a.call(t, "POST", folderPath, `{"name":"PHOTO"}`, 200, "")
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "restore", "image_ids": []string{one.Image}, "trash_id": saved.Trash}), 200, "")
	list := a.call(t, "POST", manifest, `{"scope":"all"}`, 200, "")
	if list.Count != 1 || len(list.Items) != 4 {
		t.Fatal("selective restore")
	}
	a.call(t, "GET", access, "", 200, "")
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "restore", "folder_ids": []string{parent}}), 200, "")
	if a.call(t, "POST", manifest, payload(map[string]any{"scope": "selected", "folder_ids": []string{parent, child}, "image_ids": []string{two.Image}}), 200, "").Count != 1 {
		t.Fatal("overlap")
	}
	a.space(t, 2e9, 2400, 0)
}

func TestRetentionExpiry(t *testing.T) {
	a := newStorageTest(t)
	item := a.publish(t, "a", "")
	a.call(t, "DELETE", "/images/"+item.Image, "", 204, "")
	a.ConfigureGallery("development", &recordedDeletes{})
	for i, age := range []string{"719 hours", "720 hours"} {
		a.execStorage(t, "UPDATE gallery_images SET deleted_at=now()-$2::interval WHERE user_id=$1", age)
		if err := a.maintainRetention(t.Context()); err != nil {
			t.Fatal(err)
		}
		a.space(t, 2e9, int64(1200*(1-i)), 0)
	}
	if err := a.maintainRetention(t.Context()); err != nil {
		t.Fatal(err)
	}
	if a.call(t, "GET", "/storage", "", 200, "").UploadedFiles != 1 {
		t.Fatal("refunded weekly")
	}
}

func TestRetentionOverage(t *testing.T) {
	a := newStorageTest(t)
	first, last := a.publish(t, "a", ""), a.publish(t, "b", "")
	a.setUsed(t, 2e9+1)
	read := func() intentResult { return a.call(t, "POST", manifest, `{"scope":"plan"}`, 200, "") }
	for _, day := range []int{179, 180, 210} {
		a.execStorage(t, "UPDATE storage_overages SET started_at=now()-$2*interval '24 hours',review_at=now() WHERE user_id=$1", day)
		rows := read()
		if len(rows.Items) != 1 || rows.Items[0].ID != last.Image || (rows.Items[0].Pending != nil) != (day >= 180) {
			t.Fatal(day, "wrong candidate")
		}
	}
	a.execStorage(t, "UPDATE gallery_images SET pending_since=now()-interval '31 days' WHERE user_id=$1 AND pending_since IS NOT NULL")
	a.call(t, "POST", "/images/protection", payload(map[string]any{"protected": true, "image_ids": []string{last.Image}}), 200, "")
	item := read().Items[0]
	if item.ID != first.Image || item.Pending == nil || time.Since(*item.Pending) > time.Minute {
		t.Fatal("inherited deadline")
	}
	a.call(t, "GET", "/images/"+first.Image+"/access?variant=original&scope=pending&content_id="+first.Content, "", 200, "")
	a.setUsed(t, 2400)
	if len(read().Items) != 0 || len(a.call(t, "GET", "/images", "", 200, "").Images) != 2 {
		t.Fatal("recovery")
	}
}

func TestTrashConfirmationAndRestoreRaces(t *testing.T) {
	a := newStorageTest(t)
	b := a
	b.handle = galleryLogin(t, a.Service, a.id)
	item := a.publish(t, "a", "")
	ids := []string{item.Image}
	a.call(t, "POST", "/images/protection", payload(map[string]any{"protected": true, "image_ids": ids}), 200, "")
	trash := func() string {
		return a.call(t, "POST", lifecycle, payload(map[string]any{"action": "trash", "image_ids": ids}), 200, "").Trash
	}
	preview := func() string {
		return a.call(t, "POST", lifecycle, payload(map[string]any{"action": "purge", "image_ids": ids, "preview": true}), 200, "").Snapshot
	}
	opts := func(op, field, value string) string {
		return payload(map[string]any{"action": op, field: value, "image_ids": ids})
	}
	first := trash()
	stale := preview()
	a.call(t, "POST", lifecycle, opts("restore", "trash_id", first), 200, "")
	second := trash()
	a.call(t, "POST", lifecycle, opts("purge", "snapshot", stale), 409, "gallery_changed")
	a.call(t, "POST", lifecycle, opts("restore", "trash_id", first), 409, "gallery_changed")
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "purge", "image_ids": ids}), 400, "invalid_request")
	snap := preview()
	done := make(chan int, 1)
	go func() { done <- b.send(t, "POST", lifecycle, opts("restore", "trash_id", second)).Code }()
	purge := a.send(t, "POST", lifecycle, opts("purge", "snapshot", snap)).Code
	restored := <-done
	if !(purge == 200 && restored == 409 || purge == 409 && restored == 200) {
		t.Fatal("competing actions", purge, restored)
	}
	if restored == 200 {
		a.space(t, 2e9, 1200, 0)
		a.call(t, "GET", "/images/"+item.Image+"/access?variant=preview", "", 200, "")
		trash()
		a.emptyTrash(t)
	}
	r := a.call(t, "GET", "/storage?summary=true", "", 200, "")
	if r.Used != 0 || r.TrashBytes != 0 || r.ProtectedFiles != 0 || r.UploadedBytes != 1200 || r.UploadedFiles != 1 {
		t.Fatal("purge accounting")
	}
	a.emptyTrash(t)
	a.space(t, 2e9, 0, 0)
}

func TestRetentionNotificationAndIndependentExpiry(t *testing.T) {
	a := newStorageTest(t)
	a.ConfigureGallery("development", &recordedDeletes{})
	first := a.publish(t, "a", "")
	second := a.publish(t, "b", "")
	a.setUsed(t, 2e9+1)
	a.execStorage(t, `UPDATE storage_overages SET started_at=now()-interval '211 days',review_at=now() WHERE user_id=$1`)
	a.execStorage(t, `UPDATE storage_reminders SET due_at=o.started_at+r.day_number*interval '24 hours'
 FROM storage_overages o JOIN storage_reminders r ON r.episode_id=o.id
 WHERE o.user_id=$1 AND storage_reminders.episode_id=o.id AND storage_reminders.day_number=r.day_number`)
	run := func() {
		t.Helper()
		if err := a.maintainRetention(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	run()
	a.execStorage(t, "UPDATE gallery_images SET pending_since=now()-interval '31 days' WHERE user_id=$1 AND pending_since IS NOT NULL")
	a.notifyStorage = func(context.Context, identity.StorageNotice) (identity.Submission, error) {
		t.Fatal("stale mail replayed")
		return identity.Submission{}, nil
	}
	checkStorageMail(t, a)
	a.execStorage(t, "UPDATE storage_overages SET review_at=now() WHERE user_id=$1")
	run()
	run()
	var total, blocked, sent int
	if err := a.pool.QueryRow(t.Context(), `SELECT count(*),count(*) FILTER(WHERE attempts=0 AND visible_at IS NOT NULL AND mail_state='cancelled' AND blocked_reason='stale'),
 count(email_accepted_at) FROM storage_reminders r JOIN storage_overages o ON r.episode_id=o.id WHERE o.user_id=$1`, a.id).Scan(&total, &blocked, &sent); err != nil || total != 7 || blocked != 7 || sent != 0 {
		t.Fatal("notification gate", total, blocked, sent, err)
	}
	a.execStorage(t, "INSERT INTO inbox_preferences(owner,announcements,updates) VALUES($1,NULL,NULL)")
	if err := a.pool.QueryRow(t.Context(), `SELECT count(DISTINCT day_number),count(*) FROM inbox_visible($1) WHERE topic='storage' AND resolved_at IS NULL AND expires_at IS NULL`, a.id).Scan(&total, &blocked); err != nil || total != 7 || blocked != 7 {
		t.Fatal("mandatory inbox nodes", total, blocked, err)
	}
	a.emptyTrash(t)
	rows := a.call(t, "POST", manifest, `{"scope":"pending"}`, 200, "")
	if rows.Count != 1 || rows.Items[0].ID != second.Image {
		t.Fatal("pending was purged")
	}
	if a.call(t, "POST", manifest, `{"scope":"all"}`, 200, "").Count != 2 {
		t.Fatal("export omitted pending")
	}
	if a.call(t, "POST", "/uploads", uploadBody("b", 1200, ""), 200, "").Location != "pending" {
		t.Fatal("pending duplicate")
	}
	a.call(t, "DELETE", "/images/"+first.Image, "", 204, "")
	sum := a.call(t, "GET", "/storage?summary=true", "", 200, "")
	if sum.PlanCount != 0 || sum.TrashBytes != 1200 || sum.OverSince == nil || sum.Used != 2e9+1 {
		t.Fatal("excess selection")
	}
	a.emptyTrash(t)
	if err := a.pool.QueryRow(t.Context(), `SELECT count(*) FROM storage_reminders r JOIN storage_overages o ON r.episode_id=o.id
 WHERE o.user_id=$1 AND r.cancelled_at IS NOT NULL AND r.retry_at IS NULL`, a.id).Scan(&total); err != nil || total != 7 {
		t.Fatal("reminders not cancelled", err)
	}
	if err := a.pool.QueryRow(t.Context(), `SELECT count(*) FROM inbox_visible($1) WHERE topic='storage' AND expires_at=resolved_at+interval '4320 hours'`, a.id).Scan(&total); err != nil || total != 7 {
		t.Fatal("resolved reminders", total, err)
	}
	a.call(t, "GET", "/images/"+second.Image+"/access?variant=original", "", 200, "")
}

func TestTrashDetachedPathsAndPaging(t *testing.T) {
	a := newStorageTest(t)
	parent := a.call(t, "POST", folderPath, `{"name":"旅行"}`, 200, "").ID
	one := a.publish(t, "a", parent)
	a.call(t, "DELETE", "/images/"+one.Image, "", 204, "")
	a.call(t, "DELETE", folderPath+"/"+parent, "", 204, "")
	opts := map[string]any{"action": "purge", "folder_ids": []string{parent}, "preview": true}
	opts["snapshot"] = a.call(t, "POST", lifecycle, payload(opts), 200, "").Snapshot
	delete(opts, "preview")
	a.call(t, "POST", lifecycle, payload(opts), 200, "")
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "restore", "image_ids": []string{one.Image}}), 200, "")
	saved := a.call(t, "POST", manifest, `{"scope":"all"}`, 200, "")
	if len(saved.Items) != 2 || saved.Items[0].ID != one.Image || saved.Items[0].Path[0].Name != "旅行" {
		t.Fatal("missing ancestor")
	}
	a.execStorage(t, `INSERT INTO gallery_folders(user_id,name,sort_order) SELECT $1,'旅行'||n,n FROM generate_series(1,200)n`)
	var after string
	n := 0
	for {
		req := map[string]string{"scope": "all"}
		if after != "" {
			req["after"] = after
		}
		page := a.call(t, "POST", manifest, payload(req), 200, "")
		for _, entry := range page.Items {
			if entry.ID <= after {
				t.Fatal("duplicate keyset")
			}
			after = entry.ID
		}
		n += len(page.Items)
		if len(page.Items) < 100 {
			break
		}
		if page.Marker != after {
			t.Fatal("missing cursor")
		}
	}
	if n != 202 {
		t.Fatal("empty folders", n)
	}
}

func TestTrashCompetesWithPublication(t *testing.T) {
	for _, replace := range []bool{false, true} {
		t.Run(fmt.Sprint(replace), func(t *testing.T) {
			a := newStorageTest(t)
			other := a
			other.handle = galleryLogin(t, a.Service, a.id)
			folder := a.call(t, "POST", folderPath, `{"name":"X"}`, 200, "").ID
			body := uploadBody("a", 1200, folder)
			if replace {
				body = replacement(a.publish(t, "b", folder), "c", 1200)
			}
			g := a.call(t, "POST", "/uploads", body, 200, "")
			ready := make(chan int, 1)
			go func() { ready <- other.send(t, "POST", "/uploads/"+g.Upload+"/complete", receiptBody(g, nil)).Code }()
			a.call(t, "DELETE", folderPath+"/"+folder, "", 204, "")
			code := <-ready
			if code != 409 && code != 200 {
				t.Fatal(code)
			}
			r := a.call(t, "GET", "/storage?summary=true", "", 200, "")
			var expected int64
			if code == 200 || replace {
				expected = 1200
			}
			if r.Reserved != 0 || r.Used != expected || r.TrashBytes != expected || *r.TotalCount != 0 {
				t.Fatal("publication escaped trash")
			}
			a.emptyTrash(t)
			a.space(t, 2e9, 0, 0)
		})
	}
}

func TestTrashDeletionOrder(t *testing.T) {
	a := newStorageTest(t)
	one := a.publish(t, "a", "")
	a.call(t, "DELETE", "/images/"+one.Image, "", 204, "")
	// The oldest ID is deleted most recently. All 201 folders tie.
	a.execStorage(t, `INSERT INTO gallery_folders(user_id,name,sort_order,deleted_at,trash_id)
 SELECT $1,'旅行'||n,n,now()-interval '1 day',uuidv7() FROM generate_series(1,201)n`)
	page := a.call(t, "POST", manifest, `{"scope":"trash"}`, 200, "")
	if len(page.Items) != 100 || page.Items[0].ID != one.Image || page.Marker == "" {
		t.Fatal("default order")
	}
	asc := a.call(t, "POST", manifest, `{"scope":"trash","descending":false}`, 200, "")
	if len(asc.Items) != 100 || asc.Items[0].ID == one.Image || asc.Items[0].ID >= asc.Items[1].ID {
		t.Fatal("oldest first")
	}
	a.call(t, "POST", manifest, `{"scope":"trash","after":"bad"}`, 400, "invalid_request")
	boundary := page.Items[99].ID
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "restore", "folder_ids": []string{boundary}}), 200, "")
	var previous string
	total := 0
	for {
		for _, item := range page.Items {
			if total > 1 && previous <= item.ID {
				t.Fatal("duplicate or unstable tie", total)
			}
			total++
			previous = item.ID
		}
		if page.Marker == "" {
			break
		}
		page = a.call(t, "POST", manifest, payload(map[string]any{"scope": "trash", "after": page.Marker}), 200, "")
	}
	if total != 202 {
		t.Fatal("keyset lost items after boundary restore", total)
	}
}

func TestLargeRetainedTree(t *testing.T) {
	a := newStorageTest(t)
	root := a.call(t, "POST", folderPath, `{"name":"root"}`, 200, "").ID
	parent := root
	for i := range 14 {
		parent = a.call(t, "POST", folderPath, fmt.Sprintf(`{"name":"L%d","parent_id":%q}`, i, parent), 200, "").ID
	}
	a.execStorage(t, `INSERT INTO gallery_folders(user_id,parent_id,name,sort_order)
 SELECT $1,$2::text::uuid,'leaf'||n,n FROM generate_series(1,200)n`, parent)
	// Exercise the real accounting triggers and all manifest pages without
	// storing any image bytes or relying on a running object store.
	a.execStorage(t, `INSERT INTO gallery_uploads(id,image_id,content_id,user_id,folder_id,original_filename,resources,environment,issued_at,expires_at,confirm_before)
 SELECT uuidv7(),img,content,user_id,id,'写真.webp', jsonb_object_agg(variant,jsonb_build_object('key','gallery/'||user_id||'/'||content||'/'||variant||'.webp',
 'mime','image/webp','bytes',1200,'width',1,'height',1,'sha256',repeat(md5(content::text),2))),
 'development',now(),now()+interval '15 minutes',now()+interval '30 minutes'
 FROM (SELECT uuidv7() AS img,uuidv7() AS content,f.user_id,f.id FROM gallery_folders f CROSS JOIN generate_series(1,10)n
 WHERE f.user_id=$1 AND f.name LIKE 'leaf%') t
 CROSS JOIN unnest(ARRAY['original','thumbnail','preview'])variant GROUP BY img,content,user_id,id`)
	a.execStorage(t, `INSERT INTO gallery_images(id,content_id,user_id,folder_id,original_filename,resources)
 SELECT image_id,content_id,user_id,folder_id,original_filename,resources FROM gallery_uploads WHERE user_id=$1`)
	a.execStorage(t, `UPDATE gallery_uploads SET state='confirmed' WHERE user_id=$1`)
	x := a.call(t, "POST", "/tags", `{"name":"Sky"}`, 200, "").ID
	y := a.call(t, "POST", "/tags", `{"name":"Moon"}`, 200, "").ID
	a.execStorage(t, `INSERT INTO gallery_image_tags SELECT i.user_id,i.id,t.id FROM gallery_images i JOIN gallery_tags t USING(user_id) WHERE i.user_id=$1`)
	query := "/images?limit=100&tags=" + x + "," + y
	for _, suffix := range []string{"&page=20", "&include_stats=true"} {
		page := a.call(t, "GET", query+suffix, "", 200, "")
		if len(page.Images) != 100 {
			t.Fatal("missing large page")
		}
		if page.Next != "" {
			next := a.call(t, "GET", query+"&cursor="+page.Next, "", 200, "")
			if len(next.Images) != 100 || next.Images[0].ID == page.Images[0].ID {
				t.Fatal("continuation")
			}
		}
	}
	before := time.Now()
	after, last := "", ""
	total := 0
	for {
		page := a.call(t, "POST", manifest, payload(map[string]string{"scope": "all", "after": after}), 200, "")
		for _, entry := range page.Items {
			if entry.ID <= last || entry.Content != "" && len(entry.Path) != 16 {
				t.Fatal("unstable manifest or lost folder")
			}
			last = entry.ID
			total++
		}
		if page.Marker == "" {
			break
		}
		after = page.Marker
	}
	if total != 2215 {
		t.Fatal(total)
	}
	t.Log("23 manifest pages", time.Since(before))
	before = time.Now()
	ids := []string{root, parent}
	a.call(t, "POST", "/images/protection", payload(map[string]any{"protected": true, "folder_ids": ids}), 200, "")
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "trash", "folder_ids": ids}), 200, "")
	if len(a.call(t, "GET", query, "", 200, "").Images) != 0 {
		t.Fatal("trash leaked into tag filter")
	}
	sum := a.call(t, "GET", "/storage?summary=true", "", 200, "")
	if sum.ProtectedFiles != 2000 || sum.TrashBytes != 2400000 || sum.Used != 2400000 || sum.FolderCount != 0 {
		t.Fatal("trash accounting")
	}
	a.call(t, "POST", lifecycle, payload(map[string]any{"action": "restore", "folder_ids": []string{root}}), 200, "")
	sum = a.call(t, "GET", "/storage?summary=true", "", 200, "")
	if sum.UploadedFiles != 2000 || sum.Used != 2400000 || sum.TrashBytes != 0 || sum.FolderCount != 215 || *sum.TotalCount != 2000 {
		t.Fatal("restore accounting")
	}
	t.Log("recursive protection, trash, restore and summary", time.Since(before))
}

func TestConfirmCancelRace(t *testing.T) {
	a := newStorageTest(t)
	b := a
	b.handle = galleryLogin(t, a.Service, a.id)
	pending := a.call(t, "POST", "/uploads", uploadBody("a", 1200, ""), 200, "")
	path := "/uploads/" + pending.Upload
	done := make(chan int, 1)
	go func() { done <- b.send(t, "DELETE", path, "").Code }()
	confirmed := a.send(t, "POST", path+"/complete", receiptBody(pending, nil)).Code
	cancelled := <-done
	var files int64
	switch {
	case confirmed == 200 && cancelled == 409:
		files = 1
	case confirmed == 409 && cancelled == 204:
	default:
		t.Fatal(confirmed, cancelled)
	}
	sum := a.call(t, "GET", "/storage", "", 200, "")
	if sum.Reserved != 0 || sum.PendingFiles != 0 || sum.Used != files*1200 || sum.UploadedFiles != files || sum.UploadedBytes != files*1200 {
		t.Fatal("inconsistent settlement")
	}
}

func TestTrashRestoreAndExpiry(t *testing.T) {
	a := newStorageTest(t)
	a.ConfigureGallery("development", &recordedDeletes{})
	folder := a.call(t, "POST", folderPath, `{"name":"before"}`, 200, "").ID
	base := a.publish(t, "a", folder)
	g := a.call(t, "POST", "/uploads", replacement(base, "b", 900), 200, "")
	a.call(t, "POST", "/uploads/"+g.Upload+"/complete", receiptBody(g, nil), 200, "")
	path := "/images/" + base.Image
	restore := payload(map[string]any{"action": "restore", "image_ids": []string{base.Image}})
	a.call(t, "DELETE", path, "", 204, "")
	a.call(t, "PATCH", folderPath+"/"+folder, `{"name":"renamed"}`, 200, "")
	a.call(t, "POST", lifecycle, restore, 200, "")
	page := a.call(t, "POST", manifest, `{"scope":"all"}`, 200, "")
	found := false
	for _, item := range page.Items {
		if item.ID == base.Image && item.Content == g.Content && len(item.Path) == 1 && item.Path[0].Name == "renamed" {
			found = true
		}
	}
	if len(page.Items) != 2 || !found {
		t.Fatal("wrong content or ancestor after restore")
	}
	a.call(t, "DELETE", path, "", 204, "")
	a.execStorage(t, `UPDATE gallery_images SET deleted_at=now()-interval '720 hours' WHERE user_id=$1`)
	done := make(chan error, 1)
	go func() { done <- a.maintainRetention(t.Context()) }()
	restored := a.send(t, "POST", lifecycle, restore)
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if err := a.maintainRetention(t.Context()); err != nil {
		t.Fatal(err)
	}
	grant := path + "/access?variant=original&content_id=" + g.Content
	switch restored.Code {
	case 200:
		a.call(t, "GET", grant, "", 200, "")
		a.space(t, 2e9, 900, 0)
	case 409:
		a.call(t, "GET", grant, "", 404, "image_not_found")
		a.space(t, 2e9, 0, 0)
	default:
		t.Fatal(restored.Code)
	}
}
