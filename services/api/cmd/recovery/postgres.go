package main

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime/debug"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

func postgres(ctx context.Context, db platform.DatabaseConfig, tool string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, tool, args...)
	// PoolConfig already rejected ambient PG* variables. Keep secrets off argv.
	cmd.Env = append(os.Environ(), "PGHOST="+db.Host, "PGPORT="+strconv.Itoa(int(db.Port)),
		"PGUSER="+db.User, "PGPASSWORD="+db.Password, "PGSSLMODE="+db.SSLMode,
		"PGSSLROOTCERT="+db.SSLRootCert, "PGCONNECT_TIMEOUT=10", "PGAPPNAME=gofurry-recovery")
	return cmd
}

func version(ctx context.Context, name string) (string, error) {
	b, e := exec.CommandContext(ctx, name, "--version").Output()
	if e != nil || !strings.HasPrefix(string(b), name+" (PostgreSQL) 18.") {
		return "", errors.New("PostgreSQL 18 client tools required")
	}
	return strings.TrimSpace(string(b)), nil
}

func sourceRevision() string {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return ""
	}
	var revision string
	for _, s := range info.Settings {
		if s.Key == "vcs.revision" {
			revision = s.Value
		}
		if s.Key == "vcs.modified" && s.Value == "true" {
			return ""
		}
	}
	return revision
}

