// Package support delivers operational reminders and collects abandoned attachments.
package support

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"github.com/rs/zerolog"
)

type Service struct {
	q       *dbgen.Queries
	Store   *storage.Store
	Uploads chan struct{}
	Config  platform.FeishuConfig
	wake    chan struct{}
}

func New(pool *pgxpool.Pool, store *storage.Store, cfg platform.FeishuConfig) *Service {
	return &Service{dbgen.New(pool), store, make(chan struct{}, 2), cfg, make(chan struct{}, 1)}
}

func (s *Service) Wake() {
	select {
	case s.wake <- struct{}{}:
	default:
	}
}

func (s *Service) Access(ctx context.Context, q *dbgen.Queries, p dbgen.SupportAccessParams, download bool) (string, error) {
	mime, err := q.SupportAccess(ctx, p)
	if err != nil {
		return "", err
	}
	return s.Store.TicketURL(ctx, p.Asset, mime, download)
}

func (s *Service) Upload(ctx context.Context, id uuid.UUID, mime string, data []byte) bool {
	if s.Store.PutTicket(ctx, id, mime, data) != nil {
		return false
	}
	affected, err := s.q.SupportReady(ctx, id)
	return err == nil && affected == 1
}

func (s *Service) sweep(ctx context.Context) error {
	if err := s.q.SupportSweep(ctx); err != nil || s.Store == nil {
		return err
	}
	if err := s.q.SupportRetireFiles(ctx); err != nil {
		return err
	}
	files, err := s.q.SupportExpired(ctx)
	if err != nil {
		return err
	}
	for _, id := range files {
		if err := s.Store.RemoveTicket(ctx, id); err != nil {
			return err
		}
		if err := s.q.SupportRemoved(ctx, id); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) Run(ctx context.Context, logger zerolog.Logger) {
	tick := time.NewTicker(time.Minute)
	defer tick.Stop()
	retry := time.NewTimer(0)
	defer retry.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			step, cancel := context.WithTimeout(ctx, 20*time.Second)
			if s.sweep(step) != nil {
				logger.Warn().Msg("Ticket maintenance deferred")
			}
			cancel()
		case <-retry.C:
		case <-s.wake:
		}
		if !s.Config.Enabled || !s.Config.Configured() {
			continue
		}
		step, cancel := context.WithTimeout(ctx, 12*time.Second)
		busy, err := s.dispatch(step)
		cancel()
		if err != nil {
			logger.Warn().Msg("Ticket alert deferred")
		}
		if busy {
			retry.Reset(2100 * time.Millisecond)
		}
	}
}
