//go:build integration

package account

import (
	"encoding/base64"
	json "encoding/json/v2"
	"fmt"
	"io"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/management"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/support"
	"github.com/librecosta/gofurry/services/api/internal/wallpaper"
)

func supportGateway(t *testing.T, a storageTest) (func(string, string, string, int) string, uuid.UUID) {
	// All HTTP fixtures use the same loopback address. Give each its own limiter namespace.
	a.supportSalt = digest(a.id.String())
	a.Support = support.New(a.pool, nil, platform.FeishuConfig{})
	a.app.Post("/support", a.Private, a.Ticket)
	cfg := platform.Config{Management: &platform.ManagementConfig{Token: strings.Repeat("t", 43)}}
	ops := &management.Operations{Pool: a.pool, Catalog: catalog.New(a.pool), Tickets: a.Support}
	app := management.New(platform.NewLogger(io.Discard), cfg, wallpaper.New(a.pool, nil, true), ops)
	actor := uuid.NewV7()
	call := func(role, path, body string, want int) string {
		t.Helper()
		server := a.app
		route := a.origin + "/support"
		staff := role != "" && len(role) != 43
		if staff {
			route = "/internal/v1/ops/" + path
			server = app
		}
		method := "POST"
		if body == "" {
			method = "GET"
		}
		req := httptest.NewRequest(method, route, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if staff {
			req.Header.Set("Authorization", "Bearer "+cfg.Management.Token)
			req.Header.Set("X-Request-ID", uuid.NewV7().String())
			req.Header.Set("X-LC-Actor-ID", actor.String())
			req.Header.Set("X-LC-Actor-Name", "Operator A")
			req.Header.Set("X-LC-Actor-Role", role)
		} else {
			req.Header.Set("Origin", a.origin)
			if role != "" {
				req.Header.Set("X-GoFurry-Guest", role)
				req.Header.Set("Cookie", "__Host-gf_feedback="+base64.RawURLEncoding.EncodeToString(digest(a.id.String())))
			} else {
				req.Header.Set("Cookie", "__Host-"+sessionCookie+"="+a.handle)
				req.Header.Set("X-GoFurry-Session", sessionTag(digest(a.handle)))
			}
		}
		res, err := server.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		data, _ := io.ReadAll(res.Body)
		if res.StatusCode != want {
			t.Fatalf("%s %d %s", path, res.StatusCode, data)
		}
		return string(data)
	}
	return call, actor
}

func TestSupportGateway(t *testing.T) {
	a := newStorageTest(t)
	call, actor := supportGateway(t, a)
	var id string
	token := uuid.NewV7().String()
	create := fmt.Sprintf(`{"action":"create","category":"bug","token":"%s","title":"错位","body":"切换后","page":"/zh/games/?password=hidden#token"}`, token)
	out := call("", "", create, 200)
	var result struct {
		ID string `json:"id"`
	}
	if json.Unmarshal([]byte(out), &result) != nil || !catalog.ValidPublicID(result.ID) {
		t.Fatal(out)
	}
	id = result.ID
	if call("", "", create, 200) != out {
		t.Fatal("replay")
	}
	call("", "", strings.Replace(create, "切换后", "编辑后", 1), 409)
	call("", "", strings.Replace(create, "{", `{"priority":0,`, 1), 400)
	call("", "", strings.Replace(create, "切换后", strings.Repeat("啊", 5001), 1), 400)
	base := "tickets/" + id
	view := `{"action":"view","id":"` + id + `"}`
	call("developer", base, "", 403)
	call("operator", base+"/restrict", `{"revision":1}`, 403)
	call("operator", "ticket-alerts", "", 403)
	call("owner", "ticket-alerts/test", `{"revision":1}`, 409)
	call("operator", base+"/claim", `{"revision":1}`, 200)
	call("operator", base+"/note", `{"revision":2,"body":"internal-secret"}`, 200)
	call("operator", base+"/reply", `{"revision":2,"body":"stale"}`, 409)
	call("operator", base+"/wait", `{"revision":3,"body":"more details"}`, 200)
	data := call("", "", view, 200)
	if strings.Contains(data, "internal-secret") || strings.Contains(data, "Operator A") || strings.Contains(data, "priority") || strings.Contains(data, "password") || !strings.Contains(data, "more details") {
		t.Fatal(data)
	}
	if !strings.Contains(call("operator", base, "", 200), "internal-secret") {
		t.Fatal("missing note")
	}
	if !strings.Contains(call("operator", "tickets?assigned=me&state=waiting", "", 200), id) {
		t.Fatal("staff filter")
	}
	reply := fmt.Sprintf(`{"action":"reply","id":"%s","revision":3,"body":"mobile","token":"%s"}`, id, uuid.NewV7())
	call("", "", reply, 200)
	call("", "", reply, 200)
	call("operator", base+"/resolve", `{"revision":5,"body":"fixed"}`, 200)
	q := dbgen.New(a.pool)
	b, err := q.InboxPage(t.Context(), dbgen.InboxPageParams{Owner: a.id, FilterBy: "all", PageSize: 20})
	if err != nil || strings.Count(string(b), id) != 2 || strings.Contains(string(b), "internal-secret") {
		t.Fatal(string(b), err)
	}
	system, err := q.InboxPage(t.Context(), dbgen.InboxPageParams{Owner: a.id, FilterBy: "system", PageSize: 20})
	if err != nil || strings.Contains(string(system), id) {
		t.Fatal("support message in system category", err)
	}
	reopen := fmt.Sprintf(`{"action":"reopen","id":"%s","revision":5,"token":"%s"}`, id, uuid.NewV7())
	call("", "", reopen, 400)
	if _, err := q.SupportSubmit(t.Context(), dbgen.SupportSubmitParams{Owner: &a.id, Person: a.id.String(), Payload: []byte(reopen)}); err == nil || !strings.Contains(err.Error(), "support_invalid") {
		t.Fatal("database accepted user reopen", err)
	}
	if detail := call("", "", view, 200); strings.Contains(detail, "can_reopen") || strings.Contains(detail, `"action":"status"`) {
		t.Fatal("unexpected workflow metadata")
	}
	call("operator", base+"/reopen", `{"revision":6}`, 200)
	call("owner", base+"/restrict", `{"revision":7,"duration":"hour","body":"policy"}`, 200)
	call("", "", strings.Replace(create, token, uuid.NewV7().String(), 1), 403)
	call("", "", view, 200)
	call("", "", `{"action":"view","q":"错位","index":1}`, 200)
	call("operator", base+"/assign", `{"revision":8,"assigned":"`+actor.String()+`"}`, 403)
	call("owner", base+"/release", `{"revision":8}`, 200)
	call("", "", fmt.Sprintf(`{"action":"close","id":"%s","revision":6,"token":"%s"}`, id, uuid.NewV7()), 200)
	guest := base64.RawURLEncoding.EncodeToString(digest(id))
	call(guest, "", view, 404)
	data = call(guest, "", create, 200)
	if json.Unmarshal([]byte(data), &result) != nil || result.ID == id {
		t.Fatal(data)
	}
	anon := strings.Replace(view, id, result.ID, 1)
	call("", "", anon, 404)
	call(guest, "", anon, 200)
	call(guest, "", strings.Replace(reopen, id, result.ID, 1), 400)
	call(guest, "", `{"action":"view"}`, 404)
	call(base64.RawURLEncoding.EncodeToString(digest(guest)), "", anon, 404)
	call("owner", base+"/reopen", `{"revision":10}`, 200)
	call("owner", base+"/assign", `{"revision":11,"assigned":"`+actor.String()+`"}`, 200)
	call("operator", base+"/category", `{"revision":12,"category":"correction"}`, 200)
	var number int64
	if err := a.pool.QueryRow(t.Context(), "select number from support_tickets where id=$1", result.ID).Scan(&number); err != nil {
		t.Fatal(err)
	}
	call("operator", base+"/link", fmt.Sprintf(`{"revision":13,"number":%d}`, number), 200)
	if strings.Contains(call("", "", view, 200), result.ID) {
		t.Fatal("linked ticket exposed")
	}
	call(guest, "", fmt.Sprintf(`{"action":"cancel","id":"%s","revision":1,"token":"%s"}`, result.ID, uuid.NewV7()), 200)
	call(base64.RawURLEncoding.EncodeToString(digest(guest+"2")), "", strings.Replace(create, "错位", "布局", 1), 200)
	call(base64.RawURLEncoding.EncodeToString(digest(guest+"3")), "", strings.Replace(create, "错位", "语言", 1), 429)
}

func TestSupportLimitsAndOwnership(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	q := dbgen.New(a.pool)
	owner := a.id.String()
	submit := func(i int) error {
		data := fmt.Sprintf(`{"action":"create","token":"%s","title":"issue %d","category":"bug","body":"details","source":"main"}`, uuid.NewV7(), i)
		_, err := q.SupportSubmit(ctx, dbgen.SupportSubmitParams{Owner: &a.id, Person: owner, Network: owner, Payload: []byte(data), Entry: catalog.NewPublicID()})
		return err
	}
	var wg sync.WaitGroup
	results := make(chan error, 8)
	for i := range 8 {
		wg.Go(func() { results <- submit(i) })
	}
	wg.Wait()
	close(results)
	n := 0
	for err := range results {
		if err == nil {
			n++
		} else if !strings.Contains(err.Error(), "support_daily") {
			t.Fatal(err)
		}
	}
	if n != 5 {
		t.Fatal(n)
	}
	a.execStorage(t, "UPDATE support_tickets SET created_at=date_trunc('day',now(),'UTC')-interval '1 second' WHERE owner=$1")
	if e := submit(10); e == nil || !strings.Contains(e.Error(), "support_active") {
		t.Fatal(e)
	}
	a.execStorage(t, "UPDATE support_tickets SET status='closed' WHERE owner=$1")
	if err := submit(10); err != nil {
		t.Fatal(err)
	}
	var id string
	if e := a.pool.QueryRow(ctx, "SELECT id FROM support_tickets WHERE owner=$1 AND status='open'", a.id).Scan(&id); e != nil {
		t.Fatal(e)
	}
	other := uuid.NewV7()
	if _, e := q.SupportView(ctx, dbgen.SupportViewParams{Owner: &other, Payload: []byte(`{"id":"` + id + `"}`)}); e == nil {
		t.Fatal("read another ticket")
	}
	var files []uuid.UUID
	for range 6 {
		asset := uuid.NewV7()
		if err := q.SupportStage(ctx, dbgen.SupportStageParams{Person: owner, Principal: owner, Owner: &a.id, Network: owner, Asset: asset, Mime: "image/webp", Bytes: 1 << 20}); err != nil {
			t.Fatal(err)
		}
		if n, e := q.SupportReady(ctx, asset); e != nil || n != 1 {
			t.Fatal(e)
		}
		files = append(files, asset)
	}
	reply := func(rev int, ids []uuid.UUID) error {
		data, _ := json.Marshal(map[string]any{"action": "reply", "id": id, "body": fmt.Sprint(rev), "revision": rev, "files": ids, "token": uuid.NewV7()})
		_, e := q.SupportSubmit(ctx, dbgen.SupportSubmitParams{Owner: &a.id, Person: owner, Network: owner, Payload: data})
		return e
	}
	for _, bad := range [][]uuid.UUID{files, files[:4], {files[0], files[0]}, {uuid.NewV7()}} {
		if reply(1, bad) == nil {
			t.Fatal("invalid attachments accepted")
		}
	}
	if e := reply(1, files[:1]); e != nil {
		t.Fatal(e)
	}
	for _, p := range []dbgen.SupportAccessParams{{Owner: &other}, {Guest: pgtype.Text{String: owner, Valid: true}}, {Staff: true}, {Owner: &a.id}} {
		p.Entry = id
		p.Asset = files[0]
		_, e := q.SupportAccess(ctx, p)
		if (e == nil) != (p.Staff || p.Owner == &a.id) {
			t.Fatal("file ownership", e)
		}
	}
	if reply(2, files[:1]) == nil {
		t.Fatal("reuse")
	}
	for i := 2; i <= 5; i++ {
		if e := reply(i, nil); e != nil {
			t.Fatal(e)
		}
	}
	if e := reply(6, nil); e == nil || !strings.Contains(e.Error(), "support_rate") {
		t.Fatal(e)
	}
	a.execStorage(t, "UPDATE support_files SET expires_at=now()-interval '1 minute' WHERE principal=$1::uuid::text AND message IS NULL")
	expired, e := q.SupportExpired(ctx)
	if e != nil || len(expired) < 5 {
		t.Fatal(expired, e)
	}
	for _, asset := range expired {
		if asset.ID == files[0] {
			t.Fatal("committed file claimed for removal")
		}
	}
	stage := func(ownerID *uuid.UUID, size int32) error {
		return q.SupportStage(ctx, dbgen.SupportStageParams{Person: owner, Principal: owner, Owner: ownerID, Network: owner, Asset: uuid.NewV7(), Mime: "image/webp", Bytes: size})
	}
	if stage(nil, 1) == nil || stage(&a.id, (1<<20)+1) == nil {
		t.Fatal("guest or oversize accepted")
	}
	for range 4 {
		if err := stage(&a.id, 1<<20); err != nil {
			t.Fatal(err)
		}
	}
	if stage(&a.id, 1) == nil {
		t.Fatal("daily limit")
	}
	for range 2 {
		a.execStorage(t, "UPDATE support_files SET created_at=created_at-interval '1 day' WHERE principal=$1::uuid::text")
		for range 10 {
			if err := stage(&a.id, 1<<20); err != nil {
				t.Fatal(err)
			}
		}
	}
	a.execStorage(t, "UPDATE support_files SET created_at=created_at-interval '1 day' WHERE principal=$1::uuid::text")
	if stage(&a.id, 1) == nil {
		t.Fatal("retained budget")
	}
	retire := func(status string, closed string, want bool) {
		t.Helper()
		a.execStorage(t, "UPDATE support_tickets SET status=$2,closed_at=now()-$3::interval WHERE owner=$1 AND id=$4", status, closed, id)
		if err := q.SupportRetireFiles(ctx); err != nil {
			t.Fatal(err)
		}
		var claimed bool
		if e := a.pool.QueryRow(ctx, "select removing from support_files where id=$1", files[0]).Scan(&claimed); e != nil || claimed != want {
			t.Fatal("expiry", status, closed, e, claimed)
		}
	}
	retire("closed", "719 hours", false)
	// While the owner reopens a ticket the sweep must skip its row, even
	// when the last committed version looks due. Physical work comes later.
	a.execStorage(t, "UPDATE support_tickets SET closed_at=now()-interval '721 hours' WHERE owner=$1 AND id=$2", id)
	if _, e := q.SupportAccess(ctx, dbgen.SupportAccessParams{Asset: files[0], Entry: id, Staff: true}); e == nil {
		t.Fatal("new access at expiry")
	}
	tx, err := a.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "UPDATE support_tickets SET status='in_progress',closed_at=NULL WHERE id=$1", id); err != nil {
		t.Fatal(err)
	}
	if err = q.SupportRetireFiles(ctx); err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if _, e := q.SupportAccess(ctx, dbgen.SupportAccessParams{Asset: files[0], Entry: id, Staff: true}); e != nil {
		t.Fatal("lost reopened attachment", e)
	}
	retire("in_progress", "721 hours", false)
	retire("cancelled", "720 hours", true)
	if _, e := q.SupportAccess(ctx, dbgen.SupportAccessParams{Asset: files[0], Entry: id, Staff: true}); e == nil {
		t.Fatal("expired asset accessible")
	}
	previous, e := q.SupportExpired(ctx)
	if e != nil {
		t.Fatal(e)
	}
	if stage(&a.id, 1) == nil {
		t.Fatal("unconfirmed removal refunded budget")
	}
	a.execStorage(t, "UPDATE support_files SET retry_at=now()-interval '1 hour' WHERE budget_key=$1::uuid::text AND message IS NOT NULL")
	retried, e := q.SupportExpired(ctx)
	idx := slices.IndexFunc(retried, func(r dbgen.SupportExpiredRow) bool { return r.ID == files[0] })
	if e != nil || idx < 0 {
		t.Fatal("lost retry", e)
	}
	for _, lease := range previous {
		if lease.ID == files[0] {
			if n, err := q.SupportRemoved(ctx, dbgen.SupportRemovedParams{ID: lease.ID, RetryAt: lease.RetryAt}); err != nil || n != 0 {
				t.Fatal("late result", n, err)
			}
		}
	}
	for i := range 2 {
		n, err := q.SupportRemoved(ctx, dbgen.SupportRemovedParams{ID: files[0], RetryAt: retried[idx].RetryAt})
		if err != nil || n != int64(1-i) {
			t.Fatal(n, err)
		}
	}
	if e = stage(&a.id, 1<<20); e != nil {
		t.Fatal("removal failed to release", e)
	}
	if stage(&a.id, 1) == nil {
		t.Fatal("double release")
	}
}

