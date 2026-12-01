//go:build integration

package collection

import (
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func count(t *testing.T, pool *pgxpool.Pool, want int64, sql string, args ...any) {
	t.Helper()
	if got := scalar[int64](t, pool, sql, args...); got != want {
		t.Fatalf("count %d, want %d: %s", got, want, sql)
	}
}

func scalar[T any](t *testing.T, pool *pgxpool.Pool, sql string, args ...any) T {
	t.Helper()
	var v T
	must(t, pool.QueryRow(t.Context(), sql, args...).Scan(&v))
	return v
}

func execSQL(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	_, err := pool.Exec(t.Context(), sql, args...)
	must(t, err)
}
