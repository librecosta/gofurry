//go:build integration

package account

import (
	json "encoding/json/v2"
	"fmt"
	"io"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/management"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"github.com/librecosta/gofurry/services/api/internal/wallpaper"
)

func TestPublicationInbox(t *testing.T) {
	a := newStorageTest(t)
	const path = "/api/v1/me/notifications"
	a.app.Get(path, a.Private, a.WithUser(Notifications))
	a.app.Post(path, a.Private, a.WithUser(Notifications))
	ctx := t.Context()
	q := dbgen.New(a.pool)
	service := catalog.New(a.pool)
	actor := uuid.NewV7()
	change := func(id, action, data string, want int64) {
		t.Helper()
		n, err := q.ChangePublication(ctx, dbgen.ChangePublicationParams{Entry: id, Actor: actor, Command: action, Payload: []byte(data)})
		if err != nil || n != want {
			t.Fatal(action, n, err)
		}
	}
	draft := func(id, audience, title string, rev int) string {
		return fmt.Sprintf(`{"kind":"announcement","revision":%d,"draft":{"slug":"%s","topic":"announcement","priority":"normal","texts":{"zh":{"title":"%s","summary":"text","html":"<p>hello</p>"}},"audience":%s}}`, rev, id, title, audience)
	}
	type response struct {
		Through int64 `json:"through"`
		Unread  bool  `json:"unread"`
		Items   []struct {
			ID   uuid.UUID `json:"id"`
			Slug string    `json:"slug"`
			Read bool      `json:"read"`
		} `json:"items"`
	}
	page := func(id uuid.UUID) response {
		t.Helper()
		b, err := q.InboxPage(ctx, dbgen.InboxPageParams{Owner: id, FilterBy: "all", PageSize: int32(6)})
		var data response
		if err != nil || json.Unmarshal(b, &data) != nil {
			t.Fatalf("inbox %s %v", b, err)
		}
		return data
	}
	id := service.PublicationID()
	change(id, "create", draft(id, `"all"`, "first", 0), 1)
	change(id, "publish", `{"revision":1,"notify":true}`, 2)
	change(id, "publish", `{"revision":1,"notify":true}`, 0)
	change(id, "save", draft(id, `"all"`, "draft", 2), 3)
	live, err := service.Announcements(ctx, id, 1)
	if err != nil || !strings.Contains(string(live), "first") || strings.Contains(string(live), "draft") {
		t.Fatal(string(live), err)
	}
	before := page(a.id)
	if len(before.Items) == 0 || before.Items[0].Slug != id || !before.Unread {
		t.Fatal(before)
	}
	other := uuid.NewV7()
	galleryLogin(t, a.Service, other)
	if page(other).Items[0].Slug != id {
		t.Fatal("new account missed broadcast")
	}
	a.execStorage(t, "UPDATE users SET membership_tier='go' WHERE id=$1")
	tier := service.PublicationID()
	change(tier, "create", draft(tier, `"tier","tier":"go"`, "go", 0), 1)
	change(tier, "publish", `{"revision":1,"notify":true}`, 2)
	a.execStorage(t, "UPDATE users SET membership_tier='free' WHERE id=$1")
	a.call(t, "GET", path+"?view=list&filter=all", "", 200, "")
	a.call(t, "POST", path, fmt.Sprintf(`{"action":"read_all","through":%d}`, before.Through), 204, "")
	after := page(a.id)
	if len(after.Items) < 2 || after.Items[0].Slug != tier || after.Items[0].Read || !after.Items[1].Read || page(other).Items[0].Slug != id {
		t.Fatal(after)
	}
	a.call(t, "POST", path, fmt.Sprintf(`{"action":"delete","ids":["%s"]}`, before.Items[0].ID), 204, "")
	if page(other).Items[0].Read || page(other).Items[0].Slug != id {
		t.Fatal("shared state")
	}
	a.call(t, "POST", path, `{"action":"preferences","announcements":false,"updates":true}`, 400, "invalid_notification_request")
	a.call(t, "POST", path, `{"action":"preferences","field":"announcements","enabled":false}`, 204, "")
	for range 2 {
		a.call(t, "POST", path, `{"action":"preferences","field":"updates","enabled":true}`, 204, "")
	}
	var unchanged bool
	if err := a.pool.QueryRow(ctx, "SELECT announcements IS NULL AND updates=0 FROM inbox_preferences WHERE owner=$1", a.id).Scan(&unchanged); err != nil || !unchanged {
		t.Fatal("independent subscription boundaries", err)
	}
	if len(page(a.id).Items) > 0 {
		t.Fatal("disabled topic visible")
	}
	a.call(t, "POST", path, `{"action":"preferences","field":"announcements","enabled":true}`, 204, "")
	if page(a.id).Unread {
		t.Fatal("old items returned")
	}
	var uid int
	if err = a.pool.QueryRow(ctx, "SELECT uid FROM users WHERE id=$1", a.id).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	direct := service.PublicationID()
	change(direct, "create", draft(direct, fmt.Sprintf(`"uid","uid":%d`, uid), "private", 0), 1)
	change(direct, "schedule", `{"revision":1,"notify":true,"scheduled_at":"2099-10-20T00:00:00Z"}`, 2)
	if _, err = a.pool.Exec(ctx, "UPDATE publications SET scheduled_at=now()-interval '1 second' WHERE id=$1", direct); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err = q.MaintainPublications(ctx); err != nil {
			t.Fatal(err)
		}
	}
	directPage := page(a.id)
	if len(directPage.Items) != 1 || directPage.Items[0].Slug != direct || page(other).Items[0].Slug != id {
		t.Fatal(directPage)
	}
	change(direct, "withdraw", `{"revision":3}`, 4)
	if page(a.id).Items[0].Slug != "" {
		t.Fatal("withdrawn link")
	}
	change(direct, "recall", fmt.Sprintf(`{"revision":4,"event":"%s"}`, directPage.Items[0].ID), 5)
	if page(a.id).Unread {
		t.Fatal("recalled notice")
	}
	change(id, "archive", `{"revision":3}`, 4)
}