func TestSupportReminderLeasesAndExpiry(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	tx, e := a.pool.Begin(ctx)
	if e != nil {
		t.Fatal(e)
	}
	defer tx.Rollback(ctx)
	q := dbgen.New(tx)
	alert := func(want string, count int) {
		t.Helper()
		raw, e := q.SupportClaimAlert(ctx)
		var out struct {
			Kind  string    `json:"kind"`
			Count int       `json:"count"`
			Lease uuid.UUID `json:"lease"`
		}
		if e != nil || len(raw) > 0 && json.Unmarshal(raw, &out) != nil || out.Kind != want || out.Count != count {
			t.Fatalf("claim %s %s %v", want, raw, e)
		}
	}
	run := func(sql string, params ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql, params...); err != nil {
			t.Fatal(err)
		}
	}
	alert("", 0)
	if rev, e := q.SupportAlertCommand(ctx, dbgen.SupportAlertCommandParams{Command: "enable", Revision: 1}); e != nil || rev != 2 {
		t.Fatal(rev, e)
	}
	alert("", 0)
	for i := range 3 {
		data := fmt.Sprintf(`{"action":"create","token":"%s","title":"issue%d","category":"bug","body":"private text","source":"main"}`, uuid.NewV7(), i)
		_, e = q.SupportSubmit(ctx, dbgen.SupportSubmitParams{Owner: &a.id, Person: a.id.String(), Network: a.id.String(), Entry: catalog.NewPublicID(), Payload: []byte(data)})
		if e != nil {
			t.Fatal(e)
		}
	}
	var key string
	if err := tx.QueryRow(ctx, "SELECT id FROM support_tickets WHERE owner=$1 order by number limit 1", a.id).Scan(&key); err != nil {
		t.Fatal(err)
	}
	actor := uuid.NewV7()
	operate := func(cmd, raw string) {
		t.Helper()
		n, e := q.SupportOperate(ctx, dbgen.SupportOperateParams{Entry: key, Actor: actor, ActorName: "Staff", Command: cmd, Payload: []byte(raw)})
		if e != nil || n == 0 {
			t.Fatal(cmd, n, e)
		}
	}
	operate("priority", `{"revision":1,"priority":0}`)
	operate("note", `{"revision":2,"body":"never dispatch"}`)
	run("UPDATE support_alerts SET due_at=now() WHERE completed_at IS NULL")
	alert("p0", 1)
	alert("", 0)
	run("SELECT support_finish_alert(lease,'limited') FROM support_alerts WHERE lease IS NOT NULL")
	alert("", 0)
	run("UPDATE support_alert_config SET next_send=NULL")
	alert("digest", 2)
	run("SELECT support_finish_alert(lease,'') FROM support_alerts WHERE lease IS NOT NULL")
	// An interrupted dispatch releases its lease only after the persisted deadline.
	for i := range 4 {
		run("UPDATE support_alert_config SET next_send=NULL")
		run("UPDATE support_alerts SET due_at=now() WHERE completed_at IS NULL")
		alert("p0", 1)
		if i > 0 {
			run("SELECT support_finish_alert(lease,'upstream') FROM support_alerts WHERE lease IS NOT NULL")
		}
	}
	run("UPDATE support_alert_config SET next_send=NULL")
	run("UPDATE support_alerts SET due_at=now()")
	alert("", 0)
	operate("restrict", `{"revision":3,"duration":"hour","body":"internal"}`)
	run("UPDATE support_limits SET until_at=now()-interval '1 second' WHERE owner=$1", a.id)
	run("UPDATE support_tickets SET created_at=now()-interval '49 hours' WHERE owner=$1", a.id)
	for range 2 {
		if e = q.SupportSweep(ctx); e != nil {
			t.Fatal(e)
		}
	}
	var n int
	if err := tx.QueryRow(ctx, "select count(*) from inbox_events where owner=$1 and topic='ticket'", a.id).Scan(&n); err != nil || n != 2 {
		t.Fatal(n, err)
	}
	run("UPDATE support_alerts SET due_at=now() WHERE kind='idle' AND ticket IN (SELECT id FROM support_tickets WHERE owner=$1)", a.id)
	alert("digest", 3)
	run("INSERT INTO support_alerts(ticket,kind,group_key,due_at) SELECT $1,'reply','reply:'||$1::text,now()+n*interval '1 minute' FROM generate_series(5,8) n", key)
	if err := tx.QueryRow(ctx, "select count(distinct due_at) from support_alerts where kind='reply' and ticket=$1", key).Scan(&n); err != nil || n != 1 {
		t.Fatal("reply aggregation", n, err)
	}
	run("UPDATE support_alert_config SET next_send=NULL")
	run("UPDATE support_alerts SET due_at=now() WHERE kind='reply'")
	alert("reply", 4)
}
