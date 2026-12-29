package catalog

import (
	"context"
	"encoding/json/jsontext"
	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/editorial"
)

func (s *Service) PublicationID() string { return s.publicID() }
func (s *Service) Announcements(ctx context.Context, slug string, page int) (jsontext.Value, error) {
	if s.pool == nil {
		return nil, ErrUnavailable
	}
	if page < 1 || page > 100000 || slug != "" && (!editorial.Slug.MatchString(slug) || len(slug) > 80) {
		return nil, ErrInvalid
	}
	var data []byte
	err := database.PublicRead(ctx, s.pool, func(tx pgx.Tx) error {
		var err error
		data, err = dbgen.New(tx).PublicContent(ctx, dbgen.PublicContentParams{Slug: slug, SkipRows: int32(page-1) * 20})
		return err
	})
	return data, err
}
