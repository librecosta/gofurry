package catalog

import (
	"context"
	json "encoding/json/v2"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type Summary struct {
	PublicID      string         `json:"public_id"`
	Slug          string         `json:"slug"`
	Localizations []Localization `json:"localizations"`
}

type GameDetail struct {
	Summary
	GameInformation
	Sources []Source `json:"sources"`
}

type Page struct {
	Items []Summary `json:"items"`
	After string    `json:"after,omitempty"`
}

func summary(id, slug string, localizations []byte) (Summary, error) {
	out := Summary{PublicID: id, Slug: slug}
	if err := json.Unmarshal(localizations, &out.Localizations); err != nil {
		return Summary{}, ErrUnavailable
	}
	return out, nil
}

func (s *Service) PublishedGame(ctx context.Context, publicID string) (GameDetail, error) {
	if !ValidPublicID(publicID) {
		return GameDetail{}, ErrNotFound
	}
	if s.pool == nil {
		return GameDetail{}, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	row, err := database.PublicQueries(ctx, s.pool).PublishedGame(ctx, publicID)
	if err != nil {
		return GameDetail{}, classify(err)
	}
	base, err := summary(row.PublicID, row.Slug, row.Localizations)
	out := GameDetail{Summary: base}
	if err != nil || json.Unmarshal(row.Information, &out.GameInformation) != nil || json.Unmarshal(row.Sources, &out.Sources) != nil {
		return GameDetail{}, ErrUnavailable
	}
	for i := range out.Sources {
		out.Sources[i].SourceURL = officialGameURL(out.Sources[i])
	}
	return out, nil
}

type projection struct {
	id, slug      string
	localizations []byte
}

func (s *Service) SitePage(ctx context.Context, after string, limit int32) (Page, error) {
	after, valid := database.ParsePublicCursor(ctx, after)
	if !valid {
		return Page{}, ErrInvalid
	}
	return readPage(ctx, s, after, limit, database.PublicQueries(ctx, s.pool).PublishedSitePage, func(r dbgen.PublishedSitePageRow) projection {
		return projection{r.PublicID, r.Slug, r.Localizations}
	}, dbgen.PublishedSitePageParams{AfterPublicID: after, PageSize: limit + 1})
}

func (s *Service) GamePage(ctx context.Context, after string, limit int32) (Page, error) {
	after, valid := database.ParsePublicCursor(ctx, after)
	if !valid {
		return Page{}, ErrInvalid
	}
	return readPage(ctx, s, after, limit, database.PublicQueries(ctx, s.pool).PublishedGamePage, func(r dbgen.PublishedGamePageRow) projection {
		return projection{r.PublicID, r.Slug, r.Localizations}
	}, dbgen.PublishedGamePageParams{AfterPublicID: after, PageSize: limit + 1})
}

func readPage[T, P any](ctx context.Context, s *Service, after string, limit int32, query func(context.Context, P) ([]T, error), fields func(T) projection, params P) (Page, error) {
	if (after != "" && !ValidPublicID(after)) || limit < 1 || limit > 50 {
		return Page{}, ErrInvalid
	}
	if s.pool == nil {
		return Page{}, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	rows, err := query(ctx, params)
	if err != nil {
		return Page{}, classify(err)
	}
	out := Page{Items: make([]Summary, 0, min(len(rows), int(limit)))}
	for _, row := range rows[:min(len(rows), int(limit))] {
		value := fields(row)
		item, err := summary(value.id, value.slug, value.localizations)
		if err != nil {
			return Page{}, err
		}
		out.Items = append(out.Items, item)
	}
	if len(rows) > int(limit) {
		out.After = database.PublicCursor(ctx, out.Items[len(out.Items)-1].PublicID)
	}
	return out, nil
}