func TestPublicationsGateway(t *testing.T) {
	a := newStorageTest(t)
	cfg := platform.Config{Management: &platform.ManagementConfig{Token: strings.Repeat("t", 43)}}
	c := catalog.New(a.pool)
	actor := uuid.NewV7()
	store := storage.New(platform.StorageConfig{Endpoint: "https://fixture.example.org", PublicBaseURL: "https://cdn.example.org", Region: "auto", Bucket: "fixture"})
	defer store.Close()
	app := management.New(platform.NewLogger(io.Discard), cfg, wallpaper.New(a.pool, nil, true), &management.Operations{Pool: a.pool, Catalog: c, Assets: store})
	send := func(role, path, body string, want int) string {
		t.Helper()
		method := "POST"
		if body == "" {
			method = "GET"
		}
		req := httptest.NewRequest(method, "/internal/v1/ops/publications"+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+cfg.Management.Token)
		req.Header.Set("X-Request-ID", uuid.NewV7().String())
		req.Header.Set("X-LC-Actor-ID", actor.String())
		req.Header.Set("X-LC-Actor-Name", "Writer")
		req.Header.Set("X-LC-Actor-Role", role)
		res, e := app.Test(req)
		if e != nil {
			t.Fatal(e)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		if res.StatusCode != want {
			t.Fatalf("%s status %d: %s", path, res.StatusCode, b)
		}
		return string(b)
	}
	slug := c.PublicationID()
	body := fmt.Sprintf(`{"kind":"announcement","revision":0,"draft":{"schema":1,"slug":"%s","priority":"important","audience":"all","topic":"announcement","texts":{"en":{"title":"New","doc":{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"A & B"}]}]}}}}}`, slug)
	send("developer", "", "", 403)
	send("developer", "", body, 403)
	preview := send("operator", "/preview", body, 200)
	var checked struct {
		Texts map[string]struct {
			HTML string `json:"html"`
		} `json:"texts"`
	}
	if err := json.Unmarshal([]byte(preview), &checked); err != nil || checked.Texts["en"].HTML != "<h2>A &amp; B</h2>" {
		t.Fatal(preview)
	}
	send("operator", "/preview", strings.Replace(body, "heading", "iframe", 1), 422)
	key := "games/images/" + strings.ReplaceAll(uuid.NewV7().String(), "-", "") + strings.Repeat("b", 32) + ".webp"
	body = strings.Replace(body, `"priority"`, `"cover":"`+key+`","cover_alt":"Cover","priority"`, 1)
	send("operator", "", body, 422)
	q := dbgen.New(a.pool)
	if _, err := q.ReserveGameImage(t.Context(), dbgen.ReserveGameImageParams{ObjectKey: key, Width: 5, Height: 5}); err != nil {
		t.Fatal(err)
	}
	if err := q.MarkGameImageReady(t.Context(), key); err != nil {
		t.Fatal(err)
	}
	var created catalog.ManagementResult
	if e := json.Unmarshal([]byte(send("operator", "", body, 200)), &created); e != nil || created.Revision != 1 {
		t.Fatal(created, e)
	}
	if refs, err := q.AssetReferences(t.Context(), []string{key}); err != nil || len(refs) != 1 || refs[0].Target != created.Target {
		t.Fatal(refs, err)
	}
	send("operator", "?kind=content&state=draft&q=New", "", 200)
	send("owner", "/"+created.Target, "", 200)
	send("operator", "/"+created.Target+"/publish", `{"revision":1,"notify":true}`, 200)
	send("operator", "/"+created.Target+"/publish", `{"revision":1,"notify":true}`, 409)
	send("owner", "/deliveries?page=1", "", 200)
	data, e := c.Announcements(t.Context(), slug, 1)
	if e != nil || !strings.Contains(string(data), "A &amp; B") || strings.Contains(string(data), "Writer") || strings.Contains(string(data), "doc") {
		t.Fatalf("%s %v", data, e)
	}
	var n int
	if e = a.pool.QueryRow(t.Context(), "SELECT count(*) FROM management_operations WHERE actor_id=$1 AND target=$2", actor, created.Target).Scan(&n); e != nil || n != 2 {
		t.Fatal(n, e)
	}
}

func TestInboxConcurrentReleaseAndPaging(t *testing.T) {
	a := newStorageTest(t)
	q := dbgen.New(a.pool)
	ctx := t.Context()
	key := catalog.New(a.pool).PublicationID()
	actor := uuid.NewV7()
	change := func(command, body string) int64 {
		n, e := q.ChangePublication(ctx, dbgen.ChangePublicationParams{Entry: key, Actor: actor, Command: command, Payload: []byte(body)})
		if e != nil {
			t.Error(e)
		}
		return n
	}
	if change("create", `{"kind":"notice","draft":{"topic":"update","priority":"normal","audience":"all","texts":{"zh":{"title":"发布","summary":"摘要","html":"<p>正文</p>"}}}}`) != 1 {
		t.Fatal("create")
	}
	var wg sync.WaitGroup
	var results [4]int64
	for i := range results {
		wg.Go(func() { results[i] = change("publish", `{"revision":1}`) })
	}
	wg.Wait()
	var sum int64
	for _, n := range results {
		sum += n
	}
	if sum != 2 {
		t.Fatal(results)
	}
	// Allocate the fixture under the real clock lock.
	_, err := a.pool.Exec(ctx, `WITH block AS (UPDATE inbox_clock SET last_number=last_number+1000 RETURNING last_number)
 INSERT INTO inbox_events(number,topic,priority,entry,version,owner,texts)
 SELECT last_number-i,'update','normal',$1,i+2,$2,'{"en":{"title":"News"}}' FROM block CROSS JOIN generate_series(0,999) i`, key, a.id)
	if err != nil {
		t.Fatal(err)
	}
	var before int64
	for range 50 {
		data, e := q.InboxPage(ctx, dbgen.InboxPageParams{Owner: a.id, FilterBy: "unread", PageSize: int32(20), BeforeNumber: before})
		var got struct {
			Items []struct {
				Number int64 `json:"number"`
			} `json:"items"`
			More bool `json:"more"`
		}
		if e != nil || json.Unmarshal(data, &got) != nil || len(got.Items) != 20 || !got.More {
			t.Fatal(e, string(data))
		}
		for _, item := range got.Items {
			if before > 0 && before != item.Number+1 {
				t.Fatal("cursor gap", before, item.Number)
			}
			before = item.Number
		}
	}
	if change("withdraw", `{"revision":2}`) != 3 {
		t.Fatal("withdraw")
	}
}

func TestMessageSources(t *testing.T) {
	a := newStorageTest(t)
	const path = "/api/v1/me/notifications"
	a.app.Post(path, a.Private, a.WithUser(Notifications))
	ctx := t.Context()
	q := dbgen.New(a.pool)
	other := uuid.NewV7()
	galleryLogin(t, a.Service, other)
	send := func(person uuid.UUID) int64 {
		t.Helper()
		if _, err := a.pool.Exec(ctx, `SELECT community_notice($1,'f300000000000001',NULL,'评价审核通过','Approved')`, person); err != nil {
			t.Fatal(err)
		}
		var number int64
		if err := a.pool.QueryRow(ctx, "SELECT last_number FROM inbox_clock").Scan(&number); err != nil {
			t.Fatal(err)
		}
		return number
	}
	check := func(person uuid.UUID, unread int, pinned, muted, hidden, alert bool) {
		t.Helper()
		var count int
		var pin, mute, hide bool
		err := a.pool.QueryRow(ctx, `SELECT (src->>'unread')::int,(src->>'pinned')::boolean,
   (src->>'muted')::boolean,(src->>'hidden')::boolean
   FROM jsonb_array_elements(message_page($1,'{"source":""}')->'sources') src
   WHERE src->>'source'='community'`, person).Scan(&count, &pin, &mute, &hide)
		if err != nil || count != unread || pin != pinned || mute != muted || hide != hidden {
			t.Fatal("source", count, pin, mute, hide, err)
		}
		b, err := q.InboxPage(ctx, dbgen.InboxPageParams{Owner: person, FilterBy: "all"})
		var summary struct {
			Unread bool `json:"unread"`
		}
		if err != nil || json.Unmarshal(b, &summary) != nil || summary.Unread != alert {
			t.Fatal("reminders", summary.Unread, err)
		}
	}
	change := func(cmd string, through int64) {
		t.Helper()
		a.call(t, "POST", path, fmt.Sprintf(`{"action":"%s","source":"community","through":%d}`, cmd, through), 204, "")
	}
	// New accounts also see existing broadcast announcements. Isolate the
	// delivery reminders under test without altering other users' receipts.
	for _, person := range []uuid.UUID{a.id, other} {
		if _, err := q.ChangeInbox(ctx, dbgen.ChangeInboxParams{Owner: person, Through: 1 << 60}); err != nil {
			t.Fatal(err)
		}
	}
	send(other)
	for _, source := range []string{"system", "official", "community", "unknown"} {
		a.call(t, "POST", path, fmt.Sprintf(`{"action":"mute","source":"%s"}`, source), 400, "invalid_notification_request")
	}
	first := send(a.id)
	change("mute", 0)
	change("pin", 0)
	check(a.id, 1, true, true, false, false)
	check(other, 1, false, false, false, true)
	change("unmute", 0)
	check(a.id, 1, true, false, false, true)
	change("hide", first)
	check(a.id, 0, true, false, true, false)
	second := send(a.id)
	check(a.id, 1, true, false, false, true)
	// A stale hide cannot consume the delivery that raced the displayed snapshot.
	change("hide", first)
	check(a.id, 1, true, false, false, true)
	change("unpin", 0)
	change("mute", 0)
	change("hide", second)
	send(a.id)
	check(a.id, 1, false, true, false, false)
	check(other, 1, false, false, false, true)
}
