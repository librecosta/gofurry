package catalog

import (
	"context"
	"slices"
	"strconv"
	"strings"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type RevisionedSite struct {
	PublicID string `json:"public_id"`
	Revision int64  `json:"revision"`
}

type SiteCategories struct {
	Primary       string   `json:"primary"`
	Secondary     []string `json:"secondary,omitzero"`
	KeepSecondary bool     `json:"keep_secondary,omitzero"`
}

type BulkSiteEdit struct {
	Sites      []RevisionedSite `json:"sites"`
	Categories *SiteCategories  `json:"categories,omitzero"`
}

func (s *Service) BulkEditSites(ctx context.Context, in BulkSiteEdit, region, actor string) (ManagementResult, error) {
	if len(in.Sites) == 0 || len(in.Sites) > 30 || in.Categories == nil {
		return ManagementResult{}, ErrInvalid
	}
	c := in.Categories
	// The explicit flag also prevents older Management servers from decoding
	// a primary-only edit as a category replacement.
	keepSecondary := c.Secondary == nil
	secondary, ok := navigationCodes(c.Secondary, 2, NavigationCategory)
	if !ok || c.KeepSecondary && !keepSecondary || c.Primary == "" && len(secondary) > 0 ||
		c.Primary != "" && (!NavigationCategory(c.Primary) || slices.Contains(secondary, c.Primary)) {
		return ManagementResult{}, ErrInvalid
	}
	targets := slices.Clone(in.Sites)
	slices.SortFunc(targets, func(a, b RevisionedSite) int { return strings.Compare(a.PublicID, b.PublicID) })
	for i, target := range targets {
		if !ValidPublicID(target.PublicID) || target.Revision < 1 || i > 0 && targets[i-1].PublicID == target.PublicID {
			return ManagementResult{}, ErrInvalid
		}
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		affected := 0
		for _, target := range targets {
			row, err := q.LockNavigationSite(ctx, target.PublicID)
			if err != nil {
				return ManagementResult{}, err
			}
			if err = editable(target.Revision, row.Revision, row.Status); err != nil {
				return ManagementResult{}, err
			}
			nextSecondary := secondary
			if keepSecondary {
				nextSecondary = row.SecondaryCategories
				if c.Primary == "" && len(nextSecondary) > 0 || slices.Contains(nextSecondary, c.Primary) {
					return ManagementResult{}, ErrSiteSecondaryConflict
				}
			}
			if c.Primary == row.PrimaryCategory.String && slices.Equal(nextSecondary, row.SecondaryCategories) {
				continue
			}
			edit := NavigationEdit{Rating: row.ContentRating, Primary: c.Primary, Secondary: nextSecondary,
				Tags: row.NavigationTags, Actor: actor, Reason: "Admin bulk taxonomy edit"}
			if _, err = s.InTransaction(q).ReviewSiteNavigation(ctx, region, row.PublicID, row.Revision, edit); err != nil {
				return ManagementResult{}, err
			}
			affected++
		}
		return ManagementResult{Target: "sites_" + strconv.Itoa(affected), Affected: &affected}, nil
	})
}
