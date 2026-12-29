package main

import (
	"context"
	"encoding/base64"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallerycheck"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"github.com/spf13/cobra"
)

type checkOptions struct {
	account, image, content, after, expect string
	limit, rate                            int
	apply, reverse, machine                bool
}

func galleryCommand(cfg *platform.Config) *cobra.Command {
	group := &cobra.Command{Use: "gallery", Short: "Bounded private gallery maintenance"}
	for _, objects := range []bool{false, true} {
		var opt checkOptions
		cmd := &cobra.Command{Use: "storage-check", Short: "Check original and reserved bytes (read-only by default)", Args: cobra.NoArgs,
			RunE: func(cmd *cobra.Command, _ []string) error {
				return opt.run(cmd.Context(), cfg, objects, cmd.OutOrStdout())
			}}
		f := cmd.Flags()
		f.StringVar(&opt.account, "account", "", "product account UUID (required for object checks and repair)")
		f.StringVar(&opt.after, "after", "", "resume the same scope after this cursor")
		f.IntVar(&opt.limit, "limit", 20, "accounts, images or LIST keys (1-500)")
		f.IntVar(&opt.rate, "rate", 10, "maximum accounts or storage requests per second (1-50)")
		f.BoolVar(&opt.machine, "json", false, "emit one JSON result including counts and continuation")
		if objects {
			cmd.Use = "object-check"
			cmd.Short = "Compare confirmed gallery manifests with the configured private bucket"
			f.StringVar(&opt.image, "image", "", "logical image UUID")
			f.StringVar(&opt.content, "content", "", "immutable content UUID")
			f.BoolVar(&opt.reverse, "reverse", false, "LIST only this account prefix and report possible unreferenced objects")
		} else {
			f.BoolVar(&opt.apply, "apply", false, "repair only this account with a matching preview")
			f.StringVar(&opt.expect, "expect", "", "preview fingerprint required with --apply")
		}
		group.AddCommand(cmd)
	}
	group.AddCommand(maintenanceCommand(cfg, true), maintenanceCommand(cfg, false))
	return group
}

type checkReport struct {
	Balances   []gallerycheck.Balance `json:"balances,omitempty"`
	Objects    []gallerycheck.Finding `json:"objects,omitempty"`
	Checked    int                    `json:"checked"`
	Exceptions int                    `json:"exceptions"`
	Skipped    int                    `json:"skipped"`
	Failed     int                    `json:"failed"`
	Heads      int                    `json:"head"`
	Lists      int                    `json:"list"`
	Next       string                 `json:"next,omitempty"`
}

