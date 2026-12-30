package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	json "encoding/json/v2"
	"errors"

	"github.com/jackc/pgx/v5"
)

// These are observations of the restored snapshot, never evidence that an
// external action has not happened since it was taken.
const checks = `
WITH used AS (SELECT user_id,sum(original_bytes) n FROM gallery_images GROUP BY user_id),
 held AS (SELECT user_id,sum(greatest(0,original_bytes-previous_bytes)) n
          FROM gallery_uploads WHERE state='pending' GROUP BY user_id)
SELECT jsonb_build_object(
 'accounts',(SELECT count(*) FROM users),
 'lifecycle_holds',(SELECT count(*) FROM account_lifecycle WHERE state<>'active' OR close_at IS NOT NULL),
 'sessions',(SELECT count(*) FROM user_sessions),
 'images',(SELECT count(*) FROM gallery_images),
 'invalid_uploads',(SELECT count(*) FROM gallery_uploads u LEFT JOIN gallery_images i
  ON (i.id,i.user_id,i.content_id)=(u.image_id,u.user_id,u.content_id)
  WHERE u.state='confirmed' AND (i.id IS NULL OR NOT gallery_proven(u.resources,i.resources))
   OR u.state='pending' AND u.replaces IS NOT NULL AND NOT EXISTS(
     SELECT FROM gallery_images p WHERE p.user_id=u.user_id AND p.id=u.image_id AND p.content_id=u.replaces AND p.original_bytes=u.previous_bytes)),
 'invalid_images',(SELECT count(*) FROM gallery_images i WHERE NOT EXISTS(
  SELECT FROM gallery_uploads u WHERE u.image_id=i.id AND u.user_id=i.user_id AND u.content_id=i.content_id AND u.state='confirmed')
  OR i.folder_id IS NOT NULL AND NOT EXISTS(SELECT FROM gallery_folders f WHERE f.user_id=i.user_id AND f.id=i.folder_id)),
 'invalid_members',(SELECT count(*) FROM album_members m WHERE NOT EXISTS(SELECT FROM gallery_images i WHERE i.id=m.image AND i.user_id=m.owner)
  OR NOT EXISTS(SELECT FROM gallery_albums a WHERE a.id=m.album AND a.owner=m.owner)),
 'capacity_drift',(SELECT count(*) FROM users u LEFT JOIN user_storage s ON s.user_id=u.id
 LEFT JOIN used a ON a.user_id=u.id LEFT JOIN held b ON b.user_id=u.id
 JOIN storage_policy p ON p.tier=u.membership_tier
 WHERE coalesce(a.n,0)<>coalesce(s.used_bytes,0) OR coalesce(b.n,0)<>coalesce(s.reserved_bytes,0)
 OR (coalesce(a.n,0)>p.limit_bytes)<>EXISTS(SELECT FROM storage_overages o WHERE o.user_id=u.id AND o.ended_at IS NULL)),
 'pending_uploads',(SELECT count(*) FROM gallery_uploads WHERE state='pending'),
 'expired_reservations',(SELECT count(*) FROM gallery_uploads WHERE state='pending' AND confirm_before<=now()),
 'cleanup',(SELECT count(*) FROM gallery_cleanup),
 'leased',(SELECT count(*) FROM gallery_cleanup WHERE leased),
 'cleanup_conflicts',(SELECT count(*) FROM gallery_cleanup c WHERE EXISTS(SELECT FROM gallery_images i WHERE i.content_id=c.content_id)
 OR EXISTS(SELECT FROM gallery_uploads u WHERE u.content_id=c.content_id AND u.state IN ('pending','confirmed'))),
 'retirements_with_media',(SELECT count(*) FROM account_lifecycle a WHERE retired_at IS NOT NULL AND
 (EXISTS(SELECT FROM users u WHERE u.id=a.id) OR EXISTS(SELECT FROM gallery_cleanup c WHERE c.user_id=a.id)
 OR EXISTS(SELECT FROM avatar_uploads v WHERE v.user_id=a.id))),
 'shares',(SELECT count(*) FROM gallery_shares),
 'unresolved_source',(SELECT count(*) FROM gallery_shares s WHERE s.sync AND share_source_revision(s) IS NULL),
 'stale_members',(SELECT count(*) FROM share_items m LEFT JOIN gallery_images i ON i.id=m.image AND i.user_id=m.owner
 WHERE NOT m.present OR m.blocked OR i.content_id IS DISTINCT FROM m.pinned OR i.trash_id IS NOT NULL OR i.pending_since IS NOT NULL),
 'decisions',(SELECT count(*) FROM share_decisions WHERE ended_at IS NULL),
 'notice_review',(SELECT count(*) FROM share_decisions WHERE notified_at IS NULL),
 'alert_review',(SELECT count(*) FROM support_alerts WHERE completed_at IS NULL),
 'mail_review',(SELECT count(*) FROM storage_reminders WHERE mail_state IN ('pending','retry','submitting','reconciling')),
 'attachment_work',(SELECT count(*) FROM support_files WHERE NOT removed AND (removing OR message IS NULL)),
 'stats_receipts',(SELECT count(*) FROM share_stat_batches),
 'checkpoints',(SELECT count(*) FROM share_sync_state),
 'invalid_constraints',(SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype='f' AND NOT convalidated)
)`

func audit(ctx context.Context, conn *pgx.Conn, m manifest) error {
	tx, e := conn.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if e != nil {
		return errReview
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	var ok bool
	if e = tx.QueryRow(ctx, `SELECT sealed AND id=$1 AND (SELECT max(version_id) FROM public.goose_db_version WHERE is_applied)=$2 FROM gofurry_recovery.hold`, m.ID, m.Migration).Scan(&ok); e != nil || !ok {
		return errInvalid
	}
	var b []byte
	var counts map[string]int64
	if tx.QueryRow(ctx, checks).Scan(&b) != nil || json.Unmarshal(b, &counts) != nil {
		return errors.New("database review failed; keep isolated")
	}
	h := sha256.New()
	if e = enumerate(ctx, tx, &m, h); e != nil {
		return e
	}
	match := hex.EncodeToString(h.Sum(nil)) == m.Inventory.SHA
	if e = output(map[string]any{"id": m.ID, "quarantined": true, "expected_manifest_matches": match, "counts": counts,
		"requires_external_review": []string{"identity_and_membership", "deletion_and_retirement", "sharing_and_governance", "objects", "outbox_and_leases", "valkey_namespace"}}); e != nil {
		return e
	}
	for _, k := range []string{"invalid_uploads", "invalid_images", "invalid_members", "capacity_drift", "cleanup_conflicts", "sessions", "checkpoints"} {
		if counts[k] != 0 {
			return errReview
		}
	}
	if !match {
		return errReview
	}
	return nil
}
