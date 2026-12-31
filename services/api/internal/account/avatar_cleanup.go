package account

import (
	"context"
	"strings"
	"sync"
	"sync/atomic"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/rs/zerolog"
)

// Claiming permanently removes confirmation eligibility. A lease is only for
// distributing work. A late deleter can never affect a new immutable version.
func (s *Service) cleanAvatars(ctx context.Context, log zerolog.Logger) error {
	q := dbgen.New(s.pool)
	rows, err := q.ClaimAvatars(ctx)
	if err != nil {
		return err
	}
	var wg sync.WaitGroup
	var failures atomic.Int32
	var cursor atomic.Int32
	for range min(4, len(rows)) {
		wg.Go(func() {
			for ctx.Err() == nil {
				i := int(cursor.Add(1)) - 1
				if i >= len(rows) {
					return
				}
				row := rows[i]
				var deletion error
				if strings.Contains(row.ObjectPrefix, "/cover/") {
					_, deletion = s.avatars.mediaObject(ctx, row.ObjectPrefix, "delete")
				} else {
					deletion = s.avatars.store.DeleteAvatar(ctx, row.ObjectPrefix)
					if deletion == nil {
						_, deletion = s.avatars.mediaObject(ctx, row.ObjectPrefix, "discard")
					}
				}
				if deletion != nil ||
					q.FinishAvatar(ctx, dbgen.FinishAvatarParams{ID: row.ID, NextAttempt: row.NextAttempt}) != nil {
					failures.Add(1)
				}
			}
		})
	}
	wg.Wait()
	if failures.Load() != 0 || len(rows) == 50 {
		log.Warn().Int("claimed", len(rows)).Int32("failed", failures.Load()).Msg("avatar cleanup batch")
	}
	return ctx.Err()
}
