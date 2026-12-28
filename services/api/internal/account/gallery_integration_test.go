//go:build integration

package account

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"io"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallery"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	identity "github.com/librecosta/identity-go"
)

const folderPath = "/api/v1/gallery/folders"

func galleryFixture(t *testing.T) (*Service, *fiber.App) {
	t.Helper()
	s := fixture(t)
	// Substitute only the external issuer. The session, vault and locks are real.
	s.validate = func(_ context.Context, token identity.Secret, mode identity.Mode) (identity.Identity, error) {
		if mode != identity.Authoritative {
			return identity.Identity{}, errInvalid
		}
		return identity.Identity{ApplicationAccountID: string(token), ValidUntil: time.Now().Add(time.Minute)}, nil
	}
	app := fiber.New(fiber.Config{JSONEncoder: platform.MarshalJSON})
	u := gallery.NewUploader(&platform.GalleryConfig{Environment: "development", SigningKey: strings.Repeat("A", 43)})
	app.Get(folderPath, s.Private, s.WithUser(u.List))
	app.Post(folderPath, s.Private, s.WithGalleryChange(gallery.Save))
	app.Patch(folderPath+"/:id", s.Private, s.WithGalleryChange(gallery.Save))
	app.Delete(folderPath+"/:id", s.Private, s.WithGalleryChange(u.Delete))
	return s, app
}

func galleryLogin(t *testing.T, s *Service, id uuid.UUID) string {
	t.Helper()
	tok := sample(id)
	tok.AccessToken = identity.Secret(id.String())
	tok.AccessExpiresAt = time.Now().Add(10 * time.Minute)
	h, err := s.establish(t.Context(), tok, time.Now().Add(time.Minute), nil)
	if err != nil {
		t.Fatal(err)
	}
	return h
}

type folderResponse struct {
	ID      string                        `json:"id"`
	Parent  *string                       `json:"parent_id"`
	Name    string                        `json:"name"`
	Folders []dbgen.ListGalleryFoldersRow `json:"folders"`
	Error   struct {
		Message string `json:"message"`
	} `json:"error"`
}

func folderClient(t *testing.T, s *Service, app *fiber.App) func(string, string, string, string) (int, folderResponse) {
	t.Helper()
	return func(handle, method, target, body string) (int, folderResponse) {
		t.Helper()
		path := folderPath
		if target != "" {
			path += "/" + target
		}
		req := httptest.NewRequest(method, s.origin+path, strings.NewReader(body))
		req.Header.Set("Origin", s.origin)
		req.Header.Set("Content-Type", "application/json")
		if handle != "" {
			req.Header.Set("Cookie", "__Host-"+sessionCookie+"="+handle)
			req.Header.Set("X-GoFurry-Session", sessionTag(digest(handle)))
		}
		r, err := app.Test(req, fiber.TestConfig{Timeout: 5 * time.Second})
		if err != nil {
			t.Error(err)
			return 0, folderResponse{}
		}
		defer r.Body.Close()
		raw, err := io.ReadAll(r.Body)
		var out folderResponse
		if err != nil || (r.StatusCode != 204 && json.Unmarshal(raw, &out) != nil) || r.Header.Get("Cache-Control") != "private, no-store" {
			t.Errorf("%s %s: invalid private response", method, target)
		}
		return r.StatusCode, out
	}
}

