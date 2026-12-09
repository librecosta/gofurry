package database

import (
	"context"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type visibilityTransaction struct{}

func WithNSFWVisibility(ctx context.Context, tx pgx.Tx) (context.Context, error) {
	if _, err := tx.Exec(ctx, "SET LOCAL gofurry.content_mode = 'NSFW'"); err != nil {
		return ctx, err
	}
	return context.WithValue(ctx, visibilityTransaction{}, tx), nil
}

func PublicMode(ctx context.Context) string {
	if _, ok := ctx.Value(visibilityTransaction{}).(pgx.Tx); ok {
		return "NSFW"
	}
	return "SFW"
}

func PublicCursor(ctx context.Context, cursor string) string {
	if cursor != "" && PublicMode(ctx) == "NSFW" {
		return "NSFW~" + cursor
	}
	return cursor
}

func ParsePublicCursor(ctx context.Context, cursor string) (string, bool) {
	if cursor == "" {
		return "", true
	}
	raw, nsfw := strings.CutPrefix(cursor, "NSFW~")
	return raw, raw != "" && nsfw == (PublicMode(ctx) == "NSFW")
}

func PublicQueries(ctx context.Context, pool *pgxpool.Pool) *dbgen.Queries {
	if tx, ok := ctx.Value(visibilityTransaction{}).(pgx.Tx); ok {
		return dbgen.New(tx)
	}
	return dbgen.New(pool)
}

func BeginPublicRead(ctx context.Context, pool *pgxpool.Pool) (pgx.Tx, error) {
	if tx, ok := ctx.Value(visibilityTransaction{}).(pgx.Tx); ok {
		return tx.Begin(ctx)
	}
	return pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
}

func PublicRead(ctx context.Context, pool *pgxpool.Pool, read func(pgx.Tx) error) error {
	tx, err := BeginPublicRead(ctx, pool)
	if err != nil {
		return err
	}
	defer tx.Rollback(context.Background())
	if err := read(tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
