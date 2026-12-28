package account

import (
	"context"
	"sync"
	"sync/atomic"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/rs/zerolog"
)

type galleryStore interface {
	DeleteGallery(context.Context, uuid.UUID, uuid.UUID, string) error
}

func (s *Service) ConfigureGallery(environment string, store galleryStore) {
	s.galleryEnvironment, s.galleryStore = environment, store
}

func (s *Service) cleanGallery(ctx context.Context, log zerolog.Logger) error {
	q := dbgen.New(s.pool)
	rows, err := q.ClaimGallery(ctx, s.galleryEnvironment)
	if err != nil {
		return err
	}
	var wg sync.WaitGroup
	var failures atomic.Int32
	// Unfinished leases become eligible automatically, even after a restart.
	for i := range min(4, len(rows)) {
		wg.Go(func() {
			for j := i; j < len(rows) && ctx.Err() == nil; j += 4 {
				r := rows[j]
				e := s.galleryStore.DeleteGallery(ctx, r.UserID, r.ContentID, r.OriginalMime)
				if e == nil {
					if r.Swept {
						e = q.FinishGallery(ctx, dbgen.FinishGalleryParams{ContentID: r.ContentID, NextAttempt: r.NextAttempt})
					} else {
						e = q.RecheckGallery(ctx, dbgen.RecheckGalleryParams{ContentID: r.ContentID, NextAttempt: r.NextAttempt})
					}
				}
				if e != nil {
					failures.Add(1)
				}
			}
		})
	}
	wg.Wait()
	if failures.Load() > 0 || len(rows) == 50 {
		log.Warn().Int("claimed", len(rows)).Int32("failed", failures.Load()).Msg("gallery cleanup batch")
	}
	return q.PruneGallery(ctx)
}
