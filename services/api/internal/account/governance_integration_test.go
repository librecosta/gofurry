//go:build integration

package account

import (
	"encoding/base64"
	json "encoding/json/v2"
	"fmt"
	"strings"
	"testing"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallery"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

func TestGovernance(t *testing.T) {
	a := newStorageTest(t)
	call, _ := supportGateway(t, a)
	ctx := t.Context()
	q := dbgen.New(a.pool)
	u := gallery.NewUploader(&platform.GalleryConfig{Environment: "development", SigningKey: strings.Repeat("A", 43)})
	u.ShareDelivery(nil, "test")
	a.ReportTarget = u.Report
	first, second := a.publish(t, "a", ""), a.publish(t, "b", "")
	create := fmt.Sprintf(`{"action":"create","kind":"selection","images":[%q,%q],"options":{"download":"preview","strip":true,"allow_save":true,"nsfw":false}}`, first.Image, second.Image)
	adult := a.call(t, "POST", "/shares", strings.Replace(create, "false", "true", 1), 200, "")
	link := a.call(t, "POST", "/shares", create, 200, "")
	visit := func(code string, confirmed bool, gate string, count int) fiber.Map {
		t.Helper()
		out, e := u.Guest(ctx, q, gallery.GuestRequest{Action: "visit", Slug: code}, confirmed)
		if e != nil {
			t.Fatal(e)
		}
		m := out.(fiber.Map)
		if gate != "" {
			if m["gate"] != gate || m["items"] != nil || m["title"] != nil {
				t.Fatal("incorrect gate", m["gate"])
			}
		} else if m["total"] != count {
			t.Fatal("incorrect scope", m["total"], m["gate"])
		}
		return m
	}
	visit(adult.Slug, false, "adult", 0)
	data := visit(link.Slug, false, "", 2)
	item := data["items"].([]fiber.Map)[0]
	report := func(proof string) string {
		return fmt.Sprintf(`{"action":"create","kind":"report","title":"Photo","category":"rating","body":"Please check","token":%q,"target":%q}`, uuid.NewV7(), proof)
	}
	parse := func(raw string) string {
		var v struct {
			ID string `json:"id"`
		}
		if json.Unmarshal([]byte(raw), &v) != nil || v.ID == "" {
			t.Fatal(raw)
		}
		return v.ID
	}
	token := item["report"].(string)
	call("", "", report(item["grant"].(string)), 400)
	id := parse(call("", "", report(token), 200))
	if parse(call("", "", report(token), 200)) != id {
		t.Fatal("duplicate")
	}
	guest := base64.RawURLEncoding.EncodeToString(digest(id))
	other := parse(call(guest, "", report(token), 200))
	if other == id {
		t.Fatal("merged reporters")
	}
	view := fmt.Sprintf(`{"action":"view","id":%q}`, other)
	call("", "", view, 404)
	if raw := call(guest, "", view, 200); strings.Contains(raw, id) || strings.Contains(raw, first.Image) || strings.Contains(raw, "context") {
		t.Fatal("cross reporter disclosure")
	}
	base := "tickets/" + id
	call("developer", base, "", 403)
	call("operator", base+"/govern-owner", `{"revision":1}`, 403)
	if key, e := q.ReportPreview(ctx, dbgen.ReportPreviewParams{Entry: id, Actor: uuid.NewV7()}); e != nil || !strings.HasSuffix(key, "/"+first.Content+"/thumbnail.webp") {
		t.Fatal("preview scope", e)
	}
	staff := call("operator", base, "", 200)
	if !strings.Contains(staff, other) || strings.Contains(staff, link.Slug) || !strings.Contains(staff, first.Content) {
		t.Fatal(staff)
	}
	change := func(ticket string, rev int, scope, extra string, want int) string {
		t.Helper()
		var last string
		if err := a.pool.QueryRow(ctx, "SELECT coalesce(decision_stamp($1)::text,'')", a.id).Scan(&last); err != nil {
			t.Fatal(err)
		}
		if last != "" {
			extra += fmt.Sprintf(`,"stamp":%q`, last)
		}
		body := fmt.Sprintf(`{"revision":%d,"version":%d,"scope":%q,"reason":"internal","explanation":"review"%s}`, rev, link.Version, scope, extra)
		method, role := "govern", "operator"
		if scope == "suspend" || scope == "freeze" || scope == "restore" {
			method = "govern-owner"
			role = "owner"
		}
		call(role, "tickets/"+ticket+"/"+method, body, want)
		if err := a.pool.QueryRow(ctx, "SELECT decision_stamp($1)::text", a.id).Scan(&last); err != nil {
			t.Fatal(err)
		}
		return last
	}
	change(id, 1, "rating", `,"adult":true`, 200)
	visit(link.Slug, false, "adult", 0)
	change(id, 1, "content", "", 409)
	change(id, 2, "rating", `,"adult":false`, 200)
	visit(link.Slug, false, "", 2)
	visit(adult.Slug, false, "adult", 0)
	action := change(id, 3, "content", "", 200)
	visit(link.Slug, false, "", 1)
	visit(adult.Slug, true, "", 1)
	a.call(t, "POST", "/shares", create, 409, "share_restricted")
	var ok bool
	if err := a.pool.QueryRow(ctx, "select share_import_valid($1,$2,$3,$4,false)", uuid.MustParse(link.ID), link.Version, item["id"], uuid.MustParse(first.Content)).Scan(&ok); err != nil || ok {
		t.Fatal("restricted import", err)
	}
	appeal := func() string {
		return fmt.Sprintf(`{"action":"create","kind":"appeal","decision":%q,"title":"Review","body":"Context","token":%q}`, action, uuid.NewV7())
	}
	call(guest, "", appeal(), 404)
	appealID := parse(call("", "", appeal(), 200))
	if parse(call("", "", appeal(), 200)) != appealID {
		t.Fatal("duplicate appeal")
	}
	visit(link.Slug, false, "", 1)
	change(appealID, 1, "restore", fmt.Sprintf(`,"decision":%q`, action), 200)
	call("operator", "tickets/"+appealID+"/resolve", `{"revision":2,"body":"Restored"}`, 200)
	visit(link.Slug, false, "", 2)
	lock := change(id, 4, "share", "", 200)
	visit(link.Slug, true, "restricted", 0)
	visit(adult.Slug, true, "", 2)
	a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"pause","id":%q,"version":%d}`, link.ID, link.Version), 200, "")
	change(id, 5, "restore", fmt.Sprintf(`,"decision":%q`, lock), 200)
	visit(link.Slug, true, "paused", 0)
	link.Version++ // The owner's pause advanced the share revision.
	// A deleted image must not erase the decision or transfer its identity.
	block := change(id, 6, "content", "", 200)
	a.destroy(t, []string{first.Image}, 200)
	if !strings.Contains(call("operator", base, "", 200), first.Content) {
		t.Fatal("lost original context")
	}
	if _, err := q.ReportPreview(ctx, dbgen.ReportPreviewParams{Entry: id, Actor: uuid.NewV7()}); err == nil {
		t.Fatal("deleted thumbnail accessible")
	}
	again := a.publish(t, "a", "")
	retry := strings.Replace(create, first.Image, again.Image, 1)
	a.call(t, "POST", "/shares", retry, 409, "share_restricted")
	change(id, 7, "rating", `,"adult":true`, 409)
	if _, err := maintenance(t).Exec(ctx, "UPDATE share_decisions SET until_at=now()-interval '1 second' WHERE id=$1", uuid.MustParse(block)); err != nil {
		t.Fatal(err)
	}
	a.call(t, "POST", "/shares", retry, 200, "")
	change(id, 7, "freeze", "", 200)
	a.call(t, "POST", "/shares", create, 409, "share_restricted")
	visit(adult.Slug, true, "", 1)
	change(id, 8, "suspend", "", 200)
	visit(adult.Slug, true, "restricted", 0)
	a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"revoke","id":%q,"version":%d}`, link.ID, link.Version), 200, "")
	a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"forget","id":%q,"version":%d}`, link.ID, link.Version+1), 200, "")
	if err := q.MaintainShareHistory(ctx); err != nil {
		t.Fatal(err)
	}
	visit(link.Slug, true, "missing", 0)
	visit(adult.Slug, true, "restricted", 0)
	var preserved bool
	if err := a.pool.QueryRow(ctx, `SELECT EXISTS(SELECT FROM share_reports WHERE ticket=$1)
 AND EXISTS(SELECT FROM support_tickets WHERE id=$2 AND kind='appeal')
 AND EXISTS(SELECT FROM share_current WHERE owner=$3 AND scope='suspend')
 AND EXISTS(SELECT FROM gallery_shares WHERE id=$4 AND title='' AND removed_at IS NOT NULL AND slug IS NULL)`,
		id, appealID, a.id, uuid.MustParse(link.ID)).Scan(&preserved); err != nil || !preserved {
		t.Fatal("lost case", err)
	}
	for range 2 {
		if err := q.SupportSweep(ctx); err != nil {
			t.Fatal(err)
		}
	}
	b, err := q.InboxPage(ctx, dbgen.InboxPageParams{Owner: a.id, FilterBy: "system", PageSize: 20})
	if err != nil || !strings.Contains(string(b), "governance") || strings.Contains(string(b), "internal") {
		t.Fatal("inbox", err)
	}
}

func TestGovernanceDynamicAndBudgets(t *testing.T) {
	a := newStorageTest(t)
	call, _ := supportGateway(t, a)
	ctx := t.Context()
	q := dbgen.New(a.pool)
	u := gallery.NewUploader(&platform.GalleryConfig{Environment: "development", SigningKey: strings.Repeat("A", 43)})
	u.ShareDelivery(nil, "development")
	a.ReportTarget = u.Report
	first := a.publish(t, "a", "")
	second := a.publish(t, "b", "")
	album := a.call(t, "POST", "/albums", `{"action":"create","name":"Mixed"}`, 200, "").ID
	add := func(id string) {
		a.call(t, "POST", "/albums", fmt.Sprintf(`{"action":"add","id":%q,"images":[%q]}`, album, id), 200, "")
	}
	add(first.Image)
	link := a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"create","kind":"album","sync":true,"target":%q,"options":{"download":"preview","strip":true,"nsfw":false}}`, album), 200, "")
	add(second.Image)
	read := func() fiber.Map {
		out, e := u.Guest(ctx, q, gallery.GuestRequest{Action: "visit", Slug: link.Slug}, false)
		if e != nil {
			t.Fatal(e)
		}
		return out.(fiber.Map)
	}
	if read()["total"] != 1 {
		t.Fatal("unconfirmed photo visible")
	}
	var alias string
	if err := a.pool.QueryRow(ctx, "select alias::text from share_items where link=$1 and image=$2 and blocked", uuid.MustParse(link.ID), uuid.MustParse(second.Image)).Scan(&alias); err != nil {
		t.Fatal(err)
	}
	a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"confirm","id":%q,"version":%d,"item":%q,"content":%q,"adult":true}`, link.ID, link.Version, alias, second.Content), 200, "")
	gate := read()
	if gate["gate"] != "adult" || gate["items"] != nil {
		t.Fatal("adult gate")
	}
	for i, cat := range []string{"spam", "rights", "rating", "other", "danger", "intimate"} {
		want := 200
		if i == 3 || i == 5 {
			want = 429
		}
		key := base64.RawURLEncoding.EncodeToString(digest(link.ID + cat))
		call(key, "", fmt.Sprintf(`{"action":"create","kind":"report","token":%q,"category":%q,"target":%q}`, uuid.NewV7(), cat, gate["report"]), want)
	}
	call("", "", fmt.Sprintf(`{"action":"create","kind":"report","token":%q,"category":"spam","target":%q}`, uuid.NewV7(), gate["report"]), 200)
}
