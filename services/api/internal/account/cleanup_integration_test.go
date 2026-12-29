//go:build integration

package account

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/rs/zerolog"
)

type deletionCounter struct {
	owner uuid.UUID
	calls atomic.Int32
}

func (d *deletionCounter) DeleteGallery(_ context.Context, owner, _ uuid.UUID, _ string) error {
	if owner == d.owner {
		d.calls.Add(1)
	}
	return nil
}

func TestGalleryCleanupSlotAndLeaseRecovery(t *testing.T) {
	a := newStorageTest(t)
	ctx := t.Context()
	q := dbgen.New(a.pool)
	other := fixture(t)
	store := &deletionCounter{owner: a.id}
	a.ConfigureGallery("development", store)
	other.ConfigureGallery("development", store)
	a.execStorage(t, `INSERT INTO gallery_cleanup(content_id,user_id,environment,original_mime,next_attempt)
 SELECT uuidv7(),$1,'development','image/png',now()-interval '10 years' FROM generate_series(1,100)`)
	a.advanceSweep(t)
	// Simulate a crash between claim and object deletion.
	if _, err := q.BeginGallerySweep(ctx, "development"); err != nil {
		t.Fatal(err)
	}
	rows, err := q.ClaimGallery(ctx, dbgen.ClaimGalleryParams{Environment: "development", BatchSize: 1})
	if err != nil || len(rows) != 1 || rows[0].UserID != a.id {
		t.Fatal("lease", err)
	}
	sweep := func(s *Service) {
		if e := s.cleanGallery(ctx, zerolog.Nop()); e != nil {
			t.Error(e)
		}
	}
	sweep(other)
	if store.calls.Load() != 0 {
		t.Fatal("overlapping maintenance")
	}
	a.advanceSweep(t)
	a.execStorage(t, `UPDATE gallery_cleanup SET next_attempt=now()-interval '10 years' WHERE user_id=$1 AND leased`)
	var wg sync.WaitGroup
	for _, instance := range []*Service{a.Service, other} {
		wg.Go(func() { sweep(instance) })
	}
	wg.Wait()
	if store.calls.Load() != 100 {
		t.Fatal("missed or duplicated first sweep", store.calls.Load())
	}
	if n, e := q.RecheckGallery(ctx, dbgen.RecheckGalleryParams{ContentID: rows[0].ContentID, NextAttempt: rows[0].NextAttempt}); e != nil || n != 0 {
		t.Fatal("stale claim", e)
	}
	var waiting int
	if e := a.pool.QueryRow(ctx, `SELECT count(*) FROM gallery_cleanup WHERE user_id=$1 AND swept AND NOT leased AND next_attempt>now()+interval '4 minutes'`, a.id).Scan(&waiting); e != nil || waiting != 100 {
		t.Fatal(waiting, e)
	}
	a.advanceSweep(t)
	sweep(a.Service)
	if store.calls.Load() != 100 {
		t.Fatal("future work executed")
	}
	a.execStorage(t, `UPDATE gallery_cleanup SET next_attempt=now()-interval '10 years' WHERE user_id=$1`)
	sweep(other)
	if store.calls.Load() != 100 {
		t.Fatal("second instance spent same slot")
	}
	a.advanceSweep(t)
	sweep(other)
	if store.calls.Load() != 200 {
		t.Fatal("incomplete second pass")
	}
	if e := a.pool.QueryRow(ctx, "SELECT count(*) FROM gallery_cleanup WHERE user_id=$1", a.id).Scan(&waiting); e != nil || waiting != 0 {
		t.Fatal(waiting, e)
	}
}
