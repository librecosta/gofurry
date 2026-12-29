package catalog

import (
	"context"
	"encoding/json/jsontext"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type SitemapEntry struct {
	Kind       string     `json:"kind"`
	PublicID   string     `json:"public_id"`
	Slug       string     `json:"slug"`
	Locale     string     `json:"locale"`
	Year       int32      `json:"year,omitempty"`
	ModifiedAt *time.Time `json:"modified_at,omitempty"`
}

type SitemapCatalog struct {
	Publications jsontext.Value `json:"publications"`
	Entries      []SitemapEntry `json:"entries"`
	SitesYears   []int32        `json:"sites_years"`
	GamesYears   []int32        `json:"games_years"`
}

// Sitemap lists reviewed, published details. Yearbooks retain their anonymous discovery scope.
func (s *Service) Sitemap(ctx context.Context, market ChannelMarket) (SitemapCatalog, error) {
	if s.pool == nil || database.PublicMode(ctx) != "SFW" {
		return SitemapCatalog{}, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	now := time.Now().UTC()
	year := int32(now.Year())
	lastYear := SiteYearbookEligibleThrough(now)
	_, _, egress := market.scope()
	var result SitemapCatalog
	err := database.PublicRead(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		rows, err := q.SitemapCatalogEntries(ctx, dbgen.SitemapCatalogEntriesParams{CurrentYear: year, LastYear: lastYear})
		if err != nil {
			return err
		}
		if len(rows) > 50000 {
			return ErrUnavailable
		}
		result.Entries = make([]SitemapEntry, 0, len(rows))
		for _, row := range rows {
			entry := SitemapEntry{Kind: row.Kind, PublicID: row.PublicID, Slug: row.Slug, Locale: row.Locale, Year: row.Year}
			if row.ModifiedAt.Valid {
				updated := row.ModifiedAt.Time.UTC()
				entry.ModifiedAt = &updated
			}
			result.Entries = append(result.Entries, entry)
		}
		result.Publications, err = q.PublicContent(ctx, dbgen.PublicContentParams{IndexOnly: true})
		if err != nil {
			return err
		}
		var sites, games ChannelYearbook
		raw, err := q.SitesChannelYearbook(ctx, dbgen.SitesChannelYearbookParams{ReportYear: year, LastYear: lastYear})
		if err := decodeChannelYearbook(raw, err, year, &sites, &sites); err != nil {
			return err
		}
		raw, err = q.GamesChannelYearbook(ctx, dbgen.GamesChannelYearbookParams{ReportYear: year, Egress: egress})
		if err := decodeChannelYearbook(raw, err, year, &games, &games); err != nil {
			return err
		}
		result.SitesYears, result.GamesYears = sites.Years, games.Years
		return nil
	})
	return result, err
}
