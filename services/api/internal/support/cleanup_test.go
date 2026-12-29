package support

import (
	"context"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type fileSettlement struct {
	dbgen.DBTX
	settled map[uuid.UUID]pgtype.Timestamptz
}

func (f fileSettlement) Exec(_ context.Context, _ string, args ...any) (pgconn.CommandTag, error) {
	f.settled[args[0].(uuid.UUID)] = args[1].(pgtype.Timestamptz)
	return pgconn.NewCommandTag("UPDATE 1"), nil
}

func TestFileRemovalIsIndependent(t *testing.T) {
	files := make([]dbgen.SupportExpiredRow, 16)
	for i := range files {
		files[i] = dbgen.SupportExpiredRow{ID: uuid.NewV7(), RetryAt: pgtype.Timestamptz{Time: time.Now().Add(time.Duration(i) * time.Minute), Valid: true}}
	}
	for _, mask := range []int{0, 1, 1 << 7, 1 << 15, 0xaaaa, 0xffff} {
		db := fileSettlement{settled: make(map[uuid.UUID]pgtype.Timestamptz)}
		s := Service{q: dbgen.New(db)}
		calls := 0
		err := s.removeFiles(t.Context(), files, func(ctx context.Context, id uuid.UUID) error {
			if _, ok := ctx.Deadline(); !ok || id != files[calls].ID {
				t.Fatal("unbounded or duplicate request")
			}
			calls++
			if mask&(1<<(calls-1)) != 0 {
				return errors.New("unavailable")
			}
			return nil
		})
		if calls != 16 || (err == nil) != (mask == 0) {
			t.Fatal(mask, calls, err)
		}
		for i, file := range files {
			lease, ok := db.settled[file.ID]
			if ok != (mask&(1<<i) == 0) || ok && lease != file.RetryAt {
				t.Fatal("wrong settlement", mask, i)
			}
		}
	}
}
