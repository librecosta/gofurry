//go:build integration

package account

import (
	"fmt"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"uuid"
)

// A temporary pre-migration relation shadows the fixture table. Execute the
// actual Up SQL, including the partition for each owner's virtual root.
func TestGalleryFolderOrderMigration(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	raw, err := os.ReadFile("../../migrations/202612280001_gallery_folder_order.sql")
	if err != nil {
		t.Fatal(err)
	}
	up, _, _ := strings.Cut(string(raw), "-- +goose Down")
	_, err = tx.Exec(ctx, `CREATE TEMP TABLE gallery_folders(id uuid PRIMARY KEY DEFAULT uuidv7(), user_id uuid, parent_id uuid,name text);
        INSERT INTO gallery_folders(user_id,name)
        SELECT owner, title FROM (values (uuidv7()),(uuidv7())) AS users(owner)
        CROSS JOIN (values ('z'),('A'),('图片')) AS names(title);
        INSERT INTO gallery_folders(user_id,parent_id,name)
        SELECT user_id,id,title FROM gallery_folders CROSS JOIN (values ('x'),('a')) AS names(title);
        CREATE TEMP TABLE expected AS SELECT *,row_number() OVER(PARTITION BY user_id,parent_id ORDER BY name,id) AS n FROM gallery_folders;`+up)
	if err != nil {
		t.Fatal(err)
	}
	var n int
	err = tx.QueryRow(ctx, `SELECT count(*) FROM expected e JOIN gallery_folders f USING(id,user_id,name)
        WHERE f.parent_id IS NOT DISTINCT FROM e.parent_id AND f.sort_order=e.n*1024`).Scan(&n)
	if err != nil || n != 18 {
		t.Fatal("migration changed sibling order or membership", n, err)
	}
}

