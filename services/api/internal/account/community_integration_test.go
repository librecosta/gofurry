//go:build integration

package account

import (
	"errors"
	"fmt"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func TestCommunityQuota(t *testing.T) {
	a := newStorageTest(t)
	call, _ := supportGateway(t, a)
	call("developer", "community?section=reviews", "", 403)
	call("operator", "community?section=reviews", "", 200)
	call("owner", "community?section=rules", "", 200)
	call("developer", "community/1234567890abcdef/publish", `{"reason":"approved","revision":1}`, 403)
	ctx := t.Context()
	create := func(n int) error {
		_, err := a.pool.Exec(ctx, `SELECT community_submit($1,'qa',$2,
 jsonb_build_object('token',$3::uuid,'action','submit','kind','game','identifier',$4::text,'title','Game','body','Details','rating','unknown','credit',false))`,
			a.id, catalog.NewPublicID(), fmt.Sprintf("019e1000-0000-7000-8000-%012d", n), fmt.Sprint(30500+n))
		return err
	}
	// Each fixture owns different IDs. No timing or winning request is assumed.
	results := make(chan error, 6)
	for i := range 6 {
		go func() { results <- create(i) }()
	}
	n := 0
	for range 6 {
		err := <-results
		if err == nil {
			n++
			continue
		}
		var pe *pgconn.PgError
		if !errors.As(err, &pe) || pe.Message != "support_active" {
			t.Fatal(err)
		}
	}
	if n != 5 {
		t.Fatal(n)
	}
	call("", "", fmt.Sprintf(`{"action":"create","category":"bug","token":"%s","title":"Feedback","body":"Separate quota"}`, uuid.NewV7()), 200)
	var ticket string
	if err := a.pool.QueryRow(ctx, `select id from support_tickets where owner=$1 and kind='submission' order by id limit 1`, a.id).Scan(&ticket); err != nil {
		t.Fatal(err)
	}
	call("operator", "tickets/"+ticket+"/duplicate", `{"revision":1}`, 200)
	if err := create(7); err != nil {
		t.Fatal(err)
	}
	call("operator", "tickets/"+ticket+"/reopen", `{"revision":2}`, 409)
}

func TestCommunityLifecycle(t *testing.T) {
	s := fixture(t)
	ctx := t.Context()
	tx, e := s.pool.Begin(ctx)
	if e != nil {
		t.Fatal(e)
	}
	defer tx.Rollback(ctx)
	run := func(sql string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	check := func(sql string, args ...any) {
		t.Helper()
		var ok bool
		if err := tx.QueryRow(ctx, "SELECT "+sql, args...).Scan(&ok); err != nil || !ok {
			t.Fatal(sql, err)
		}
	}
	reject := func(sql, reason string, args ...any) {
		t.Helper()
		run("SAVEPOINT denied")
		_, err := tx.Exec(ctx, sql, args...)
		var pe *pgconn.PgError
		if !errors.As(err, &pe) || pe.Message != reason {
			t.Fatalf("want %s, got %v", reason, err)
		}
		run("ROLLBACK TO denied")
	}
	q := dbgen.New(tx)
	a, b := uuid.NewV7(), uuid.NewV7()
	run("insert into account_lifecycle(id) values($1),($2)", a, b)
	run("insert into allocated_uids(uid) values(92000001),(92000002)")
	run("insert into users(id,uid) values($1,92000001),($2,92000002)", a, b)
	run(`insert into sites(id,public_id,slug,status,content_rating,published_at) values
 (uuidv7(),'f100000000000001','cp-site-a','published','sfw',now()),
 (uuidv7(),'f100000000000002','cp-site-b','published','sfw',now())`)
	run(`insert into site_localizations(site_id,locale,name,summary) select id,'en',slug,'Test site' from sites where slug in ('cp-site-a','cp-site-b')`)
	const overview = `community_read($1,'','{"action":"overview"}')`
	check(overview+` @> '{"tickets":{"total":0,"waiting":0,"active":0},"contributions":{"total":0},"reviews":{"total":0}}'`, a)
	check(`community_read($1,'','{"action":"settings"}') @> '{"show_membership":true,"show_contribution_history":true}'`, a)
	reject(`select community_read(NULL,'','{"action":"overview"}')`, "support_missing")
	run("update users set membership_tier='plus' where id=$1", a)
	run("insert into community_preferences(owner,show_membership,show_contribution_history) values($1,false,false)", a)
	const submit = `SELECT community_submit($1,'qa',$2,'{"action":"submit","kind":"site","title":"Site","body":"Private details","token":"019a0000-0000-7000-8000-000000000001","identifier":"https://submission.example/","rating":"sfw","credit":true}')`
	const key = "f200000000000001"
	reject(submit, "support_invalid", nil, key)
	run(submit, a, key)
	run(submit, a, key)
	run(submit, b, "f200000000000002")
	run(strings.Replace(submit, "8000-000000000001", "8000-000000000002", 1), a, "f200000000000003")
	check("count(*)=1 from support_tickets where owner=$1", a)
	check("(select credit from community_preferences where owner=$1)", a)
	run(`insert into site_addresses(id,site_id,url,kind,active) select uuidv7(),id,'https://taken.example','primary',true from sites where public_id='f100000000000002'`)
	addr, _, _ := catalog.SiteSearchAddress("http://taken.example/")
	result, e := q.CommunitySubmit(ctx, dbgen.CommunitySubmitParams{Locale: "en", Addresses: addr, RequestID: uuid.NewV7(), Person: a, Entry: "f200000000000004", Payload: []byte(`{}`)})
	if e != nil || !strings.Contains(string(result), "f100000000000002") {
		t.Fatal("visible duplicate", e)
	}

	const accept = `SELECT support_operate('f200000000000001',$1,'operator','accept','{"revision":1,"targets":["f100000000000001","f100000000000001","f100000000000002"]}')`
	reject(strings.Split(accept, `"targets"`)[0]+`"targets":[]}')`, "support_invalid", b)
	run(accept, b)
	run(accept, b)
	check("count(*)=2 from contribution_links where ticket=$1", key)
	check(`community_read($1,'','{"action":"contributions","page":0,"kind":"game"}') @> '{"all":1,"sites":1,"total":0}'`, a)
	check(`community_read($1,'','{"action":"contributions","page":0,"kind":"site"}') @> '{"all":1,"total":1}'`, a)
	check(`support_view($1,NULL,false,'{"kind":"submission","status":"done","q":"Site"}')->>'total'='1'`, a)
	check(`support_view($1,NULL,false,'{"kind":"feedback"}')->>'total'='0'`, a)
	patch := func(field string, enabled bool) {
		t.Helper()
		if err := q.CommunitySettings(ctx, dbgen.CommunitySettingsParams{Owner: a, Field: field, Enabled: enabled}); err != nil {
			t.Fatal(err)
		}
	}
	check(overview+` @> '{"tickets":{"total":1,"active":0},"contributions":{"total":1,"sites":1}}'`, a)
	const public = `community_read(NULL,'','{"action":"profile","uid":92000001,"page":0}')`
	check(public + ` @> '{"author":{"tier":null},"contributions_hidden":true}' AND NOT (` + public + ` ?| array['total','sites','items','more'])`)
	check("credit AND NOT show_membership AND NOT show_contribution_history FROM community_preferences WHERE owner=$1", a)
	check("credit from submissions where ticket=$1", key)
	patch("show_contribution_history", true)
	check(public + `->>'total'='1' AND ` + public + `#>>'{author,tier}' IS NULL`)
	patch("profile", false)
	patch("likes", false)
	check("NOT profile AND NOT likes AND credit FROM community_preferences WHERE owner=$1", a)
	patch("credit", false)
	patch("history", true)
	check("NOT credit AND history AND NOT profile FROM community_preferences WHERE owner=$1", a)
	check("profile AND likes AND credit AND NOT history FROM community_preferences WHERE owner=$1", b)
	check("show_contribution_history AND NOT show_membership FROM community_preferences WHERE owner=$1", a)
	patch("show_membership", true)
	check("NOT profile AND history FROM community_preferences WHERE owner=$1", a)
	check("membership_tier='plus' FROM users WHERE id=$1", a)
	patch("history", false)
	patch("profile", true)
	patch("credit", true)
	patch("likes", true)
	const messages = `message_page($1,'{"source":"submission","direction":"","locale":"en"}')`
	check("jsonb_array_length("+messages+"#>'{items,0,targets}')=2 AND "+messages+"::text NOT LIKE '%Private details%'", a)
	check("jsonb_array_length("+messages+"->'items')=0", b)
	check(`community_read($1,'','{"action":"contributions","page":0}')->>'total'='1'`, a)
	const profile = `community_read(NULL,'','{"action":"profile","uid":92000001,"page":0}')`
	check(profile + `->>'total'='1' AND ` + profile + `::text NOT LIKE '%Private details%'`)
	run("update submissions set credit=false where ticket=$1", key)
	check(profile + `->>'total'='0'`)
	run(`select support_operate('f200000000000001',$1,'operator','revoke','{"revision":2,"reason":"incorrect"}')`, b)
	check(`community_read($1,'','{"action":"contributions","page":0}')->>'total'='0'`, a)
	run("update community_preferences set profile=false where owner=$1", a)
	reject("SELECT "+profile, "support_missing")
	const review = `SELECT review_change($1,'f300000000000001','{"action":"save","kind":"site","target":"f100000000000001","id":"","revision":0,"body":"Great","positive":true,"spoiler":false}')`
	const like = `SELECT review_change($1,'','{"action":"like","kind":"site","target":"f100000000000001","id":"f300000000000001","liked":true}')`
	const count = `(community_read(NULL,'','{"action":"summary","kind":"site","target":"f100000000000001"}')->>'yes')::int`
	run(review, a)
	run(review, a)
	check(overview+` @> '{"contributions":{"total":0},"reviews":{"total":1,"recommended":1}}'`, a)
	patch("show_membership", false)
	check("community_identity(a,'')->>'tier' IS NULL FROM community_authors a WHERE a.id=$1", a)
	reject(like, "support_missing", a)
	check(strings.TrimPrefix(like, "SELECT ")+` @> '{"liked":true,"likes":1}'`, b)
	check(strings.TrimPrefix(like, "SELECT ")+` @> '{"liked":true,"likes":1}'`, b)
	check(strings.Replace(strings.TrimPrefix(like, "SELECT "), "true", "false", 1)+` @> '{"liked":false,"likes":0}'`, b)
	run(like, b)
	check(`community_read($1,'','{"action":"reviews","kind":"site","target":"f100000000000001","sort":"popular"}')
   @> '{"yes":1,"texts":1,"text_yes":1,"items":[{"liked":true,"likes":1}]}'`, b)
	check(`community_read($1,'','{"action":"reviews","kind":"site","target":"f100000000000001","page":1,"append":true}')
   = '{"more":false,"items":[]}'::jsonb`, b)
	check("count(*)=1 from inbox_events where community_ref='f300000000000001' and owner=$1", a)
	check(`community_read($1,'','{"action":"mine","page":0,"id":"","kind":"game","locale":"en"}') @> '{"total":0,"all":1,"yes":1}'`, a)
	check("count(*)=2 from message_index($1) where source='submission' and not seen", a)
	n, err := q.ChangeInbox(ctx, dbgen.ChangeInboxParams{Owner: a, Through: 1 << 60, Source: "submission"})
	if err != nil || n != 2 {
		t.Fatal(n, err)
	}
	check("count(*)=1 from message_index($1) where source='community' and not seen", a)
	check("count(*)=0 from message_index($1) where source='submission' and not seen", a)
	// Equal timestamps must not skip the next event at the page boundary.
	run(`SELECT community_notice($1,'f300000000000001',null,'测试','Test') FROM generate_series(1,24)`, a)
	check(`jsonb_array_length(message_page($1,'{"source":"community","direction":""}')->'items')=12`, a)
	check(`jsonb_array_length(message_page($1,jsonb_build_object('source','community','direction','newer','cursor',number,'stamp',published_at))->'items')=13
 from (select * from message_index($1) where source='community' order by published_at,number offset 11 limit 1) x`, a)
	check(count + "=1")
	run("update account_lifecycle set close_at=now()+interval '1 day' where id=$1", a)
	check(count + "=0")
	run("update account_lifecycle set close_at=null where id=$1", a)
	check(count + "=1")
	const report = `select community_submit($1,'qa',$2,'{"action":"report","id":"f300000000000001","category":"spam","title":"Report","body":"Issue","token":"019a0000-0000-7000-8000-000000000003"}')`
	run(report, b, "f400000000000001")
	run(strings.Replace(report, "000003\"", "000004\"", 1), b, "f400000000000002")
	check("count(*)=1 from review_reports where review='f300000000000001'")
	check(count + "=1")
	const manage = `SELECT community_manage('f300000000000001',$1,$2,jsonb_build_object('revision',$3::int,'reason','Reason','duration','day'))`
	run(manage, b, "hide", 1)
	check(count + "=0")
	reject(like, "support_missing", b)
	run(manage, b, "publish", 2)
	check(count + "=1")
	const product = `SELECT community_manage('92000001',$1,'product',jsonb_build_object(
 'product','main','state',$2::text,'revision',$3::bigint,'reason','Reason','note','','code',$4::text))`
	var decision int64
	if err := tx.QueryRow(ctx, product, b, "frozen", 0, "safety").Scan(&decision); err != nil || decision == 0 {
		t.Fatal("freeze", err)
	}
	reject(like, "support_limited", a)
	check(count + "=1")
	run(product, b, "active", decision, "restore")
	check("service_status($1,'main')='active'", a)
	update := strings.NewReplacer(`"id":""`, `"id":"f300000000000001"`, `"revision":0`, `"revision":3`, "Great", "").Replace(review)
	reject(update, "support_conflict", b)
	run(update, a)
	check(count + "=1")
	check("count(*)=0 from review_likes where review='f300000000000001'")
	reject(like, "support_missing", b)
	run("update sites set content_rating='nsfw' where public_id='f100000000000001'")
	reject("select "+count, "support_missing")
	if err := q.CommunityMode(ctx); err != nil {
		t.Fatal(err)
	}
	check(count + "=1")
	run(`select community_manage('f400000000000003',$1,'rule','{"term":"phish","effect":"pending","enabled":true,"revision":0}')`, b)
	run(strings.NewReplacer(`"revision":3`, `"revision":4`, `"body":""`, `"body":"Phish"`).Replace(update), a)
	check(count + "=0")
	check("status='pending' from community_reviews where id='f300000000000001'")
	run(manage, b, "reject", 5)
	check(count + "=0")
	run(manage, b, "publish", 6)
	check(count + "=1")
	// Editing a hidden review queues the replacement. Deleting and posting
	// again must not remove that hold or bring back the original likes.
	run(manage, b, "hide", 7)
	run(strings.NewReplacer(`"revision":3`, `"revision":8`, `"body":""`, `"body":"Replacement"`).Replace(update), a)
	run(`SELECT review_change($1,'','{"action":"delete","kind":"site","target":"f100000000000001","id":"f300000000000001","revision":9}')`, a)
	run(strings.Replace(review, "f300000000000001", "f300000000000002", 1), a)
	check("status='pending' from community_reviews where id='f300000000000002'")
	check(count + "=0")
	run(strings.Replace(manage, "f300000000000001", "f300000000000002", 1), b, "publish", 1)
	check(count + "=1")
	run("delete from users where id=$1", a)
	check(count + "=0")
	run("update sites set status='draft' where public_id='f100000000000001'")
	reject("select "+count, "support_missing")
}

func TestReviewRace(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	person := uuid.NewV7()
	galleryLogin(t, a.Service, person)
	site := catalog.NewPublicID()
	if _, err := a.pool.Exec(ctx, `insert into sites(id,public_id,slug,status,content_rating,published_at)
 values(uuidv7(),$1,'review-'||$1,'published','sfw',now())`, site); err != nil {
		t.Fatal(err)
	}
	defer a.pool.Exec(ctx, "delete from sites where public_id=$1", site)
	parallel := func(sql string, actor uuid.UUID, id string) {
		t.Helper()
		errs := make(chan error, 4)
		for range 4 {
			go func() { _, e := a.pool.Exec(ctx, sql, actor, id, site); errs <- e }()
		}
		for range 4 {
			if err := <-errs; err != nil {
				t.Fatal(err)
			}
		}
	}
	ticket := catalog.NewPublicID()
	if _, err := a.pool.Exec(ctx, `SELECT community_submit($1,'fixture',$2,jsonb_build_object('kind','site_fix','target',$3::text,'category','taxonomy','title','Correction','action','submit','body','Tag','credit',true,'token','019dabc0-0000-7000-8000-000000000006'))`, a.id, ticket, site); err != nil {
		t.Fatal(err)
	}
	parallel(`SELECT support_operate($2,$1,'Operator','accept',jsonb_build_object('revision',1,'targets',jsonb_build_array($3::text)))`, person, ticket)
	var accepted bool
	if err := a.pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM contribution_links WHERE ticket=$1)=1
 AND (SELECT count(*) FROM support_history WHERE ticket=$1 AND action='accept')=1
 AND (SELECT count(*) FROM inbox_events WHERE ticket=$1)=1`, ticket).Scan(&accepted); err != nil || !accepted {
		t.Fatal("concurrent acceptance", err)
	}
	call, _ := supportGateway(t, a)
	call("operator", "tickets/"+ticket+"/reopen", `{"revision":2}`, 409)
	call("operator", "tickets/"+ticket+"/revoke", `{"revision":2,"reason":"wrong target"}`, 200)
	call("operator", "tickets/"+ticket+"/reprocess", `{"revision":3}`, 200)
	rid := catalog.NewPublicID()
	parallel(`SELECT review_change($1,$2,jsonb_build_object('action','save','kind','site','target',$3::text,'id','','body','Helpful','positive',true,'spoiler',false,'revision',0))`, a.id, rid)
	parallel(`SELECT review_change($1,'',jsonb_build_object('action','like','kind','site','target',$3::text,'id',$2::text,'liked',true))`, person, rid)
	var ok bool
	err := a.pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM community_reviews WHERE site=$1)=1
 AND (SELECT count(*) FROM review_likes WHERE review=$2)=1 AND (SELECT count(*) FROM inbox_events WHERE community_ref=$2)=1`, site, rid).Scan(&ok)
	if err != nil || !ok {
		t.Fatal("duplicate rating, like or delivery", err)
	}
}
