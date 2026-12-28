//go:build integration

package account

import (
	"fmt"
	"testing"
	"time"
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
	a.execStorage(t, "UPDATE storage_reminders SET retry_at=now() WHERE episode_id IN (SELECT id FROM storage_overages WHERE user_id=$1)")
	a.execStorage(t, "UPDATE storage_overages SET review_at=now() WHERE user_id=$1")
	run()
	run()
	var total, blocked, sent int
	if err := a.pool.QueryRow(t.Context(), `SELECT count(*),count(*) FILTER(WHERE attempts=2 AND visible_at IS NOT NULL AND blocked_reason='no_mail_provider'),
 count(email_sent_at) FROM storage_reminders r JOIN storage_overages o ON r.episode_id=o.id WHERE o.user_id=$1`, a.id).Scan(&total, &blocked, &sent); err != nil || total != 7 || blocked != 7 || sent != 0 {
		t.Fatal("notification gate", total, blocked, sent, err)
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