func TestGalleryFolderOrdering(t *testing.T) {
	s, app := galleryFixture(t)
	ctx := t.Context()
	user := uuid.NewV7()
	first, second, foreign := galleryLogin(t, s, user), galleryLogin(t, s, user), galleryLogin(t, s, uuid.NewV7())
	send := folderClient(t, s, app)
	call := func(handle, method, id, body string, want int) folderResponse {
		t.Helper()
		status, out := send(handle, method, id, body)
		if status != want {
			t.Errorf("%s want %d got %d %s", method, want, status, out.Error.Message)
		}
		return out
	}
	create := func(name string) string { return call(first, "POST", "", fmt.Sprintf(`{"name":%q}`, name), 200).ID }
	before := func(id string) string { return fmt.Sprintf(`{"parent_id":null,"before_id":%q}`, id) }
	after := func(id string) string { return fmt.Sprintf(`{"parent_id":null,"after_id":%q}`, id) }
	inside := func(id string) string { return fmt.Sprintf(`{"parent_id":%q}`, id) }
	move := func(id, body string) { t.Helper(); call(first, "PATCH", id, body, 200) }
	check := func(parent string, want ...string) {
		t.Helper()
		var got []string
		for _, r := range call(second, "GET", "", "", 200).Folders {
			if (parent == "" && r.ParentID == nil) || (r.ParentID != nil && r.ParentID.String() == parent) {
				got = append(got, r.ID.String())
			}
		}
		if !slices.Equal(got, want) {
			t.Fatalf("order: got %v, want %v", got, want)
		}
	}
	key := func(id string) int64 {
		var v int64
		if err := s.pool.QueryRow(ctx, "select sort_order from gallery_folders where id=$1", uuid.MustParse(id)).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	z, a, b := create("Z"), create("A"), create("B")
	check("", z, a, b)
	move(b, before(z))
	check("", b, z, a)
	move(b, after(z))
	check("", z, b, a)
	if key(b) != 1536 || key(a) != 2048 {
		t.Fatal("midpoint")
	}
	var beforeWrite, afterWrite string
	version := func(out *string) {
		if err := s.pool.QueryRow(ctx, "select xmin::text from gallery_folders where id=$1", uuid.MustParse(b)).Scan(out); err != nil {
			t.Fatal(err)
		}
	}
	version(&beforeWrite)
	move(b, before(a))
	move(b, after(z))
	move(b, `{"parent_id":null}`)
	version(&afterWrite)
	if beforeWrite != afterWrite {
		t.Fatal("no-op wrote a row")
	}
	move(b, after(a))
	check("", z, a, b)
	move(a, inside(z))
	move(b, inside(z))
	check(z, a, b)
	move(b, fmt.Sprintf(`{"parent_id":%q,"before_id":%q}`, z, a))
	check(z, b, a)
	call(first, "PATCH", z, before(z), 400)
	call(first, "PATCH", z, before(a), 404)
	call(first, "PATCH", a, fmt.Sprintf(`{"parent_id":null,"after_id":%q,"before_id":%q}`, z, b), 400)
	call(first, "PATCH", b, `{"parent_id":null,"after_id":null}`, 400)
	call(first, "PATCH", b, `{"before_id":"not-an-id"}`, 400)
	call(first, "PATCH", b, `{"sort_order":1}`, 400)
	other := call(foreign, "POST", "", `{"name":"other"}`, 200).ID
	call(first, "PATCH", a, before(other), 404)
	move(b, before(z))
	check("", b, z)
	move(a, after(z))
	check("", b, z, a)
	gone := create("gone")
	call(first, "DELETE", gone, "", 204)
	call(first, "PATCH", b, before(gone), 404)
	child := create("A2")
	move(child, inside(z))
	// Force an exhausted interval, then fail the last UPDATE on a name conflict.
	if _, err := s.pool.Exec(ctx, "update gallery_folders set sort_order=1 where id=$1", uuid.MustParse(b)); err != nil {
		t.Fatal(err)
	}
	call(first, "PATCH", child, fmt.Sprintf(`{"parent_id":null,"before_id":%q,"name":"Z"}`, b), 409)
	if key(b) != 1 {
		t.Fatal("rebalance committed on conflict")
	}
	check(z, child)
	head := b
	for i := 0; i < 14; i++ {
		next := create(fmt.Sprintf("new%d", i))
		move(next, before(head))
		if key(next) >= key(head) {
			t.Fatal("spacing exhausted")
		}
		head = next
	}
	if key(child) != 1024 {
		t.Fatal("unrelated sibling group changed")
	}
	if _, err := s.pool.Exec(ctx, "update gallery_folders set sort_order=9223372036854775807 where id=$1", uuid.MustParse(a)); err != nil {
		t.Fatal(err)
	}
	last := create("overflow")
	if key(last) <= key(a) {
		t.Fatal("overflow append")
	}
	var wg sync.WaitGroup
	wg.Go(func() { call(first, "PATCH", last, after(z), 200) })
	wg.Go(func() { call(second, "PATCH", head, after(z), 200) })
	wg.Go(func() { call(first, "POST", "", `{"name":"concurrent"}`, 200) })
	wg.Wait()
	fresh := galleryLogin(t, s, user)
	rows := call(fresh, "GET", "", "", 200).Folders
	seen := map[string]bool{}
	var previous int64
	for i, row := range rows {
		id := row.ID.String()
		if seen[id] {
			t.Fatal("duplicate row")
		}
		seen[id] = true
		if row.ParentID != nil {
			continue
		}
		if key(id) <= previous {
			t.Fatal("unstable concurrent order")
		}
		previous = key(id)
		if id == z && (i+2 >= len(rows) || !slices.Contains([]string{head, last}, rows[i+1].ID.String()) || !slices.Contains([]string{head, last}, rows[i+2].ID.String())) {
			t.Fatal("lost concurrent move")
		}
	}
	if len(seen) != 20 || !seen[z] {
		t.Fatal("missing folder", len(seen))
	}
}
