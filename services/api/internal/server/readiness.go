package server

import (
	"context"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// The runtime role cannot read the migration ledger. Probe the contracts
// actually needed by this binary, without reading any user rows.
const readySQL = `
SELECT to_regnamespace('gofurry_recovery') IS NULL AND has_table_privilege('sites','SELECT') AND has_table_privilege('games','SELECT')
 AND CASE WHEN $1::boolean THEN
   has_table_privilege('users','SELECT') AND has_table_privilege('account_lifecycle','UPDATE')
   AND has_table_privilege('gallery_sweeps','SELECT') AND has_table_privilege('gallery_sweeps','UPDATE')
   AND has_table_privilege('support_files','UPDATE')
   AND has_table_privilege('gallery_cleanup','INSERT') AND has_table_privilege('gallery_cleanup','SELECT')
   AND has_table_privilege('gallery_uploads','SELECT') AND has_table_privilege('gallery_uploads','INSERT')
   AND has_function_privilege('gallery_proven(jsonb,jsonb)','EXECUTE')
   AND has_table_privilege('gallery_proof_progress','UPDATE')
   AND has_function_privilege('maintain_share_history()','EXECUTE')
   AND has_function_privilege('compact_gallery_proofs()','EXECUTE')
   AND has_function_privilege('retire_gallery_batch(uuid)','EXECUTE')
   AND has_function_privilege('share_command(uuid,jsonb)','EXECUTE')
   AND has_table_privilege('share_sync_state','UPDATE')
   AND has_table_privilege('share_stat_batches','INSERT')
   AND has_function_privilege('share_synced(gallery_shares)','EXECUTE')
   AND to_regclass('gallery_pending_owner') IS NOT NULL AND to_regclass('gallery_pending_expiry') IS NOT NULL
   AND has_table_privilege('gallery_images','SELECT')
   AND has_table_privilege('gallery_images','INSERT')
   AND has_table_privilege('gallery_uploads','UPDATE')
   AND has_table_privilege('gallery_cleanup','DELETE')
   AND has_column_privilege('gallery_cleanup','leased','UPDATE')
   AND has_column_privilege('gallery_shares','history_due','UPDATE')
 ELSE true END`

func readiness(listening func() bool, pool *pgxpool.Pool, accounts bool) func() bool {
	if pool == nil {
		return listening
	}
	return cachedReadiness(listening, func(ctx context.Context) bool {
		var ok bool
		return pool.QueryRow(ctx, readySQL, accounts).Scan(&ok) == nil && ok
	})
}

func cachedReadiness(listening func() bool, probe func(context.Context) bool) func() bool {
	var mu sync.Mutex
	var validUntil time.Time
	var result, busy bool
	return func() bool {
		if !listening() {
			return false
		}
		mu.Lock()
		if busy || time.Now().Before(validUntil) {
			// Concurrent requests never queue behind the pool. Allow the last
			// positive result only during the bounded refresh.
			ok := result && time.Now().Before(validUntil.Add(400*time.Millisecond))
			mu.Unlock()
			return ok && listening()
		}
		busy = true
		mu.Unlock()
		ctx, cancel := context.WithTimeout(context.Background(), 400*time.Millisecond)
		ok := probe(ctx) && ctx.Err() == nil
		cancel()
		mu.Lock()
		result, busy = ok, false
		validUntil = time.Now().Add(time.Second)
		mu.Unlock()
		return ok && listening()
	}
}
