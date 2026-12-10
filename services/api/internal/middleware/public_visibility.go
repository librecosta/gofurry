package middleware

import (
	"context"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database"
)

func PublicVisibility(region, previewToken string, pool *pgxpool.Pool) fiber.Handler {
	bearer := webReadBearer(previewToken)
	return func(c fiber.Ctx) error {
		if region != "INTL" {
			return c.Next()
		}
		c.Vary("X-GoFurry-Content-Mode")
		if bearer != "" {
			c.Vary(fiber.HeaderAuthorization)
		}
		if c.Get("X-GoFurry-Content-Mode") != "NSFW" || !hasWebReadAuthorization(c, bearer) {
			return c.Next()
		}
		c.Set("X-GoFurry-Content-Mode", "NSFW")
		c.Set("Cache-Control", "private, no-store")
		c.Set("X-Robots-Tag", "noindex, follow")
		if pool == nil {
			return fiber.ErrServiceUnavailable
		}
		ctx, cancel := context.WithTimeout(c.Context(), 4*time.Second)
		defer cancel()
		options := pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
		if c.Method() == fiber.MethodPost {
			options = pgx.TxOptions{}
		}
		tx, err := pool.BeginTx(ctx, options)
		if err != nil {
			return fiber.ErrServiceUnavailable
		}
		defer tx.Rollback(context.Background())
		ctx, err = database.WithNSFWVisibility(ctx, tx)
		if err != nil {
			return fiber.ErrServiceUnavailable
		}
		c.SetContext(ctx)
		err = c.Next()
		c.Set("Cache-Control", "private, no-store")
		if err == nil && c.Response().StatusCode() < 400 && tx.Commit(ctx) != nil {
			return fiber.ErrServiceUnavailable
		}
		return err
	}
}
