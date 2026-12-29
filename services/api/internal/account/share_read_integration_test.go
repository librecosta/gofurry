//go:build integration

package account

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallery"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/rs/zerolog"
)

func shareReader(cache *platform.Redis) *gallery.Uploader {
	u := gallery.NewUploader(&platform.GalleryConfig{Environment: "development", SigningKey: strings.Repeat("A", 43)})
	u.ShareDelivery(nil, "fixture")
	u.TrackShares(cache, zerolog.Nop())
	return u
}

func TestShareGeneration(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	root := a.call(t, "POST", folderPath, `{"name":"root"}`, 200, "").ID
	child := a.call(t, "POST", folderPath, fmt.Sprintf(`{"name":"child","parent_id":%q}`, root), 200, "").ID
	item := a.publish(t, "a", child)
	link := a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"create","kind":"folder","sync":true,"target":%q,"options":{"download":"preview","strip":true,"allow_save":true,"nsfw":false}}`, root), 200, "")
	id := uuid.MustParse(link.ID)
	q := dbgen.New(a.pool)
	u := shareReader(nil)
	r := gallery.GuestRequest{Action: "visit", Slug: link.Slug}
	check := func(n int) {
		t.Helper()
		out, err := u.Guest(ctx, q, r, false)
		if err != nil || out.(fiber.Map)["total"] != n {
			t.Fatal("unexpected membership", n, err)
		}
	}
	stamp := func() string {
		t.Helper()
		var s string
		if err := a.pool.QueryRow(ctx, `SELECT concat_ws('/',s.xmin,x.xmin,m.xmin,x.revision) FROM gallery_shares s
   JOIN share_sync_state x ON x.link=s.id JOIN share_items m ON m.link=s.id WHERE s.id=$1`, id).Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}
	before := stamp()
	a.publish(t, "b", "")
	a.call(t, "PATCH", "/images/"+item.Image, `{"author_name":"edited"}`, 200, "")
	check(1)
	if before != stamp() {
		t.Fatal("unrelated edits rewrote the link, checkpoint or member")
	}

	// A clean visit can finish even while someone else owns the link lock.
	tx, err := a.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func(tx pgx.Tx) { _ = tx.Rollback(ctx) }(tx)
	if _, err = tx.Exec(ctx, "SELECT FROM gallery_shares WHERE id=$1 FOR UPDATE", id); err != nil {
		t.Fatal(err)
	}
	check(1)
	a.call(t, "PATCH", folderPath+"/"+child, `{"parent_id":null}`, 200, "")
	_, err = q.ShareVisit(ctx, dbgen.ShareVisitParams{Slug: r.Slug, Revision: link.Version, Operation: "page", Env: "development"})
	var busy *pgconn.PgError
	if !errors.As(err, &busy) || busy.Code != "55P03" {
		t.Fatal("dirty read must yield", err)
	}
	canceled, cancel := context.WithCancel(ctx)
	cancel()
	if _, err = u.Guest(canceled, q, r, false); err == nil {
		t.Fatal("canceled read")
	}
	if err = tx.Rollback(ctx); err != nil {
		t.Fatal(err)
	}

	var group sync.WaitGroup
	for range 12 {
		group.Go(func() {
			out, e := u.Guest(ctx, q, r, false)
			if e != nil || out.(fiber.Map)["total"] != 0 {
				t.Error("departed image exposed", e)
			}
		})
	}
	group.Wait()
	check(0)
	if a.pool.Stat().AcquiredConns() != 0 {
		t.Fatal("leaked connection")
	}
	a.call(t, "PATCH", folderPath+"/"+child, fmt.Sprintf(`{"parent_id":%q}`, root), 200, "")
	check(1)
	// A source change committed after an uncommitted sync stays dirty.
	a.call(t, "PATCH", folderPath+"/"+child, `{"name":"renamed"}`, 200, "")
	tx, err = a.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func(tx pgx.Tx) { _ = tx.Rollback(ctx) }(tx)
	if _, err = tx.Exec(ctx, "SELECT share_sync(s,100,false) FROM gallery_shares s WHERE id=$1 FOR UPDATE", id); err != nil {
		t.Fatal(err)
	}
	a.call(t, "PATCH", "/images/"+item.Image, `{"folder_id":null}`, 204, "")
	if err = tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	check(0)
}

// Interpose a committed policy change between media preparation and delivery.
type beforeGrant struct {
	dbgen.DBTX
	change func()
}

func (b beforeGrant) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	if strings.Contains(sql, "-- name: ShareGrantCurrent ") {
		b.change()
	}
	return b.DBTX.QueryRow(ctx, sql, args...)
}

func TestShareRecheck(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	i := a.publish(t, "c", "")
	album := a.call(t, "POST", "/albums", `{"action":"create","name":"source"}`, 200, "").ID
	add := func() {
		a.call(t, "POST", "/albums", fmt.Sprintf(`{"action":"add","id":%q,"images":[%q]}`, album, i.Image), 200, "")
	}
	add()
	u := shareReader(nil)
	for _, change := range []string{
		"phase='paused'", "phase='revoked'", "expires=now()", "password_hash='changed'", "download='view',allow_save=false", "allow_save=false", "remove", "rating", "close",
	} {
		t.Run(change, func(t *testing.T) {
			link := a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"create","kind":"album","sync":true,"target":%q,"options":{"download":"original","strip":false,"allow_save":true,"nsfw":false}}`, album), 200, "")
			id := uuid.MustParse(link.ID)
			var alias uuid.UUID
			if err := a.pool.QueryRow(ctx, "SELECT alias FROM share_items WHERE link=$1", id).Scan(&alias); err != nil {
				t.Fatal(err)
			}
			r := gallery.GuestRequest{Action: "save", Slug: link.Slug, Asset: &alias}
			changed := false
			q := dbgen.New(beforeGrant{a.pool, func() {
				changed = true
				switch change {
				case "remove":
					a.execStorage(t, "DELETE FROM album_members WHERE owner=$1 AND album=$2", uuid.MustParse(album))
				case "rating":
					a.execStorage(t, "UPDATE gallery_ratings SET nsfw=true WHERE content IN (SELECT content_id FROM gallery_images WHERE user_id=$1)")
				case "close":
					a.execStorage(t, "UPDATE account_lifecycle SET close_at=now() WHERE id=$1")
				default:
					a.execStorage(t, "UPDATE gallery_shares SET version=version+1,"+change+" WHERE owner=$1 AND id=$2", id)
				}
			}})
			out, err := u.Guest(ctx, q, r, false)
			if err != nil || !changed || out.(fiber.Map)["items"] != nil {
				t.Fatal("stale grant", err)
			}
			if change == "rating" {
				a.execStorage(t, "UPDATE gallery_ratings SET nsfw=false WHERE content IN (SELECT content_id FROM gallery_images WHERE user_id=$1)")
			}
			if change == "remove" {
				var valid bool
				if err = a.pool.QueryRow(ctx, "SELECT share_import_valid($1,$2,$3,$4,false)", id, link.Version, alias, uuid.MustParse(i.Content)).Scan(&valid); err != nil || valid {
					t.Fatal("stale import accepted", err)
				}
				add()
			}
		})
	}
}

