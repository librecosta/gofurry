package catalog

import (
	"cmp"
	"context"
	json "encoding/json/v2"
	"net/url"
	"path"
	"slices"
	"strings"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

// Steam delivers artwork and media separately, often in different markets.
// Only untouched drafts follow those arrivals. An operator edit takes ownership
// of the entire locale, including an intentionally emptied gallery.
func seedSteamPresentation(ctx context.Context, q *dbgen.Queries, game dbgen.Game) (bool, error) {
	if game.Status != "draft" {
		return false, nil
	}
	locales, err := q.SteamDraftLocales(ctx, game.ID)
	if err != nil || len(locales) == 0 {
		return false, err
	}
	rows, err := q.SteamDraftAssets(ctx, game.ID)
	if err != nil {
		return false, err
	}
	changed := false
	for _, locale := range locales {
		items, err := steamPlacements(rows, locale)
		if err != nil {
			return false, err
		}
		if len(items) == 0 {
			continue
		}
		data, err := json.Marshal(items)
		if err != nil {
			return false, err
		}
		n, err := q.SeedGamePresentation(ctx, dbgen.SeedGamePresentationParams{
			GameID: game.ID, Locale: locale, Revision: game.Revision + 1, Items: data})
		if err != nil {
			return false, err
		}
		if n == 0 {
			continue
		}
		if err := q.ClearAutomaticItems(ctx, dbgen.ClearAutomaticItemsParams{GameID: game.ID, Locale: locale}); err != nil {
			return false, err
		}
		if err := q.InsertAutomaticItems(ctx, dbgen.InsertAutomaticItemsParams{GameID: game.ID, Locale: locale, Items: data}); err != nil {
			return false, err
		}
		changed = true
	}
	return changed, nil
}

func steamPlacements(rows []dbgen.SteamDraftAssetsRow, locale string) ([]GameAssetPlacement, error) {
	language, market := "en", "us"
	if locale == "zh" {
		language, market = "zh-cn", "cn"
	}
	preference := func(a dbgen.SteamDraftAssetsRow) int {
		switch {
		case a.Locale == language && a.StoreCountry == market:
			return 0
		case a.Locale == language:
			return 1
		case a.StoreCountry == market:
			return 2
		default:
			return 3
		}
	}
	// Keep the source's order within each market. A screenshot number is
	// just an ordinal, so different pictures at the same index must survive.
	ordered := slices.Clone(rows)
	slices.SortStableFunc(ordered, func(a, b dbgen.SteamDraftAssetsRow) int { return cmp.Compare(preference(a), preference(b)) })
	type artwork struct {
		slot  string
		roles []string
	}
	slots := []artwork{
		{"cover", []string{"header", "main_capsule", "capsule_v5", "capsule", "hero_capsule", "small_capsule"}},
		{"portrait", []string{"library_capsule"}},
		{"background", []string{"page_background_raw", "background_raw", "page_background", "background"}},
	}
	best := make(map[string]int)
	fixed := make(map[string]GameAssetPlacement)
	var gallery, screenshots []GameAssetPlacement
	seen := make(map[string]bool)
	for _, a := range ordered {
		var urls map[string]string
		if err := json.Unmarshal(a.Urls, &urls); err != nil {
			return nil, err
		}
		item := GameAssetPlacement{AssetID: a.ID}
		key := ""
		switch a.SourceRole {
		case "screenshot":
			raw := cmp.Or(publicMediaURL(urls["full"], ""), publicMediaURL(urls["thumbnail"], ""))
			if raw == "" {
				continue
			}
			u, _ := url.Parse(raw)
			key = u.Path
			if file := path.Base(key); strings.HasPrefix(file, "ss_") {
				if name, _, ok := strings.Cut(file, "."); ok && len(name) == len("ss_")+40 {
					key = name
				}
			}
		case "movie":
			if publicMediaURL(urls["poster"], "") == "" || !publicMediaID(a.SourceIdentity, false) {
				continue
			}
			sources := steamGallerySources(urls)
			// The Web player can display DASH metadata but cannot play a DASH-only trailer.
			key = cmp.Or(sources.HLSH264, sources.MP4Max, sources.MP4480, sources.WebMMax, sources.WebM480)
			if key == "" || seen["movie:"+a.SourceIdentity] {
				continue
			}
			seen["movie:"+a.SourceIdentity] = true
		default:
			if publicMediaURL(urls["standard"], "") == "" && publicMediaURL(urls["2x"], "") == "" {
				continue
			}
			for _, slot := range slots {
				index := slices.Index(slot.roles, a.SourceRole)
				if index < 0 {
					continue
				}
				score := preference(a)*len(slot.roles) + index
				if prior, exists := best[slot.slot]; exists && prior <= score {
					continue
				}
				item.Slot = slot.slot
				best[slot.slot], fixed[slot.slot] = score, item
			}
			continue
		}
		if seen[key] {
			continue
		}
		seen[key] = true
		item.Slot = "gallery"
		if a.SourceRole == "movie" {
			gallery = append(gallery, item)
		} else {
			screenshots = append(screenshots, item)
		}
	}
	gallery = append(gallery, screenshots...)
	for i := range gallery {
		gallery[i].Position = int64(i+1) * 1000
	}
	for _, slot := range slots {
		if item, ok := fixed[slot.slot]; ok {
			gallery = append(gallery, item)
		}
	}
	return gallery, nil
}
