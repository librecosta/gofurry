package account

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type publicationKey struct{}

// Persist the intent alongside the reference. Never publish from an uncommitted transaction.
func requestPublication(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID, avatar bool) error {
	prefix, err := q.RequestPublication(ctx, dbgen.RequestPublicationParams{Person: id, Avatar: avatar})
	// Opening a profile without a cover requires no publication.
	if errors.Is(err, pgx.ErrNoRows) && !avatar {
		return nil
	}
	if err == nil {
		c.Locals(publicationKey{}, prefix)
	}
	return err
}

func (s *Service) publishMedia(ctx context.Context, prefix string) error {
	q := dbgen.New(s.pool)
	job, err := q.ClaimPublication(ctx, prefix)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if job.Publish {
		action := "publish"
		if job.Revision > 0 {
			action = fmt.Sprintf("publish-%d-%dx%d-%s", job.Revision, job.Width, job.Height, base64.RawURLEncoding.EncodeToString(job.Framing))
		}
		if _, err = s.avatars.mediaObject(ctx, prefix, action); err != nil {
			return err
		}
	}
	return q.FinishPublication(ctx, dbgen.FinishPublicationParams{Prefix: prefix, PublishAfter: job.PublishAfter})
}

func (s *Service) retryPublications(ctx context.Context) error {
	prefixes, err := dbgen.New(s.pool).DuePublication(ctx)
	for _, prefix := range prefixes {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		err = errors.Join(err, s.publishMedia(ctx, prefix))
	}
	return err
}