// Model both an uncommitted write and an ambiguous successful commit.
type interruptedWrite struct {
	dbgen.DBTX
	committed bool
}

func (b interruptedWrite) Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error) {
	if !strings.Contains(sql, "-- name: ApplyShareStats ") {
		return b.DBTX.Exec(ctx, sql, args...)
	}
	if b.committed {
		if _, err := b.DBTX.Exec(ctx, sql, args...); err != nil {
			return pgconn.CommandTag{}, err
		}
	}
	return pgconn.CommandTag{}, context.Canceled
}

func TestShareStatsRecovery(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	cfg, err := platform.LoadConfig(*configFile)
	if err != nil {
		t.Fatal(err)
	}
	cfg.Redis.KeyPrefix = "gofurry:v1:{" + uuid.NewV7().String() + "}:"
	cache := platform.NewRedis(cfg.Redis)
	t.Cleanup(func() { _ = cache.Close() })
	u, v := shareReader(cache), shareReader(cache)
	i := a.publish(t, "a", "")
	create := func() intentResult {
		return a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"create","kind":"image","images":[%q],"options":{"download":"preview","strip":true,"nsfw":false}}`, i.Image), 200, "")
	}
	link, other := create(), create()
	id := uuid.MustParse(link.ID)
	var alias uuid.UUID
	if err = a.pool.QueryRow(ctx, "SELECT alias FROM share_items WHERE link=$1", id).Scan(&alias); err != nil {
		t.Fatal(err)
	}
	q := dbgen.New(a.pool)
	visit := func(reader *gallery.Uploader, slug, action string) {
		r := gallery.GuestRequest{Action: action, Slug: slug}
		if action == "download" || action == "preview" {
			r.Asset = &alias
		}
		out, e := reader.Guest(ctx, q, r, false)
		if e != nil || out.(fiber.Map)["total"] != 1 {
			t.Error("visit", e)
		}
	}
	var last time.Time
	check := func(want int) {
		t.Helper()
		var visits, downloads int
		var at time.Time
		if e := a.pool.QueryRow(ctx, "SELECT visits,downloads,last_visit FROM gallery_shares WHERE id=$1 AND version=$2", id, link.Version).Scan(&visits, &downloads, &at); e != nil || visits != want || downloads != 1 || at.Before(last) {
			t.Fatal(e, visits, downloads, at)
		}
		last = at
	}
	visit(u, link.Slug, "visit")
	visit(u, link.Slug, "page")
	visit(u, link.Slug, "preview")
	visit(u, link.Slug, "download")
	visit(u, other.Slug, "visit")
	for _, committed := range []bool{false, true} {
		if e := u.FlushStats(ctx, dbgen.New(interruptedWrite{a.pool, committed})); !errors.Is(e, context.Canceled) {
			t.Fatal("lost response", e)
		}
		if committed {
			check(1)
		}
		visit(v, link.Slug, "visit")
	}
	var wg sync.WaitGroup
	for j := range 24 {
		wg.Go(func() {
			reader := []*gallery.Uploader{u, v}[j%2]
			visit(reader, link.Slug, "visit")
			if j%3 == 0 {
				if e := reader.FlushStats(ctx, q); e != nil {
					t.Error(e)
				}
			}
		})
	}
	wg.Wait()
	if err = u.FlushStats(ctx, q); err != nil {
		t.Fatal(err)
	}
	check(27)
	var n int
	if err = a.pool.QueryRow(ctx, "SELECT visits FROM gallery_shares WHERE id=$1", uuid.MustParse(other.ID)).Scan(&n); err != nil || n != 1 {
		t.Fatal("counter crossed links", err, n)
	}
	visit(v, other.Slug, "visit")
	a.execStorage(t, "DELETE FROM gallery_shares WHERE owner=$1 AND id=$2", uuid.MustParse(other.ID))
	if err = v.FlushStats(ctx, q); err != nil {
		t.Fatal(err)
	}
	if err = a.pool.QueryRow(ctx, "SELECT count(*) FROM gallery_shares WHERE id=$1", uuid.MustParse(other.ID)).Scan(&n); err != nil || n != 0 {
		t.Fatal("resurrection", err)
	}
	if n, err := cache.ZCard(ctx, cache.Namespace("share-stats")+"active").Result(); err != nil || n != 0 {
		t.Fatal("queue", n, err)
	}
	stale := fmt.Sprintf(`{"id":%q,"at":%d,"rows":[{"link":%q,"visits":50,"downloads":0,"last_ms":0}]}`, uuid.NewV7(), time.Now().Add(-3*time.Hour).Unix(), id)
	if rows, e := q.ApplyShareStats(ctx, []byte(stale)); e != nil || rows != 0 {
		t.Fatal("expired replay", e)
	}
	_ = cache.Close()
	visit(u, link.Slug, "visit")
	check(27)
}

func TestShareOrderAndLimit(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	first, second := a.publish(t, "a", ""), a.publish(t, "b", "")
	album := a.call(t, "POST", "/albums", `{"action":"create","name":"order"}`, 200, "").ID
	add := func(image string) {
		a.call(t, "POST", "/albums", fmt.Sprintf(`{"action":"add","id":%q,"images":[%q]}`, album, image), 200, "")
	}
	add(first.Image)
	link := a.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"create","kind":"album","target":%q,"sync":true,"options":{"download":"view","strip":true,"nsfw":false}}`, album), 200, "")
	add(second.Image)
	id := uuid.MustParse(link.ID)
	// Simulate a temporarily reduced allowance. The earlier member wins
	// even if the new addition sorts first.
	a.execStorage(t, "UPDATE album_members SET rank=0 WHERE owner=$1 AND image=$2", uuid.MustParse(second.Image))
	a.execStorage(t, "INSERT INTO gallery_ratings SELECT content_id,false FROM gallery_images WHERE user_id=$1 ON CONFLICT DO NOTHING")
	var overflow bool
	if err := a.pool.QueryRow(ctx, "SELECT share_sync(s,1,false) FROM gallery_shares s WHERE id=$1 FOR UPDATE", id).Scan(&overflow); err != nil || !overflow {
		t.Fatal("overflow", err)
	}
	var alias uuid.UUID
	if err := a.pool.QueryRow(ctx, "SELECT alias FROM share_items WHERE link=$1 AND image=$2 AND present", id, uuid.MustParse(first.Image)).Scan(&alias); err != nil {
		t.Fatal(err)
	}
	u := shareReader(nil)
	read := func(pos int) {
		t.Helper()
		out, err := u.Guest(ctx, dbgen.New(a.pool), gallery.GuestRequest{Action: "page", Slug: link.Slug}, false)
		if err != nil {
			t.Fatal(err)
		}
		items := out.(fiber.Map)["items"].([]fiber.Map)
		if len(items) != 2 || items[pos]["id"] != alias {
			t.Fatal("lost member or order")
		}
	}
	read(1)
	a.execStorage(t, "UPDATE album_members SET rank=3 WHERE owner=$1 AND image=$2", uuid.MustParse(second.Image))
	read(0)
}
