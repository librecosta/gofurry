package catalog

import (
	"context"
	json "encoding/json/v2"
	"slices"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type HomepageEditorialEdit struct {
	Revision      int64    `json:"revision"`
	FeaturedSites []string `json:"featured_sites"`
	FeaturedGames []string `json:"featured_games"`
	SiteInterests []string `json:"site_interests"`
	GameInterests []string `json:"game_interests"`
}

type ManagedEditorialEntity struct {
	Summary
	Status          string `json:"status"`
	ContentRating   string `json:"content_rating"`
	OperatingStatus string `json:"operating_status,omitempty"`
}

type HomepageEditorialInterest struct {
	Code          string         `json:"code"`
	Category      string         `json:"category"`
	Localizations []Localization `json:"localizations"`
}

type ManagedHomepageEditorial struct {
	Revision      int64                       `json:"revision"`
	FeaturedSites []ManagedEditorialEntity    `json:"featured_sites"`
	FeaturedGames []ManagedEditorialEntity    `json:"featured_games"`
	SiteInterests []NavigationTerm            `json:"site_interests"`
	GameInterests []HomepageEditorialInterest `json:"game_interests"`
}

func (s *Service) ManagementHomepageEditorial(ctx context.Context) (ManagedHomepageEditorial, error) {
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagedHomepageEditorial, error) {
		row, err := q.ReadHomepageEditorial(ctx)
		if err != nil {
			return ManagedHomepageEditorial{}, err
		}
		out := ManagedHomepageEditorial{
			Revision: row.Revision, FeaturedSites: []ManagedEditorialEntity{}, FeaturedGames: []ManagedEditorialEntity{},
			SiteInterests: HomepageSiteInterests(row.SiteInterests), GameInterests: []HomepageEditorialInterest{},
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
		tags, err := q.ManagedHomepageGameInterests(ctx, row.GameInterests)
		if err != nil {
			return out, err
		}
		for _, tag := range tags {
			item := HomepageEditorialInterest{Code: tag.Code, Category: tag.Category}
			if err := json.Unmarshal(tag.Localizations, &item.Localizations); err != nil {
				return out, err
			}
			out.GameInterests = append(out.GameInterests, item)
		}
		return out, nil
	})
}

func (s *Service) SaveHomepageEditorial(ctx context.Context, in HomepageEditorialEdit) (ManagementResult, error) {
	_, sitesOK := navigationCodes(in.FeaturedSites, 12, ValidPublicID)
	_, gamesOK := navigationCodes(in.FeaturedGames, 12, ValidPublicID)
	_, categoriesOK := navigationCodes(in.SiteInterests, len(categories), NavigationCategory)
	_, tagsOK := navigationCodes(in.GameInterests, len(in.GameInterests), ValidEditorialCode)
	if !sitesOK || !gamesOK || !categoriesOK || !tagsOK || in.Revision < 1 ||
		in.FeaturedSites == nil || in.FeaturedGames == nil || in.SiteInterests == nil || in.GameInterests == nil {
		return ManagementResult{}, ErrInvalid
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		current, err := q.LockHomepageEditorial(ctx)
		if err != nil {
			return ManagementResult{}, err
		}
		if in.Revision != current {
			return ManagementResult{}, ErrConflict
		}
		entities, err := q.ManagedHomepageEntities(ctx, dbgen.ManagedHomepageEntitiesParams{SiteIds: in.FeaturedSites, GameIds: in.FeaturedGames})
		if err != nil {
			return ManagementResult{}, err
		}
		if len(entities) != len(in.FeaturedSites)+len(in.FeaturedGames) {
			return ManagementResult{}, ErrInvalid
		}
		tags, err := q.ManagedHomepageGameInterests(ctx, in.GameInterests)
		if err != nil {
			return ManagementResult{}, err
		}
		if len(tags) != len(in.GameInterests) {
			return ManagementResult{}, ErrInvalid
		}
		revision, err := q.SaveHomepageEditorial(ctx, dbgen.SaveHomepageEditorialParams{
			FeaturedSites: in.FeaturedSites, FeaturedGames: in.FeaturedGames, SiteInterests: in.SiteInterests, GameInterests: in.GameInterests,
		})
		return ManagementResult{Target: "homepage", Revision: revision}, err
	})
}

func HomepageSiteInterests(codes []string) []NavigationTerm {
	out := make([]NavigationTerm, 0, len(codes))
	for _, code := range codes {
		if i := slices.IndexFunc(categories[:], func(term NavigationTerm) bool { return term.Code == code }); i >= 0 {
			out = append(out, categories[i])
		}
	}
	return out
}

// ReadHomepageGames uses the caller's snapshot so all four homepage lists share a revision.
func (s *Service) ReadHomepageGames(ctx context.Context, q *dbgen.Queries, ids []string, locale string, market ChannelMarket) ([]GameCard, error) {
	rows, err := q.PublicHomepageGames(ctx, dbgen.PublicHomepageGamesParams{PublicIds: ids, Locale: locale})
	if err != nil {
		return nil, err
	}
	out := make([]GameCard, 0, len(rows))
	for _, row := range rows {
		card, err := s.decodeGameCard(row)
		if err != nil {
			return nil, err
		}
		out = append(out, card)
	}
	cards := make([]*GameCard, len(out))
	for i := range out {
		cards[i] = &out[i]
	}
	if err := market.referencePrices(ctx, q, locale, time.Now(), cards); err != nil {
		return nil, err
	}
	return out, nil
}

type EditorialPreview struct {
	SFW  []string `json:"sfw"`
	NSFW []string `json:"nsfw"`
}

// PreviewEditorial resolves an unsaved candidate order against one snapshot.
// Only the management listener exposes both modes, and only as Public IDs.
func (s *Service) PreviewEditorial(ctx context.Context, kind string, ids []string) (EditorialPreview, error) {
	limit := 6
	switch kind {
	case "channel-sites":
		limit = 4
	case "sites", "games":
	default:
		return EditorialPreview{}, ErrInvalid
	}
	if _, valid := navigationCodes(ids, 2*limit, ValidPublicID); !valid {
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
		var rows [][]byte
		var err error
		if kind == "games" {
			rows, err = q.PublicHomepageGames(ctx, dbgen.PublicHomepageGamesParams{PublicIds: ids, Locale: "en"})
		} else {
			rows, err = q.PublicHomepageSites(ctx, ids)
		}
		if err != nil {
			return nil, classify(err)
		}
		selected := make([]string, 0, limit)
		for _, row := range rows[:min(limit, len(rows))] {
			var item struct {
				PublicID string `json:"public_id"`
			}
			if json.Unmarshal(row, &item) != nil || !ValidPublicID(item.PublicID) {
				return nil, ErrUnavailable
			}
			selected = append(selected, item.PublicID)
		}
		return selected, nil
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
