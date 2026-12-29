package account

import (
	"context"
	"errors"
	"sync"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/rs/zerolog"
)

type galleryStore interface {
	DeleteGallery(context.Context, uuid.UUID, uuid.UUID, string) error
}

func (s *Service) ConfigureGallery(environment string, store galleryStore) {
	s.galleryEnvironment, s.galleryStore = environment, store
	s.cleanupWorkers, s.cleanupBatches = (&platform.GalleryConfig{}).CleanupLimits()
}

func (s *Service) SetCleanupLimits(cfg *platform.GalleryConfig) {
	s.cleanupWorkers, s.cleanupBatches = cfg.CleanupLimits()
}

// Pressure is sampled only from eligible jobs, never from future second passes.
// A growing queue can enter early; a low watermark avoids mode oscillations.
func catchUp(last dbgen.GallerySweep, pressure dbgen.GalleryPressureRow) bool {
	return pressure.Due > 50 || pressure.Age >= 120 ||
		(last.CatchingUp && pressure.Due >= 25) ||
		(pressure.Due >= 40 && last.DueSample >= 25 && pressure.Due > last.DueSample && last.Completed < 25)
}

func (s *Service) cleanGallery(ctx context.Context, log zerolog.Logger) error {
	q := dbgen.New(s.pool)
	start := time.Now()
	last, err := q.BeginGallerySweep(ctx, s.galleryEnvironment)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	pressure, err := q.GalleryPressure(ctx, s.galleryEnvironment)
	if err != nil {
		return err
	}
	r := dbgen.EndGallerySweepParams{Environment: s.galleryEnvironment, RunningUntil: last.RunningUntil,
		DueSample: pressure.Due, CatchingUp: catchUp(last, pressure)}
	workers, batches, budget := min(4, s.cleanupWorkers), 1, 15*time.Second
	degraded := last.Failures > 0 && last.Failures*5 >= last.Claimed
	if degraded {
		workers = min(workers, 2)
	} else if r.CatchingUp {
		workers, batches, budget = s.cleanupWorkers, s.cleanupBatches, 40*time.Second
	}
	work, cancel := context.WithDeadline(ctx, start.Add(budget))
	defer cancel()
	var wave time.Duration
	for i := 0; i < batches && r.Claimed < pressure.Due; i++ {
		// Do not lease a whole additional batch near shutdown.
		if work.Err() != nil || time.Until(start.Add(budget)) < 4*time.Second {
			break
		}
		size := min(50, int(pressure.Due-r.Claimed))
		if wave > 0 {
			// Leave a settlement margin and claim only whole waves that fit.
			waves := int((time.Until(start.Add(budget)) - time.Second) / wave)
			if waves <= 0 {
				break
			}
			size = min(size, waves*workers)
		}
		if degraded {
			size = min(size, 10)
		}
		rows, e := q.ClaimGallery(work, dbgen.ClaimGalleryParams{Environment: s.galleryEnvironment, BatchSize: int32(size)})
		if e != nil {
			err = e
			break
		}
		if len(rows) == 0 {
			break
		}
		before := time.Now()
		failed := r.Failures
		s.removeGallery(work, q, rows, workers, &r)
		wave = time.Since(before) / time.Duration((len(rows)+workers-1)/workers)
		if len(rows) < size || (r.Failures-failed)*5 >= int32(len(rows)) ||
			wave > 2*time.Second {
			break
		}
	}
	r.DurationMs = int32(time.Since(start).Milliseconds())
	if r.Claimed > 0 {
		log.Info().Bool("catch_up", r.CatchingUp).Int32("claimed", r.Claimed).Int32("first", r.FirstPass).
			Int32("completed", r.Completed).Int32("failed", r.Failures).Int64("oldest_seconds", pressure.Age).
			Int32("duration_ms", r.DurationMs).Msg("gallery cleanup")
	}
	_, endErr := q.EndGallerySweep(ctx, r)
	return errors.Join(err, endErr, q.PruneGallery(ctx))
}

func (s *Service) removeGallery(ctx context.Context, q *dbgen.Queries, rows []dbgen.GalleryCleanup, workers int, r *dbgen.EndGallerySweepParams) {
	// No connection is held during storage calls. Settle in one goroutine
	// to bound pool pressure even when the storage provider is very fast.
	jobs := make(chan dbgen.GalleryCleanup, len(rows))
	for _, row := range rows {
		jobs <- row
	}
	close(jobs)
	type result struct {
		row dbgen.GalleryCleanup
		err error
	}
	done := make(chan result, workers)
	var wg sync.WaitGroup
	for range min(workers, len(rows)) {
		wg.Go(func() {
			for row := range jobs {
				if ctx.Err() != nil {
					return
				}
				call, cancel := context.WithTimeout(ctx, 4*time.Second)
				err := s.galleryStore.DeleteGallery(call, row.UserID, row.ContentID, row.OriginalMime)
				cancel()
				done <- result{row, err}
			}
		})
	}
	go func() { wg.Wait(); close(done) }()
	r.Claimed += int32(len(rows))
	for out := range done {
		row := out.row
		if out.err != nil {
			// If settlement fails, the original claim remains a retryable lease.
			_ = q.FailGallery(ctx, dbgen.FailGalleryParams{ContentID: row.ContentID, NextAttempt: row.NextAttempt})
			r.Failures++
			continue
		}
		if row.Swept {
			if n, e := q.FinishGallery(ctx, dbgen.FinishGalleryParams{ContentID: row.ContentID, NextAttempt: row.NextAttempt}); e == nil && n == 1 {
				r.Completed++
				continue
			}
		} else {
			if n, e := q.RecheckGallery(ctx, dbgen.RecheckGalleryParams{ContentID: row.ContentID, NextAttempt: row.NextAttempt}); e == nil && n == 1 {
				r.FirstPass++
				continue
			}
		}
		r.Failures++
	}
}

// Run independently of Identity scans and delivery deadlines.
func (s *Service) runGallery(ctx context.Context, log zerolog.Logger) {
	tick := time.NewTicker(time.Minute)
	defer tick.Stop()
	q := dbgen.New(s.pool)
	for ctx.Err() == nil {
		for _, job := range []func(context.Context) error{q.CompactGalleryProofs, q.MaintainShareHistory} {
			work, cancel := context.WithTimeout(ctx, 2*time.Second)
			if job(work) != nil && ctx.Err() == nil {
				log.Warn().Msg("gallery history maintenance deferred")
			}
			cancel()
		}
		if s.galleryStore != nil {
			work, cancel := context.WithTimeout(ctx, 45*time.Second)
			if s.cleanGallery(work, log) != nil && ctx.Err() == nil {
				log.Warn().Msg("gallery cleanup deferred")
			}
			cancel()
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}
