package navigation

import (
	"context"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
)

type SiteProfile struct {
	catalog.SiteDetail
	Related   []Card             `json:"related,omitempty"`
	Stats     *Stats             `json:"stats,omitempty"`
	Yearbooks []yearbook.Edition `json:"yearbooks,omitempty"`
}

func (s *Service) Profile(ctx context.Context, directory *catalog.Service, yearbooks *yearbook.Service, id string) (SiteProfile, error) {
	if !catalog.ValidPublicID(id) {
		return SiteProfile{}, catalog.ErrNotFound
	}
	now := s.now().UTC()
	return read(ctx, s.pool, func(ctx context.Context, q *dbgen.Queries) (SiteProfile, error) {
		detail, err := directory.ReadPublishedSite(ctx, q, id)
		if err != nil {
			return SiteProfile{}, err
		}
		out := SiteProfile{SiteDetail: detail}
		if detail.Restricted {
			return out, nil
		}
		out.Yearbooks, err = yearbooks.YearsForSite(ctx, q, detail.ID, detail.PublicID)
		if err != nil {
			return out, err
		}
		heat, err := heatState(ctx, q, now)
		if err != nil {
			return SiteProfile{}, err
		}
		stats, err := s.readStats(ctx, q, detail.ID, now, detail.Discoverable && heat.Status == "ready")
		if err != nil {
			return SiteProfile{}, err
		}
		related, err := s.readRelated(ctx, q, dbgen.NavigationRelatedParams{
			SiteID: detail.ID, PrimaryCategory: detail.PrimaryCategory, SecondaryCategories: detail.SecondaryCategories,
			NavigationTags: detail.NavigationTags, UseHeat: heat.Status == "ready",
		})
		if err != nil {
			return SiteProfile{}, err
		}
		out.Stats, out.Related = &stats, related
		return out, nil
	})
}
