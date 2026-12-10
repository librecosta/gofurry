package catalog

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

type siteYearbookEntry struct {
	PublicID  string    `json:"public_id"`
	Slug      string    `json:"slug"`
	Name      string    `json:"name"`
	Locale    string    `json:"locale"`
	LogoURL   string    `json:"logo_url,omitempty"`
	Category  string    `json:"category,omitempty"`
	Operating string    `json:"operating"`
	At        time.Time `json:"at"`
	Edition   string    `json:"edition,omitempty"`
	Year      int32     `json:"year"`
}

func (s *Service) SitesYearbookSection(ctx context.Context, market ChannelMarket, p ChannelYearbookQuery) (any, error) {
	directory := p.Section == "discoveries" || p.Section == "archives"
	paged := directory || p.Section == "changes"
	if (p.After != "" && !paged) || (p.Category != "" && (p.Section != "changes" ||
		p.Category != "operating" && p.Category != "address" && p.Category != "technical")) {
		return nil, ErrInvalid
	}
	if s.pool == nil {
		return nil, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	q := database.PublicQueries(ctx, s.pool)
	scope := yearbookScope("sites", market, p)
	after, key, err := decodeYearbookPosition(ctx, scope, p.After)
	if err != nil {
		return nil, err
	}
	var data []byte
	switch p.Section {
	case "discoveries", "archives":
		data, err = q.SitesYearbookDirectory(ctx, dbgen.SitesYearbookDirectoryParams{ReportYear: p.Year, Locale: p.Locale,
			Archives: p.Section == "archives", LastYear: SiteYearbookEligibleThrough(time.Now()), AfterTime: after, AfterID: key})
	case "landscape":
		data, err = q.SitesYearbookLandscape(ctx, p.Year)
	case "observation":
		data, err = q.SitesYearbookObservation(ctx, p.Year)
	case "infrastructure":
		return sitesYearbookInfrastructure(ctx, q, p.Year)
	case "changes":
		data, err = q.SitesYearbookChanges(ctx, dbgen.SitesYearbookChangesParams{ReportYear: p.Year, Locale: p.Locale,
			Category: p.Category, AfterTime: after, AfterID: key})
	case "attention":
		data, err = q.SitesYearbookAttention(ctx, dbgen.SitesYearbookAttentionParams{ReportYear: p.Year, Locale: p.Locale})
	default:
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if !paged {
		return jsontext.Value(data), nil
	}
	page, err := decodeYearbookPage(ctx, scope, data)
	if err != nil || !directory {
		return page, err
	}
	var rows []struct {
		siteYearbookEntry
		LogoKey string `json:"logo_asset_key"`
	}
	if err := json.Unmarshal(page.Items, &rows); err != nil {
		return nil, err
	}
	items := make([]siteYearbookEntry, 0, len(rows))
	for _, row := range rows {
		row.LogoURL = s.assets.SiteAssetURL(storage.SiteLogo, row.LogoKey)
		items = append(items, row.siteYearbookEntry)
	}
	page.Items, err = json.Marshal(items)
	return page, err
}
