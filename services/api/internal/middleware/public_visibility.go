package middleware

import (
	"context"
	"strings"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

func PublicVisibility(webReadToken string, pool *pgxpool.Pool) fiber.Handler {
	return PublicContent(webReadToken, pool, nil)
}

func PublicContent(webReadToken string, pool *pgxpool.Pool, store *maincache.Store) fiber.Handler {
	bearer := webReadBearer(webReadToken)
	serve := func(c fiber.Ctx) error {
		c.Vary("X-GoFurry-Content-Mode")
		if bearer != "" {
			c.Vary(fiber.HeaderAuthorization)
		}
		if c.Get("X-GoFurry-Content-Mode") != "NSFW" || !hasWebReadAuthorization(c, bearer) {
			return c.Next()
		}
		c.Set("X-GoFurry-Content-Mode", "NSFW")
		c.Set("Cache-Control", "private, no-store")
		if pool == nil {
			return fiber.ErrServiceUnavailable
		}
		ctx := c.Context()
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
	return func(c fiber.Ctx) error {
		budget := 4 * time.Second
		ctx := c.Context()
		if c.Method() == fiber.MethodGet || c.Method() == fiber.MethodHead {
			budget = maincache.Regular
			if strings.Contains(strings.ToLower(c.Path()), "/yearbook") {
				budget = maincache.Annual
			}
			ctx = maincache.WithStore(ctx, store)
		}
		ctx, cancel := context.WithTimeout(ctx, budget)
		defer cancel()
		c.SetContext(ctx)
		err := serve(c)
		if err == nil && c.Response().StatusCode() < 400 && !maincache.Current(ctx) {
			c.Response().ResetBody()
			c.Set("Cache-Control", "no-store")
			return fiber.ErrServiceUnavailable
		}
		return err
	}
}
