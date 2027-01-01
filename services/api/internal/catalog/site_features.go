package catalog

import (
	"context"
	"slices"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const siteFeatureLimit = 6

type SiteFeaturesEdit struct {
	Revision      int64    `json:"revision"`
	FeaturedSites []string `json:"featured_sites"`
}

type ManagedSiteFeatures struct {
	Revision      int64                    `json:"revision"`
	FeaturedSites []ManagedEditorialEntity `json:"featured_sites"`
}

func (s *Service) ManagementSiteFeatures(ctx context.Context) (ManagedSiteFeatures, error) {
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagedSiteFeatures, error) {
		row, err := q.ReadSiteNavigationEditorial(ctx)
		if err != nil {
			return ManagedSiteFeatures{}, err
		}
		sites, err := q.ManagedEditorialSites(ctx, row.FeaturedSites)
		if err != nil {
			return ManagedSiteFeatures{}, err
		}
		out := ManagedSiteFeatures{Revision: row.Revision, FeaturedSites: make([]ManagedEditorialEntity, 0, len(sites))}
		for _, site := range sites {
			copy, err := summary(site.PublicID, site.Slug, site.Localizations)
			if err != nil {
				return ManagedSiteFeatures{}, err
			}
			out.FeaturedSites = append(out.FeaturedSites, ManagedEditorialEntity{Summary: copy, Status: site.Status, ContentRating: site.ContentRating, OperatingStatus: site.OperatingStatus})
		}
		return out, nil
	})
}

func (s *Service) SaveSiteFeatures(ctx context.Context, in SiteFeaturesEdit) (ManagementResult, error) {
	_, valid := navigationCodes(in.FeaturedSites, 2*siteFeatureLimit, ValidPublicID)
	if !valid || in.FeaturedSites == nil || in.Revision < 1 {
		return ManagementResult{}, ErrInvalid
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		row, err := q.LockSiteNavigationEditorial(ctx)
		if err != nil {
			return ManagementResult{}, err
		}
		if row.Revision != in.Revision {
			return ManagementResult{}, ErrConflict
		}
		sites, err := q.ManagedEditorialSites(ctx, in.FeaturedSites)
		if err != nil {
			return ManagementResult{}, err
		}
		if len(sites) != len(in.FeaturedSites) || slices.ContainsFunc(sites, func(site dbgen.ManagedEditorialSitesRow) bool {
			return site.Status != Published && !slices.Contains(row.FeaturedSites, site.PublicID)
		}) {
			return ManagementResult{}, ErrInvalid
		}
		revision, err := q.SaveSiteNavigationEditorial(ctx, in.FeaturedSites)
		return ManagementResult{Target: "sites", Revision: revision}, err
	})
}
