//go:build integration

package main

import (
	"context"
	"flag"
	"net"
	"os"
	"strconv"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var source = flag.String("recovery-source", "", "disposable populated upgrade_test migrator configuration")
var target = flag.String("recovery-target", "", "empty gofurry_restore_ci migrator configuration")

func TestQuarantinedRestore(t *testing.T) {
	ctx := t.Context()
	config := func(path, name string) platform.DatabaseConfig {
		cfg, e := platform.LoadConfig(path)
		if e != nil || cfg.Database == nil || cfg.Database.Name != name || cfg.Database.Host != "127.0.0.1" || cfg.Database.User != "gofurry_migrator" {
			t.Fatal("requires isolated migration fixtures")
		}
		return *cfg.Database
	}
	src, dst := config(*source, "upgrade_test"), config(*target, "gofurry_restore_ci")
	if src.Port != dst.Port {
		t.Fatal("different test clusters")
	}
	open := func(db platform.DatabaseConfig) *pgx.Conn {
		pc, e := database.PoolConfig(db)
		if e != nil {
			t.Fatal(e)
		}
		conn, e := pgx.ConnectConfig(ctx, pc.ConnConfig)
		if e != nil {
			t.Fatal(e)
		}
		t.Cleanup(func() { _ = conn.Close(context.Background()) })
		return conn
	}
	before := open(src)
	root := t.TempDir()
	if e := os.Chmod(root, 0700); e != nil {
		t.Fatal(e)
	}
	exec := func(o options, action string) {
		t.Helper()
		if e := o.run(ctx, action); e != nil {
			t.Fatal(action, e)
		}
	}
	if _, e := before.Exec(ctx, `INSERT INTO user_sessions(digest,user_id,vault,expires_at)
 SELECT sha256(uuid_send(uuidv7())),owner,uuid_send(uuidv7()),now()+interval '1 hour' FROM gallery_shares WHERE title='migration';
 INSERT INTO support_alerts(kind,group_key,due_at) VALUES('test','held',now());
 UPDATE gallery_shares SET password_hash='fixture' WHERE title='migration'`); e != nil {
		t.Fatal(e)
	}
	exec(options{root: root, config: *source, env: "development"}, "backup")
	entries, e := os.ReadDir(root)
	if e != nil {
		t.Fatal(e)
	}
	var id string
	for _, v := range entries {
		if validID(v.Name()) {
			id = v.Name()
		}
	}
	m, e := verify(ctx, root, id)
	if e != nil || m.Total.Count != 3 {
		t.Fatal("snapshot", e)
	}
	if _, e = before.Exec(ctx, `DELETE FROM user_sessions;
 UPDATE gallery_shares SET phase='paused',password_hash=NULL WHERE title='migration';
 UPDATE gallery_shares SET phase='revoked' WHERE title='migration';
 DELETE FROM album_members;
 UPDATE support_alerts SET completed_at=now();
 UPDATE account_lifecycle SET state='deleting',close_at=now()+interval '1 day'`); e != nil {
		t.Fatal(e)
	}
	o := options{root: root, config: *target, id: id, target: net.JoinHostPort(dst.Host, strconv.Itoa(int(dst.Port))) + "/" + dst.Name}
	exec(o, "restore")
	o.apply = true
	exec(o, "restore")
	if o.run(ctx, "restore") == nil {
		t.Fatal("accepted populated target")
	}
	exec(o, "audit")
	restored := open(dst)
	var safe bool
	e = restored.QueryRow(ctx, `SELECT NOT has_database_privilege('gofurry_runtime',current_database(),'CONNECT')
 AND EXISTS(SELECT FROM gofurry_recovery.hold WHERE sealed)
 AND NOT EXISTS(SELECT FROM user_sessions) AND NOT EXISTS(SELECT FROM share_sync_state)
 AND EXISTS(SELECT FROM gallery_shares WHERE phase='active' AND password_hash IS NOT NULL)
 AND EXISTS(SELECT FROM support_alerts WHERE completed_at IS NULL)`).Scan(&safe)
	if e != nil || !safe {
		t.Fatal("stale access or scheduled effects not contained", e)
	}
}
