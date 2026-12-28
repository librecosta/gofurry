//go:build integration

package account

import (
	"fmt"
	"testing"
	"uuid"
)

func TestGalleryBrowse(t *testing.T) {
	a := newStorageTest(t)
	read := func(query string, n int64) intentResult {
		t.Helper()
		r := a.call(t, "GET", "/images?include_stats=true"+query, "", 200, "")
		if r.TotalCount == nil || *r.TotalCount != n || r.TotalBytes == nil || *r.TotalBytes != 1200*n {
			t.Fatalf("wrong scope %q", query)
		}
		return r
	}
	read("", 0)
	read("&page=2147483647&limit=100", 0)
	other := a
	other.id = uuid.NewV7()
	other.handle = galleryLogin(t, a.Service, other.id)
	other.publish(t, "d", "")
	parent := a.call(t, "POST", folderPath, `{"name":"Art"}`, 200, "").ID
	child := a.call(t, "POST", folderPath, `{"name":"Album","parent_id":"`+parent+`"}`, 200, "").ID
	a.publish(t, "a", "")
	b := a.publish(t, "b", parent)
	a.publish(t, "c", child)
	a.call(t, "POST", "/uploads", uploadBody("d", 20, ""), 200, "")
	x := a.call(t, "POST", "/tags", `{"name":"Sky"}`, 200, "").ID
	y := a.call(t, "POST", "/tags", `{"name":"Moon"}`, 200, "").ID
	a.call(t, "PATCH", "/images/"+b.Image, fmt.Sprintf(`{"author_name":"Wolf","tag_ids":[%q,%q]}`, x, y), 200, "")
	read("", 3)
	read("&folder=root", 1)
	read("&folder="+child, 1)
	read("&folder="+parent+"&q=sky&author=wolf&host=example.org&orientation=landscape&mime=image/jpeg&tags="+x+","+y, 1)
	read("&tags="+x+","+y+"&folder=root", 0)
	other.call(t, "GET", "/images?include_stats=true&folder="+parent, "", 404, "folder_not_found")
	r := a.call(t, "GET", "/storage?summary=true", "", 200, "")
	if r.Used != 3600 || r.Reserved != 20 || r.TotalCount == nil || *r.TotalCount != 3 || r.TotalBytes == nil || *r.TotalBytes != 3600 || r.FolderCount != 2 || r.TagCount != 2 {
		t.Fatal("storage scope")
	}
	usage := a.call(t, "GET", folderPath, "", 200, "").Usage
	if len(usage) != 3 {
		t.Fatal("missing groups")
	}
	for _, group := range usage {
		if group.TotalCount != 1 || group.TotalBytes != 1200 {
			t.Fatal("not direct counts")
		}
	}
	if len(a.call(t, "GET", folderPath+"?structure_only=true", "", 200, "").Usage) != 0 {
		t.Fatal("structure refresh did a tally")
	}
	if _, err := a.pool.Exec(t.Context(), "UPDATE gallery_images SET created_at=now() WHERE user_id=$1", a.id); err != nil {
		t.Fatal(err)
	}
	for _, sort := range []string{"newest", "oldest", "size_asc", "size_desc", "name_asc", "name_desc"} {
		s := "&sort=" + sort
		all := read(s, 3)
		// Filename, bytes and timestamps are identical in this fixture.
		ascending := sort == "oldest" || sort == "size_asc" || sort == "name_asc"
		for i := 1; i < len(all.Images); i++ {
			prev, curr := all.Images[i-1].ID, all.Images[i].ID
			if prev == curr || (prev < curr) != ascending {
				t.Fatal("unstable tie", sort)
			}
		}
		front := read(s+"&limit=1", 3)
		if front.Next == "" || len(front.Images) != 1 || front.Images[0].ID != all.Images[0].ID {
			t.Fatal(sort)
		}
		next := read(s+"&limit=1&cursor="+front.Next, 3)
		plain := a.call(t, "GET", "/images?limit=1&cursor="+front.Next+s, "", 200, "")
		if plain.TotalCount != nil || plain.TotalBytes != nil || len(plain.Images) != 1 || plain.Images[0].ID != all.Images[1].ID {
			t.Fatal("cursor must not depend on stats", sort)
		}
		if len(next.Images) != 1 || next.Images[0].ID != all.Images[1].ID {
			t.Fatal("keyset", sort)
		}
		for i := 1; i <= 4; i++ {
			v := read(fmt.Sprintf("%s&page=%d&limit=1", s, i), 3)
			if v.Next != "" || i == 4 && len(v.Images) != 0 || i < 4 && (len(v.Images) != 1 || v.Images[0].ID != all.Images[i-1].ID) {
				t.Fatal("offset", sort, i)
			}
		}
	}
	for _, q := range []string{"limit=0", "limit=", "limit=101", "page=0", "page=-2", "page=3.1", "page=2147483648", "page=18446744073709551616", "page=1&cursor=", "page=1&cursor=bad", "page=", "include_stats=yes"} {
		a.call(t, "GET", "/images?"+q, "", 400, "invalid_request")
	}
	if v := a.call(t, "GET", "/images?limit=2&page=2", "", 200, ""); v.TotalBytes != nil || v.TotalCount != nil || len(v.Images) != 1 {
		t.Fatal("ordinary page")
	}
	a.call(t, "DELETE", "/images/"+b.Image, "", 204, "")
	if len(read("&page=2&limit=2", 2).Images) != 0 {
		t.Fatal("stale final page")
	}
}
