package main

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/spf13/cobra"
)

func maintenanceCommand(cfg *platform.Config, cleanup bool) *cobra.Command {
	var machine bool
	cmd := &cobra.Command{Use: "maintenance-status", Short: "Inspect due maintenance (501 means at least 501)", Args: cobra.NoArgs}
	if cleanup {
		cmd.Use = "cleanup-status"
		cmd.Short = "Inspect object cleanup and the latest sweep (oldest 100001 groups per environment)"
	}
	cmd.Flags().BoolVar(&machine, "json", false, "emit one JSON result")
	cmd.RunE = func(cmd *cobra.Command, _ []string) error {
		if cfg.Database == nil {
			return errors.New("status requires database configuration")
		}
		ctx, cancel := context.WithTimeout(cmd.Context(), 5*time.Second)
		defer cancel()
		unavailable := errors.New("maintenance status unavailable")
		pool, err := database.Open(ctx, *cfg.Database)
		if err != nil {
			return unavailable
		}
		defer pool.Close()
		q := dbgen.New(pool)
		out := cmd.OutOrStdout()
		if !cleanup {
			s, err := q.MaintenanceStatus(ctx)
			if err != nil {
				return unavailable
			}
			if machine {
				return json.MarshalWrite(out, s)
			}
			_, err = fmt.Fprintf(out, "Due (501+ capped) uploads=%d overdue_1h=%d trash=%d closures=%d retiring=%d abandoned=%d terminal_files=%d file_retry=%d files_waiting=%d restrictions=%d history=%d departures=%d alerts=%d mail=%d\nProofs converted=%d anomalies=%d finished=%t\n",
				s.ExpiredUploads, s.OverdueReservations, s.TrashDue, s.ClosuresDue, s.RetiringProfiles, s.AbandonedFiles, s.TerminalFilesDue, s.FileRetriesDue, s.FilesLeasedOrWaiting, s.RestrictionNoticesDue, s.HistoryDue, s.DeparturesDue, s.AlertsDue, s.MailDue, s.Converted, s.Anomalies, s.Finished)
			return err
		}
		env := ""
		if cfg.Gallery != nil {
			env = cfg.Gallery.Environment
		}
		rows, err := q.GalleryStatus(ctx, env)
		if err != nil || len(rows) == 0 {
			return unavailable
		}
		workers, batches := cfg.Gallery.CleanupLimits()
		if machine {
			return json.MarshalWrite(out, map[string]any{"queues": rows, "sample_limit": 100001, "workers": workers, "batches": batches, "batch_size": 50, "interval_seconds": 60, "normal_seconds": 15, "catch_up_seconds": 40})
		}
		fmt.Fprintf(out, "Every 60s, normal 50/15s, catch-up %d x 50/40s, up to %d workers. Oldest 100001 per queue.\n", batches, workers)
		for _, s := range rows {
			stamp := "unknown"
			if s.FinishedAt.Valid {
				stamp = s.FinishedAt.Time.UTC().Format(time.RFC3339)
			}
			fmt.Fprintf(out, "%s total=%d due=%d first=%d second=%d scheduled=%d backoff=%d leased=%d expired=%d protected=%d oldest=%ds repeated=%d max_attempts=%d\nLast %s catch_up=%t claimed=%d first_ok=%d completed=%d failed=%d duration=%dms\n",
				s.Environment, s.Total, s.Executable, s.FirstPending, s.SecondPending, s.Scheduled, s.Backoff, s.InFlight, s.ExpiredLeases, s.Protected, s.OldestSeconds, s.Repeated, s.MaxAttempts, stamp, s.CatchingUp, s.Claimed, s.FirstPass, s.Completed, s.Failures, s.DurationMs)
		}
		return nil
	}
	return cmd
}