func TestGalleryFolders(t *testing.T) {
	s, app := galleryFixture(t)
	ctx := t.Context()
	id := uuid.NewV7()
	first, second, other := galleryLogin(t, s, id), galleryLogin(t, s, id), galleryLogin(t, s, uuid.NewV7())
	send := folderClient(t, s, app)
	call := func(handle, method, target, body string, want int, code string) folderResponse {
		t.Helper()
		status, out := send(handle, method, target, body)
		if status != want || out.Error.Message != code {
			t.Errorf("%s %s: want %d %s, got %d %s", method, target, want, code, status, out.Error.Message)
		}
		return out
	}
	create := func(name, parent string) string {
		t.Helper()
		p := "null"
		if parent != "" {
			p = fmt.Sprintf("%q", parent)
		}
		out := call(first, "POST", "", fmt.Sprintf(`{"name":%q,"parent_id":%s}`, name, p), 200, "")
		if out.ID == "" {
			t.Fatal("missing folder")
		}
		return out.ID
	}
	move := func(target string) string { return fmt.Sprintf(`{"parent_id":%q}`, target) }
	call("", "GET", "", "", 401, "sign_in_required")
	call(strings.Repeat("a", 43), "GET", "", "", 401, "session_inactive")
	call(first, "POST", "", `{"name":"x","user_id":null}`, 400, "invalid_request")
	call(first, "POST", "", `{"name":" "}`, 400, "invalid_folder_name")
	call(first, "POST", "", `{"name":"`+strings.Repeat("猫", 65)+`"}`, 400, "invalid_folder_name")
	maxName := create(strings.Repeat("🐾", 64), "")
	call(first, "PATCH", maxName, `{"name":null}`, 400, "invalid_request")
	call(first, "PATCH", maxName, `{}`, 400, "invalid_request")
	call(first, "PATCH", maxName, `{"name":"Straße"}`, 200, "")
	call(first, "POST", "", `{"name":"STRASSE"}`, 409, "folder_name_taken")
	call(first, "DELETE", maxName, "", 204, "")
	root := create("  Cafe\u0301  ", "")
	call(first, "POST", "", `{"name":"CAFÉ"}`, 409, "folder_name_taken")
	child := create("Café", root)
	sibling := create("other", "")
	leaf := create("leaf", child)
	renamed := call(first, "PATCH", child, `{"name":"new"}`, 200, "")
	if renamed.Parent == nil || *renamed.Parent != root || renamed.Name != "new" {
		t.Fatal("rename changed parent")
	}
	call(first, "PATCH", root, move(root), 409, "folder_cycle")
	call(first, "PATCH", root, move(leaf), 409, "folder_cycle")
	call(first, "PATCH", root, `{"name":"OTHER"}`, 409, "folder_name_taken")
	call(first, "PATCH", child, move(sibling), 200, "")
	if call(first, "PATCH", child, `{"parent_id":null}`, 200, "").Parent != nil {
		t.Fatal("move to root")
	}
	call(first, "PATCH", child, move(root), 200, "")
	foreign := call(other, "POST", "", `{"name":"Café"}`, 200, "").ID
	if rows := call(other, "GET", "", "", 200, "").Folders; len(rows) != 1 || rows[0].ID.String() != foreign {
		t.Fatal("owner isolation")
	}
	call(first, "PATCH", foreign, `{"name":"stolen"}`, 404, "folder_not_found")
	call(first, "DELETE", foreign, "", 404, "folder_not_found")
	call(first, "PATCH", root, move(foreign), 404, "folder_not_found")
	call(first, "POST", "", `{"name":"illegal","parent_id":"`+foreign+`"}`, 404, "folder_not_found")
	if _, err := s.pool.Exec(ctx, "INSERT INTO gallery_folders(user_id,parent_id,name) VALUES($1,$2,'bad')", id, uuid.MustParse(foreign)); err == nil {
		t.Fatal("foreign parent accepted")
	}
	for _, method := range []string{"GET", "POST"} {
		req := httptest.NewRequest(method, s.origin+folderPath, nil)
		req.Header.Set("Cookie", "__Host-"+sessionCookie+"="+first)
		req.Header.Set("Origin", s.origin)
		req.Header.Set("X-GoFurry-Session", "stale")
		res, e := app.Test(req)
		if e != nil || res.StatusCode != 409 {
			t.Fatal("session precondition", e)
		}
		res.Body.Close()
	}
	req := httptest.NewRequest("POST", s.origin+folderPath, nil)
	req.Header.Set("Origin", "https://elsewhere.example.org")
	res, e := app.Test(req)
	if e != nil || res.StatusCode != 403 {
		t.Fatal("foreign origin", e)
	}
	res.Body.Close()
	deep := sibling
	for level := 2; level <= 15; level++ {
		deep = create("nested", deep)
	}
	call(first, "PATCH", child, move(deep), 409, "folder_depth")
	bottom := create("bottom", deep)
	call(first, "POST", "", `{"name":"bad","parent_id":"`+bottom+`"}`, 409, "folder_depth")
	call(first, "DELETE", root, "", 204, "")
	if n := len(call(first, "GET", "", "", 200, "").Folders); n != 16 {
		t.Fatal("subtree deletion", n)
	}

	// Two simultaneous writes from distinct sessions must not both win.
	race := func(method, a, b, x, y, conflict string) {
		t.Helper()
		var wg sync.WaitGroup
		results := make(chan int, 2)
		for _, op := range [][3]string{{first, a, x}, {second, b, y}} {
			wg.Go(func() {
				status, out := send(op[0], method, op[1], op[2])
				if status == 409 && out.Error.Message != conflict {
					t.Errorf("wrong conflict: %s", out.Error.Message)
				}
				results <- status
			})
		}
		wg.Wait()
		close(results)
		counts := map[int]int{}
		for status := range results {
			counts[status]++
		}
		if counts[200] != 1 || counts[409] != 1 {
			t.Fatal("racing writes", counts)
		}
	}
	a, b := create("A", ""), create("B", "")
	race("PATCH", a, b, move(b), move(a), "folder_cycle")
	race("POST", "", "", `{"name":"cat"}`, `{"name":"CAT"}`, "folder_name_taken")
	if _, e := s.pool.Exec(ctx, "INSERT INTO gallery_folders(user_id,name) SELECT $1, 'bulk'||i FROM generate_series(1,980) i", id); e != nil {
		t.Fatal(e)
	}
	race("POST", "", "", `{"name":"last"}`, `{"name":"extra"}`, "folder_limit")
	q := dbgen.New(s.pool)
	closure := func(requested bool) {
		if _, e := q.SetClosure(ctx, dbgen.SetClosureParams{ID: id, Requested: requested}); e != nil {
			t.Fatal(e)
		}
	}
	if _, err := q.SignOut(ctx, digest(second)); err != nil {
		t.Fatal(err)
	}
	call(second, "GET", "", "", 401, "session_inactive")
	closure(true)
	call(first, "GET", "", "", 403, "account_unavailable")
	call(first, "DELETE", a, "", 403, "account_unavailable")
	closure(false)
	if n := len(call(first, "GET", "", "", 200, "").Folders); n != 1000 {
		t.Fatal("restore", n)
	}
	if err := s.apply(ctx, identity.AccountChange{ApplicationAccountID: id.String(), Revision: 1, State: identity.AccountDeleted}); err != nil {
		t.Fatal(err)
	}
	if rows, e := q.ListGalleryFolders(ctx, id); e != nil || len(rows) != 0 {
		t.Fatal("final disposition", e)
	}
	if len(call(other, "GET", "", "", 200, "").Folders) != 1 {
		t.Fatal("unrelated account changed")
	}
}
