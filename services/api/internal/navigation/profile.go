package navigation

import (
	"context"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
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
	// The database ID is private to this envelope and never sent to the Web.
	type base struct {
		Profile      SiteProfile
		SiteID       uuid.UUID
		Discoverable bool
	}
	value, err := maincache.Read(ctx, maincache.Policy{Scope: maincache.Sites, Name: "profile", TTL: 2 * time.Hour}, id, func(ctx context.Context) (base, error) {
		profile, err := s.profile(ctx, directory, yearbooks, id)
		return base{profile, profile.ID, profile.Discoverable}, err
	})
	if err != nil {
		return SiteProfile{}, err
	}
	out := value.Profile
	out.ID, out.Discoverable = value.SiteID, value.Discoverable
	if !out.Restricted {
		q := database.PublicQueries(ctx, s.pool)
		now := s.now().UTC()
		heat, err := heatState(ctx, q, now)
		if err != nil {
			return SiteProfile{}, catalog.ErrUnavailable
		}
		stats, err := s.readStats(ctx, q, out.ID, now, out.Discoverable && heat.Status == "ready")
		if err != nil {
			return SiteProfile{}, catalog.ErrUnavailable
		}
		out.Stats = &stats
		if err = out.ReadTechnology(ctx, q); err != nil {
			return SiteProfile{}, catalog.ErrUnavailable
		}
	}
	return out, nil
}

func (s *Service) profile(ctx context.Context, directory *catalog.Service, yearbooks *yearbook.Service, id string) (SiteProfile, error) {
	now := s.now().UTC()
	return read(ctx, s.pool, func(ctx context.Context, q *dbgen.Queries) (SiteProfile, error) {
		detail, err := directory.ReadSiteBase(ctx, q, id)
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
		related, err := s.readRelated(ctx, q, dbgen.NavigationRelatedParams{
			SiteID: detail.ID, PrimaryCategory: detail.PrimaryCategory, SecondaryCategories: detail.SecondaryCategories,
			NavigationTags: detail.NavigationTags, UseHeat: heat.Status == "ready",
		})
		if err != nil {
			return SiteProfile{}, err
		}
		out.Related = related
		return out, nil
	})
}
