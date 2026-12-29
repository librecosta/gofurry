// Package gallerycheck implements bounded, operator-initiated gallery checks.
package gallerycheck

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	json "encoding/json/v2"
	"errors"
	"math"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type Balance struct {
	Owner            uuid.UUID `json:"owner"`
	Status           string    `json:"status"`
	Preview          string    `json:"preview,omitempty"`
	Used             int64     `json:"used"`
	Expected         int64     `json:"expected"`
	Reserved         int64     `json:"reserved"`
	ExpectedReserved int64     `json:"expected_reserved"`
	Images           int64     `json:"images"`
	Active           int64     `json:"active"`
	Protected        int64     `json:"protected_bytes"`
	Trash            int64     `json:"trash_bytes"`
	Recovering       int64     `json:"recovering_bytes"`
	Overdue          int64     `json:"overdue_pending"`
	WeekUsed         int64     `json:"week_used"`
	WeekFiles        int64     `json:"week_files"`
	WeekHistory      string    `json:"week_history"`
	WeekPending      int64     `json:"week_pending"`
	WeekPendingFiles int64     `json:"week_pending_files"`
	Episode          bool      `json:"episode"`
	ExpectedEpisode  bool      `json:"expected_episode"`
}

// A nil expectation means read-only. A repair takes the same lifecycle lock
// as uploads and starts the comparison again, never accepting caller totals.
func CheckBalance(ctx context.Context, pool *pgxpool.Pool, owner uuid.UUID, expect *string) Balance {
	b := Balance{Owner: owner, Status: "unknown", WeekHistory: "not_reconstructable"}
	options := pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
	if expect != nil {
		options = pgx.TxOptions{}
	}
	var base dbgen.AuditBalanceRow
	err := pgx.BeginTxFunc(ctx, pool, options, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if expect != nil {
			if _, err := q.LockLifecycle(ctx, owner); err != nil {
				return err
			}
		}
		var err error
		base, err = q.AuditBalance(ctx, owner)
		if err != nil {
			return err
		}
		if base.State != "active" || base.Closing {
			b.Status = "changed"
			return nil
		}
		b.Used, b.Reserved, b.WeekUsed, b.WeekFiles, b.Episode = base.Used, base.Reserved, base.Uploaded, base.Files, base.Episode
		if err = b.compare(ctx, q, base); err != nil {
			return err
		}
		if expect == nil || b.Status != "drift" {
			return nil
		}
		if *expect != b.Preview {
			b.Status = "changed"
			b.Preview = ""
			return nil
		}
		if err = q.FixBalance(ctx, dbgen.FixBalanceParams{Owner: owner, PreviousUsed: b.Used, PreviousReserved: b.Reserved, ActualUsed: b.Expected, ActualReserved: b.ExpectedReserved}); err != nil {
			return err
		}
		// The normal used_bytes trigger reconciles the existing episode in place.
		if b.Used != b.Expected && (b.Episode || b.ExpectedEpisode) {
			err = q.GalleryChanged(ctx, owner)
		} else {
			err = q.ReviewRetention(ctx, dbgen.ReviewRetentionParams{Owner: owner, ForceReview: true})
		}
		if err != nil {
			return err
		}
		now, err := q.AuditBalance(ctx, owner)
		if err != nil {
			return err
		}
		if now.Used != b.Expected || now.Reserved != b.ExpectedReserved || now.Episode != b.ExpectedEpisode || now.Uploaded != base.Uploaded || now.Files != base.Files {
			return errors.New("settlement mismatch")
		}
		b.Status = "repaired"
		b.Preview = ""
		return nil
	})
	if err == nil && expect == nil && b.Status != "changed" {
		var after dbgen.AuditBalanceRow
		after, err = dbgen.New(pool).AuditBalance(ctx, owner)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && after != base) {
			b.Status = "changed"
			b.Preview = ""
			err = nil
		}
	}
	if err != nil {
		b.Status = "failed"
		b.Preview = ""
	}
	return b
}

func (b *Balance) compare(ctx context.Context, q *dbgen.Queries, base dbgen.AuditBalanceRow) error {
	digest := sha256.New()
	if err := json.MarshalWrite(digest, base); err != nil {
		return err
	}
	images := dbgen.AuditImagesParams{Owner: b.Owner}
	for {
		rows, err := q.AuditImages(ctx, images)
		if err != nil {
			return err
		}
		if err = json.MarshalWrite(digest, rows); err != nil {
			return err
		}
		for _, i := range rows {
			if !i.Proven || i.OriginalBytes > math.MaxInt64-b.Expected {
				return nil
			}
			images.Marker = i.ID
			b.Images++
			b.Expected += i.OriginalBytes
			if i.Protected {
				b.Protected += i.OriginalBytes
			}
			switch {
			case i.Trash:
				b.Trash += i.OriginalBytes
			case i.Recovering:
				b.Recovering += i.OriginalBytes
			default:
				b.Active++
			}
		}
		if len(rows) < 500 {
			break
		}
	}
	uploads := dbgen.AuditUploadsParams{Owner: b.Owner}
	var confirmed int64
	for {
		rows, err := q.AuditUploads(ctx, uploads)
		if err != nil {
			return err
		}
		if err = json.MarshalWrite(digest, rows); err != nil {
			return err
		}
		for _, u := range rows {
			uploads.Image, uploads.Content = u.ImageID, u.ContentID
			if !u.Proven {
				return nil
			}
			if u.State == "confirmed" {
				confirmed++
				continue
			}
			// Until expiry actually transitions the intent, even an overdue upload
			// reserves space. Replacements reserve growth but charge full weekly bytes.
			growth := max(int64(0), u.OriginalBytes-u.PreviousBytes)
			if growth > math.MaxInt64-b.ExpectedReserved || u.OriginalBytes > math.MaxInt64-b.WeekPending {
				return nil
			}
			b.ExpectedReserved += growth
			if u.Overdue {
				b.Overdue++
			}
			if u.ReservedWeek.Time.Equal(base.WeekStart.Time) {
				b.WeekPending += u.OriginalBytes
				b.WeekPendingFiles++
			}
		}
		if len(rows) < 500 {
			break
		}
	}
	// A missing ledger for existing assets also lost historical weekly
	// usage. Do not synthesize a fresh weekly allowance in that case.
	if base.Stamp == "" && (b.Images != 0 || b.ExpectedReserved != 0 || b.Episode) {
		return nil
	}
	if confirmed != b.Images || b.Expected > math.MaxInt64-b.ExpectedReserved {
		return nil
	}
	b.ExpectedEpisode = b.Expected > base.LimitBytes
	b.Status = "ok"
	if b.Used != b.Expected || b.Reserved != b.ExpectedReserved || b.Episode != b.ExpectedEpisode {
		b.Status = "drift"
		b.Preview = hex.EncodeToString(digest.Sum(nil))
	}
	return nil
}
