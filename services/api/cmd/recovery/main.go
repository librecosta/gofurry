// Command recovery runs offline. It never constructs an HTTP server or a job runner.
package main

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"net"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/spf13/cobra"
)

type options struct {
	prefix, after                            string
	rate, pages, limit                       int
	root, id, config, target, inventory, env string
	days                                     int
	apply, complete                          bool
}

var (
	targetName = regexp.MustCompile("^gofurry_restore_[a-z0-9_]{1,40}$")
	identifier = regexp.MustCompile("^[a-z][a-z0-9_]{0,62}$")
	errTarget  = errors.New("requires a dedicated empty gofurry_restore_* database owned by the migrator, without runtime CONNECT, and exact --target host:port/database")
	errInvalid = errors.New("invalid or incomplete recovery point")
	errReview  = errors.New("review required; keep isolated")
)

func output(v any) error {
	if err := json.MarshalWrite(os.Stdout, v); err != nil {
		return err
	}
	_, err := fmt.Println()
	return err
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	cmd := command()
	if err := cmd.ExecuteContext(ctx); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func command() *cobra.Command {
	var o options
	root := &cobra.Command{Use: "recovery", Short: "Offline PostgreSQL recovery points and private media reconciliation (JSON)", SilenceUsage: true, SilenceErrors: true}
	root.PersistentFlags().StringVar(&o.root, "root", "", "absolute private backup directory (0700), one database and environment")
	_ = root.MarkPersistentFlagRequired("root")
	for _, entry := range []struct{ name, description string }{
		{"backup", "Export one PostgreSQL 18 snapshot and its expected objects"},
		{"status", "Verify all points, list retention candidates and check 24h RPO"},
		{"verify", "Validate a specific recovery point"},
		{"prune", "Preview managed point expiry, preserving the newest valid point"},
		{"restore", "Check an isolated destination; --apply restores it under quarantine"},
		{"audit", "Read-only consistency and held-work checks on a restored target"},
		{"scan", "Explicit bounded private LIST and HEAD checks, output sensitive JSONL"},
		{"compare", "Merge a sorted inventory against expected objects, emit differences as JSON lines"},
	} {
		c := &cobra.Command{Use: entry.name, Short: entry.description, Args: cobra.NoArgs, RunE: func(cmd *cobra.Command, _ []string) error {
			ctx, cancel := context.WithTimeout(cmd.Context(), 2*time.Hour)
			defer cancel()
			return o.run(ctx, cmd.Name())
		}}
		f := c.Flags()
		switch entry.name {
		case "backup", "restore", "audit":
			f.StringVar(&o.config, "config", "", "explicit migrator YAML")
			_ = c.MarkFlagRequired("config")
		}
		switch entry.name {
		case "verify", "restore", "audit", "compare", "scan":
			f.StringVar(&o.id, "id", "", "recovery point UUID")
			_ = c.MarkFlagRequired("id")
		}
		switch entry.name {
		case "backup":
			f.StringVar(&o.env, "environment", "", "storage namespace (development or production)")
			_ = c.MarkFlagRequired("environment")
		case "restore", "audit":
			f.StringVar(&o.target, "target", "", "confirm exact host:port/gofurry_restore_name")
			_ = c.MarkFlagRequired("target")
		case "prune", "status":
			f.IntVar(&o.days, "days", 14, "retention in days (7–14)")
		case "scan":
			f.StringVar(&o.config, "config", "", "explicit YAML with gallery storage configuration")
			_ = c.MarkFlagRequired("config")
			f.StringVar(&o.prefix, "prefix", "", "gallery/ or support/")
			_ = c.MarkFlagRequired("prefix")
			f.IntVar(&o.pages, "pages", 1, "maximum LIST pages (1-2000)")
			f.IntVar(&o.rate, "rate", 10, "combined LIST and HEAD per second (1-50)")
			f.IntVar(&o.limit, "limit", 100, "keys per page (1-500)")
			f.StringVar(&o.after, "after", "", "opaque continuation from the previous successful command")
		case "compare":
			f.StringVar(&o.inventory, "inventory", "", "sorted observed object JSONL, one namespace/key per line")
			_ = c.MarkFlagRequired("inventory")
			f.BoolVar(&o.complete, "complete", false, "inventory covers every namespace; absent keys count as missing")
		}
		if entry.name == "restore" || entry.name == "prune" {
			f.BoolVar(&o.apply, "apply", false, "execute the reviewed operation")
		}
		root.AddCommand(c)
	}
	return root
}

func (o options) run(ctx context.Context, action string) error {
	info, e := os.Lstat(o.root)
	if e != nil || !filepath.IsAbs(o.root) || !info.IsDir() || !private(info) {
		return errors.New("use a private absolute backup directory")
	}
	if action == "status" {
		return o.list(ctx, false)
	}
	// No overlapping writers, pruning during restore or reading a partial inventory.
	if action == "backup" || action == "restore" && o.apply || action == "prune" && o.apply {
		lock := filepath.Join(o.root, ".recovery-lock")
		if os.Mkdir(lock, 0700) != nil {
			return errors.New("backup directory locked or unavailable; inspect interrupted operations")
		}
		defer func() {
			if os.Remove(lock) != nil {
				fmt.Fprintln(os.Stderr, "operation lock needs operator review")
			}
		}()
	}
	if action == "prune" {
		return o.list(ctx, true)
	}
	var point manifest
	if action != "backup" {
		point, e = verify(ctx, o.root, o.id)
		if e != nil {
			return e
		}
		switch action {
		case "verify":
			return output(point)
		case "compare":
			return o.compare(ctx, point)
		case "scan":
			return o.scan(ctx, point)
		}
	} else {
		if o.env != "production" && o.env != "development" {
			return errors.New("specify the storage environment")
		}
		if e = attempt(o.root, "started"); e != nil {
			return e
		}
		done := false
		defer func() {
			if !done {
				_ = attempt(o.root, "failed")
			}
		}()
		e = o.database(ctx, action, point)
		if e != nil {
			return e
		}
		done = true
		return attempt(o.root, "success")
	}
	return o.database(ctx, action, point)
}

func validTarget(db platform.DatabaseConfig, target string) bool {
	return targetName.MatchString(db.Name) && target == net.JoinHostPort(db.Host, strconv.Itoa(int(db.Port)))+"/"+db.Name
}

func (o options) database(ctx context.Context, action string, m manifest) error {
	cfg, e := platform.LoadConfig(o.config)
	if e != nil || cfg.Database == nil {
		return errors.New("invalid explicit recovery configuration")
	}
	db := *cfg.Database
	if !identifier.MatchString(db.Name) || db.User != "gofurry_migrator" || strings.ContainsAny(db.Host, ",/") {
		return errors.New("explicit single-host migrator connection required")
	}
	if action != "backup" && (!validTarget(db, o.target) || m.Database == db.Name) {
		return errTarget
	}
	pc, e := database.PoolConfig(db)
	if e != nil {
		return e
	}
	conn, e := pgx.ConnectConfig(ctx, pc.ConnConfig)
	if e != nil {
		return errors.New("recovery database unavailable")
	}
	defer func() { _ = conn.Close(context.Background()) }()
	var safe bool
	e = conn.QueryRow(ctx, `SELECT current_database()=$1 AND current_user='gofurry_migrator'
 AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolbypassrls
 AND current_setting('server_version_num')::int / 10000=18
 AND pg_try_advisory_lock(478126166852) FROM pg_roles WHERE rolname=current_user`, db.Name).Scan(&safe)
	if e != nil || !safe {
		return errors.New("expected PostgreSQL 18, migration owner and exclusive recovery lock")
	}
	if action == "backup" {
		if targetName.MatchString(db.Name) {
			return errTarget
		}
		return o.backup(ctx, conn, db)
	}
	if e = isolated(ctx, conn, action == "restore"); e != nil {
		return e
	}
	if action == "restore" {
		return o.restore(ctx, conn, db, m)
	}
	return audit(ctx, conn, m)
}
