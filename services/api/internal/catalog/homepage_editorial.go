package catalog

import (
	"context"
	"slices"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type HomepageEditorialEdit struct {
	Revision      int64    `json:"revision"`
	FeaturedSites []string `json:"featured_sites"`
	FeaturedGames []string `json:"featured_games"`
}

type ManagedEditorialEntity struct {
	Summary
	Status          string `json:"status"`
	ContentRating   string `json:"content_rating"`
	OperatingStatus string `json:"operating_status,omitempty"`
}

type ManagedHomepageEditorial struct {
	Revision      int64                    `json:"revision"`
	FeaturedSites []ManagedEditorialEntity `json:"featured_sites"`
	FeaturedGames []ManagedEditorialEntity `json:"featured_games"`
}

func (s *Service) ManagementHomepageEditorial(ctx context.Context) (ManagedHomepageEditorial, error) {
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagedHomepageEditorial, error) {
		row, err := q.ReadHomepageEditorial(ctx)
		if err != nil {
			return ManagedHomepageEditorial{}, err
		}
		out := ManagedHomepageEditorial{
			Revision: row.Revision, FeaturedSites: []ManagedEditorialEntity{}, FeaturedGames: []ManagedEditorialEntity{},
		}
		entities, err := q.ManagedHomepageEntities(ctx, dbgen.ManagedHomepageEntitiesParams{SiteIds: row.FeaturedSites, GameIds: row.FeaturedGames})
		if err != nil {
			return out, err
		}
		for _, entity := range entities {
			copy, err := summary(entity.PublicID, entity.Slug, entity.Localizations)
			if err != nil {
				return out, err
			}
			item := ManagedEditorialEntity{Summary: copy, Status: entity.Status, ContentRating: entity.ContentRating, OperatingStatus: entity.OperatingStatus}
			if entity.Kind == "site" {
				out.FeaturedSites = append(out.FeaturedSites, item)
			} else {
				out.FeaturedGames = append(out.FeaturedGames, item)
			}
		}
		return out, nil
	})
}

// Existing oversized lists can shrink or be reordered without losing picks.
// navigationCodes has already rejected duplicate IDs.
func withinHomepageLimit(next, current []string, limit int) bool {
	if len(next) <= limit {
		return true
	}
	if len(next) > len(current) {
		return false
	}
	for _, id := range next {
		if !slices.Contains(current, id) {
			return false
		}
	}
	return true
}

func (s *Service) SaveHomepageEditorial(ctx context.Context, in HomepageEditorialEdit) (ManagementResult, error) {
	_, sitesOK := navigationCodes(in.FeaturedSites, len(in.FeaturedSites), ValidPublicID)
	_, gamesOK := navigationCodes(in.FeaturedGames, len(in.FeaturedGames), ValidPublicID)
	if !sitesOK || !gamesOK || in.Revision < 1 || in.FeaturedSites == nil || in.FeaturedGames == nil {
		return ManagementResult{}, ErrInvalid
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		current, err := q.LockHomepageEditorial(ctx)
		if err != nil {
			return ManagementResult{}, err
		}
		if in.Revision != current.Revision {
			return ManagementResult{}, ErrConflict
		}
		if !withinHomepageLimit(in.FeaturedSites, current.FeaturedSites, 48) ||
			!withinHomepageLimit(in.FeaturedGames, current.FeaturedGames, 32) {
			return ManagementResult{}, ErrInvalid
		}
		entities, err := q.ManagedHomepageEntities(ctx, dbgen.ManagedHomepageEntitiesParams{SiteIds: in.FeaturedSites, GameIds: in.FeaturedGames})
		if err != nil {
			return ManagementResult{}, err
		}
		if len(entities) != len(in.FeaturedSites)+len(in.FeaturedGames) {
			return ManagementResult{}, ErrInvalid
		}
		revision, err := q.SaveHomepageEditorial(ctx, dbgen.SaveHomepageEditorialParams{
			FeaturedSites: in.FeaturedSites, FeaturedGames: in.FeaturedGames,
		})
		return ManagementResult{Target: "homepage", Revision: revision}, err
	})
}

type EditorialPreview struct {
	SFW  []string `json:"sfw"`
	NSFW []string `json:"nsfw"`
}

// PreviewEditorial resolves an unsaved candidate order against one snapshot.
// Only the management listener exposes both modes, and only as Public IDs.
func (s *Service) PreviewEditorial(ctx context.Context, kind string, ids []string) (EditorialPreview, error) {
	limit, maxIDs := len(ids), len(ids)
	switch kind {
	case "channel-sites":
		limit, maxIDs = siteFeatureLimit, 2*siteFeatureLimit
	case "sites", "games":
	default:
		return EditorialPreview{}, ErrInvalid
	}
	if _, valid := navigationCodes(ids, maxIDs, ValidPublicID); !valid {
		return EditorialPreview{}, ErrInvalid
	}
	if s.pool == nil {
		return EditorialPreview{}, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return EditorialPreview{}, err
	}
	defer tx.Rollback(context.Background())
	read := func() ([]string, error) {
		var rows []string
		var err error
		if kind == "games" {
			rows, err = q.PreviewHomepageGames(ctx, ids)
		} else {
			rows, err = q.PreviewHomepageSites(ctx, ids)
		}
		return rows[:min(limit, len(rows))], classify(err)
	}
	var out EditorialPreview
	if out.SFW, err = read(); err != nil {
		return EditorialPreview{}, err
	}
	if ctx, err = database.WithNSFWVisibility(ctx, tx); err != nil {
		return EditorialPreview{}, classify(err)
	}
	if out.NSFW, err = read(); err != nil {
		return EditorialPreview{}, err
	}
	return out, classify(tx.Commit(ctx))
}