func (o options) backup(ctx context.Context, conn *pgx.Conn, db platform.DatabaseConfig) error {
	tool, e := version(ctx, "pg_dump")
	if e != nil {
		return e
	}
	id := uuid.NewV7().String()
	m := manifest{ID: id, Format: 1, Started: time.Now().UTC(), Database: db.Name, Environment: o.env, Tool: tool, Revision: sourceRevision()}
	dir := filepath.Join(o.root, ".partial-"+id)
	if os.Mkdir(dir, 0700) != nil {
		return errors.New("cannot stage backup")
	}
	tx, e := conn.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if e != nil {
		return errors.New("cannot begin snapshot")
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	var snap string
	// The start of the first statement is a conservative bound on snapshot acquisition.
	e = tx.QueryRow(ctx, `SELECT pg_export_snapshot(),statement_timestamp(),current_setting('server_version'),
 (SELECT max(version_id) FROM public.goose_db_version WHERE is_applied),
 to_regnamespace('gofurry_recovery') IS NULL AND NOT EXISTS (
 SELECT FROM gallery_images i WHERE NOT EXISTS (SELECT FROM gallery_uploads u
 WHERE u.user_id=i.user_id AND u.image_id=i.id AND u.content_id=i.content_id AND u.state='confirmed'))`).Scan(&snap, &m.Snapshot, &m.Server, &m.Migration, &m.Complete)
	if e != nil || !m.Complete {
		return errors.New("unavailable or quarantined source")
	}
	m.Snapshot = m.Snapshot.UTC()
	start := time.Now()
	e = writeFile(filepath.Join(dir, archive), func(w io.Writer) error {
		cmd := postgres(ctx, db, "pg_dump", "--no-password", "--format=custom", "--compress=3", "--no-acl", "--lock-wait-timeout=10s", "--snapshot="+snap, "--dbname="+db.Name)
		cmd.Stdout = w
		if cmd.Run() != nil {
			return errors.New("pg_dump failed; check PostgreSQL logs and free space")
		}
		return nil
	})
	if e != nil {
		return e
	}
	m.DumpMS = time.Since(start).Milliseconds()
	start = time.Now()
	e = writeFile(filepath.Join(dir, objects), func(w io.Writer) error { return enumerate(ctx, tx, &m, w) })
	if e != nil {
		return e
	}
	m.InventoryMS = time.Since(start).Milliseconds()
	if tx.Commit(ctx) != nil {
		return errors.New("snapshot transaction interrupted")
	}
	if m.Dump, e = digest(ctx, filepath.Join(dir, archive)); e != nil {
		return e
	}
	if m.Inventory, e = digest(ctx, filepath.Join(dir, objects)); e != nil {
		return e
	}
	m.Finished = time.Now().UTC()
	if e = writeFile(filepath.Join(dir, metadata), func(w io.Writer) error { return json.MarshalWrite(w, m) }); e != nil {
		return e
	}
	hash, e := digest(ctx, filepath.Join(dir, metadata))
	if e != nil {
		return e
	}
	if e = writeFile(filepath.Join(dir, seal), func(w io.Writer) error { _, err := io.WriteString(w, hash.SHA); return err }); e != nil {
		return e
	}
	if ctx.Err() != nil || os.Rename(dir, filepath.Join(o.root, id)) != nil {
		return errors.New("point was not published")
	}
	return output(m)
}

func isolated(ctx context.Context, conn *pgx.Conn, empty bool) error {
	var ok bool
	e := conn.QueryRow(ctx, `SELECT datdba=current_user::regrole
 AND NOT has_database_privilege('gofurry_runtime',d.oid,'CONNECT')
 AND NOT EXISTS(SELECT FROM pg_stat_activity WHERE datid=d.oid AND pid<>pg_backend_pid() AND backend_type='client backend')
 AND CASE WHEN $1 THEN
 NOT EXISTS(SELECT FROM pg_namespace WHERE nspname NOT IN ('public','information_schema') AND nspname !~ '^pg_')
 AND NOT EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace)
 AND NOT EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace)
 AND NOT EXISTS(SELECT FROM pg_type WHERE typnamespace='public'::regnamespace)
 AND NOT EXISTS(SELECT FROM pg_largeobject_metadata)
 ELSE to_regclass('gofurry_recovery.hold') IS NOT NULL END
 FROM pg_database d WHERE datname=current_database()`, empty).Scan(&ok)
	if e != nil || !ok {
		return errTarget
	}
	return nil
}

func (o options) restore(ctx context.Context, conn *pgx.Conn, db platform.DatabaseConfig, m manifest) error {
	if _, e := version(ctx, "pg_restore"); e != nil {
		return e
	}
	if !o.apply {
		return output(map[string]any{"dry_run": true, "target": db.Name, "id": m.ID})
	}
	// A separate committed fence survives failure, including interruption after
	// pg_restore has committed. A failed run always needs another empty database.
	tx, e := conn.Begin(ctx)
	if e != nil {
		return errTarget
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	_, e = tx.Exec(ctx, `CREATE SCHEMA gofurry_recovery;
 REVOKE ALL ON SCHEMA gofurry_recovery FROM PUBLIC;
 CREATE TABLE gofurry_recovery.hold(id text PRIMARY KEY, sealed boolean NOT NULL DEFAULT false)`)
	if e != nil {
		return errTarget
	}
	if _, e = tx.Exec(ctx, "INSERT INTO gofurry_recovery.hold(id) VALUES($1)", m.ID); e != nil || tx.Commit(ctx) != nil {
		return errTarget
	}
	f, e := os.Open(filepath.Join(o.root, o.id, archive))
	if e != nil {
		return errInvalid
	}
	defer func() { _ = f.Close() }()
	cmd := postgres(ctx, db, "pg_restore", "--no-password", "--single-transaction", "--exit-on-error", "--no-acl", "--no-owner", "--dbname="+db.Name)
	cmd.Stdin = f
	if cmd.Run() != nil {
		return errors.New("restore failed; leave isolated and retry on a fresh target")
	}
	if isolated(ctx, conn, false) != nil {
		return errTarget
	}
	// The archive retains original rows as evidence. No restored session or
	// lease is trusted. Dynamic scopes require a fresh sync.
	if _, e = conn.Exec(ctx, `DELETE FROM public.user_sessions; DELETE FROM public.share_sync_state;
 UPDATE gofurry_recovery.hold SET sealed=true`); e != nil {
		return errReview
	}
	return audit(ctx, conn, m)
}