func (r *checkReport) output(w io.Writer, machine bool) error {
	for _, f := range r.Objects {
		switch f.Status {
		case "present", "confirmed", "reserved", "cleanup":
		case "foreign", "changed", "no_match":
			r.Skipped++
		case "missing", "possible_missing", "metadata_mismatch", "invalid_manifest", "unreferenced", "unrecognized", "unexpected_variant", "review":
			r.Exceptions++
		default:
			r.Failed++
		}
	}
	for _, b := range r.Balances {
		switch b.Status {
		case "failed":
			r.Failed++
		case "changed", "unknown":
			r.Skipped++
		case "drift":
			r.Exceptions++
		}
	}
	r.Checked = len(r.Objects) + len(r.Balances)
	if machine {
		if err := json.MarshalWrite(w, r); err != nil {
			return err
		}
		fmt.Fprintln(w)
	} else {
		for _, b := range r.Balances {
			fmt.Fprintf(w, "%s %s used=%d→%d reserved=%d→%d weekly=%s preview=%s\n", b.Owner, b.Status, b.Used, b.Expected, b.Reserved, b.ExpectedReserved, b.WeekHistory, b.Preview)
		}
		for _, o := range r.Objects {
			fmt.Fprintf(w, "%v %s %s %s checksum=%t\n", o.Content, o.Variant, o.Status, o.Reference, o.Checksum)
		}
		fmt.Fprintf(w, "checked=%d exceptions=%d skipped=%d failed=%d HEAD=%d LIST=%d next=%s\n", r.Checked, r.Exceptions, r.Skipped, r.Failed, r.Heads, r.Lists, r.Next)
	}
	if r.Exceptions+r.Skipped+r.Failed > 0 {
		return errors.New("gallery check requires review")
	}
	return nil
}
func (opt checkOptions) run(ctx context.Context, cfg *platform.Config, objects bool, w io.Writer) error {
	invalid := errors.New("invalid gallery scope, limit, rate or repair confirmation")
	if opt.limit < 1 || opt.limit > 500 || opt.rate < 1 || opt.rate > 50 || opt.apply != (opt.expect != "") || opt.apply && len(opt.expect) != 64 ||
		(objects || opt.apply) && opt.account == "" || !objects && opt.account != "" && opt.after != "" || opt.reverse && (opt.content != "" || opt.image != "") {
		return invalid
	}
	var owner, marker uuid.UUID
	var err error
	if opt.account != "" {
		owner, err = uuid.Parse(opt.account)
		if err != nil || owner == (uuid.UUID{}) {
			return invalid
		}
	}
	if opt.after != "" && !opt.reverse {
		marker, err = uuid.Parse(opt.after)
		if err != nil {
			return invalid
		}
	}
	if cfg.Database == nil {
		return errors.New("gallery check requires database configuration")
	}
	ctx, cancel := context.WithTimeout(ctx, 15*time.Minute)
	defer cancel()
	pool, err := database.Open(ctx, *cfg.Database)
	if err != nil {
		return errors.New("gallery database unavailable")
	}
	defer pool.Close()
	q := dbgen.New(pool)
	var report checkReport
	if !objects {
		ids := []uuid.UUID{owner}
		if opt.account == "" {
			ids, err = q.AuditOwners(ctx, dbgen.AuditOwnersParams{Marker: marker, Amount: int32(opt.limit)})
			if err != nil {
				return errors.New("gallery owner scan failed")
			}
		}
		var expect *string
		if opt.apply {
			expect = &opt.expect
		}
		for i, id := range ids {
			if i > 0 {
				select {
				case <-ctx.Done():
					report.Failed++
					return report.output(w, opt.machine)
				case <-time.After(time.Second / time.Duration(opt.rate)):
				}
			}
			step, stop := context.WithTimeout(ctx, 30*time.Second)
			b := gallerycheck.CheckBalance(step, pool, id, expect)
			stop()
			report.Balances = append(report.Balances, b)
			if opt.account == "" {
				report.Next = id.String()
			}
		}
		if len(ids) < opt.limit {
			report.Next = ""
		}
	} else {
		if cfg.Gallery == nil || cfg.Gallery.Storage == nil {
			return errors.New("private gallery storage is not configured")
		}
		store := storage.New(*cfg.Gallery.Storage)
		defer store.Close()
		scanner := gallerycheck.Objects{Queries: q, Store: store, Env: cfg.Gallery.Environment, Rate: opt.rate}
		if opt.reverse {
			cursor, err := base64.RawURLEncoding.DecodeString(opt.after)
			if err != nil || len(cursor) > 4096 {
				return invalid
			}
			rows, next := scanner.Reverse(ctx, owner, string(cursor), int32(opt.limit))
			report.Objects, report.Next = rows, base64.RawURLEncoding.EncodeToString([]byte(next))
		} else {
			p := dbgen.AuditObjectsParams{Owner: owner, Marker: marker, Amount: int32(opt.limit)}
			if opt.image != "" {
				id, e := uuid.Parse(opt.image)
				if e != nil {
					return invalid
				}
				p.Image = &id
			}
			if opt.content != "" {
				id, e := uuid.Parse(opt.content)
				if e != nil {
					return invalid
				}
				p.Content = &id
			}
			report.Objects, report.Next = scanner.Forward(ctx, p)
		}
		report.Heads, report.Lists = scanner.Heads, scanner.Lists
	}
	return report.output(w, opt.machine)
}
