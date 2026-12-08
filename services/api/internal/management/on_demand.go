package management

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/collection"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type collectSelection struct {
	Kinds   []string `json:"kinds,omitempty"`
	Refresh bool     `json:"refresh,omitempty"`
}

type prefillInput struct {
	Provider string   `json:"provider"`
	Sources  []string `json:"source_keys"`
	Refresh  bool     `json:"refresh,omitempty"`
}

type refreshInput struct {
	IDs []string `json:"ids"`
	collectSelection
}

type prefillText struct {
	Locale            string `json:"locale,omitempty"`
	RequestedLanguage string `json:"requested_language,omitempty"`
	ActualLanguage    string `json:"actual_language,omitempty"`
	State             string `json:"state"`
	Name              string `json:"name,omitempty"`
	Summary           string `json:"summary,omitempty"`
}

type editorialPrefill struct {
	SuggestedInformation *catalog.GameInformation `json:"suggested_information,omitempty"`
	SourceKey            string                   `json:"source_key"`
	GameType             string                   `json:"game_type,omitempty"`
	SourceURL            string                   `json:"source_url,omitempty"`
	FinalURL             string                   `json:"final_url,omitempty"`
	HTTPStatus           int                      `json:"http_status,omitzero"`
	Redirects            jsontext.Value           `json:"redirects,omitempty"`
	Icons                []string                 `json:"icons,omitempty"`
	Image                string                   `json:"image,omitempty"`
	Texts                []prefillText            `json:"texts"`
	Sections             []string                 `json:"sections"`
	Media                []prefillMedia           `json:"media,omitempty"`
}

type prefillMedia struct {
	Condition jsontext.Value `json:"condition"`
	Data      jsontext.Value `json:"data"`
}

func providerValid(provider string) bool { return provider == "steam" || provider == "web" }

func collectionFailure(err error) error {
	switch collection.OnDemandHTTPStatus(err) {
	case http.StatusBadRequest:
		return fiber.NewError(422, "collection_source_or_kind_invalid")
	case http.StatusForbidden, http.StatusNotFound:
		return fiber.NewError(404, "collection_request_or_inventory_unavailable")
	case http.StatusTooManyRequests:
		return fiber.NewError(429, "collection_request_limit")
	default:
		return fiber.NewError(502, "harvest_collection_unavailable")
	}
}

func (o *Operations) collectionRoutes(g fiber.Router) {
	g.Post("/collection-requests", editOnly, o.beginPrefill)
	g.Get("/collection-requests/:request", o.collectionStatus)
	g.Get("/collection-requests/:request/prefill", o.collectionPrefill)
	for _, entity := range []string{"games", "sites"} {
		g.Post("/"+entity+"/:id/collection", editOnly, func(c fiber.Ctx) error {
			var input collectSelection
			if err := boundedJSON(c, &input, 4096); err != nil {
				return err
			}
			return o.beginRefresh(c, entity, []string{c.Params("id")}, input)
		})
		g.Post("/"+entity+"/collection/batch", editOnly, func(c fiber.Ctx) error {
			var input refreshInput
			if err := boundedJSON(c, &input, 8192); err != nil {
				return err
			}
			return o.beginRefresh(c, entity, input.IDs, input.collectSelection)
		})
	}
}

func (o *Operations) beginPrefill(c fiber.Ctx) error {
	var input prefillInput
	if err := boundedJSON(c, &input, 48<<10); err != nil {
		return err
	}
	if !providerValid(input.Provider) || len(input.Sources) < 1 || len(input.Sources) > 40 {
		return fiber.ErrBadRequest
	}
	q := dbgen.New(o.Pool)
	keys := make([]string, 0, len(input.Sources))
	existing := make(map[string]string)
	history := make(map[string][]dbgen.SiteAddressOwnersRow)
	for _, value := range input.Sources {
		if input.Provider == "steam" {
			n, err := strconv.ParseUint(strings.TrimSpace(value), 10, 32)
			if err != nil || n == 0 {
				return fiber.NewError(422, "steam_app_id_invalid")
			}
			key := strconv.FormatUint(n, 10)
			id, err := q.ExistingSteamGame(c.Context(), key)
			if err == nil {
				existing[key] = id
				continue
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return failure(err)
			}
			keys = append(keys, key)
		} else {
			owners, err := o.Catalog.ManagementSiteAddressOwners(c.Context(), value)
			if err != nil {
				if errors.Is(err, catalog.ErrInvalid) {
					return fiber.NewError(422, "website_url_invalid")
				}
				return failure(err)
			}
			for _, owner := range owners {
				if owner.Current {
					if existing[value] == "" {
						existing[value] = owner.PublicID
					}
				} else {
					history[value] = append(history[value], owner)
				}
			}
			if existing[value] != "" {
				continue
			}
			key, err := catalog.HarvestOrigin(value)
			if err != nil {
				if len(history[value]) > 0 {
					continue
				}
				return fiber.NewError(422, "website_url_invalid")
			}
			keys = append(keys, key)
		}
	}
	result := catalog.ManagementResult{Target: input.Provider, Existing: existing, AddressHistory: history}
	if len(keys) > 0 {
		if o.Harvest == nil {
			if len(input.Sources) == 1 && len(history) > 0 {
				return o.recordCollection(c, "collection.prefill", result)
			}
			return fiber.ErrServiceUnavailable
		}
		status, err := o.Harvest.RequestCollection(c.Context(), input.Provider, collection.OnDemandInput{
			Execution: "prefill", SourceKeys: keys, Refresh: input.Refresh,
		})
		if err != nil {
			if len(input.Sources) == 1 && len(history) > 0 {
				return o.recordCollection(c, "collection.prefill", result)
			}
			return collectionFailure(err)
		}
		result.CollectionRequest = status.ID
	}
	return o.recordCollection(c, "collection.prefill", result)
}

func (o *Operations) collectionStatus(c fiber.Ctx) error {
	id, err := collectionUUID(c.Params("request"))
	provider := c.Query("provider")
	if err != nil || id == nil || !providerValid(provider) {
		return fiber.ErrBadRequest
	}
	if o.Harvest == nil {
		return fiber.ErrServiceUnavailable
	}
	status, err := o.Harvest.CollectionStatus(c.Context(), provider, id.String())
	if err != nil {
		return collectionFailure(err)
	}
	return c.JSON(status)
}

func (o *Operations) collectionPrefill(c fiber.Ctx) error {
	id, err := collectionUUID(c.Params("request"))
	provider, key := c.Query("provider"), strings.TrimSpace(c.Query("source"))
	if err != nil || id == nil || !providerValid(provider) || key == "" || len(key) > 400 {
		return fiber.ErrBadRequest
	}
	if o.Harvest == nil {
		return fiber.ErrServiceUnavailable
	}
	if provider == "web" {
		key, err = catalog.HarvestOrigin(key)
		if err != nil {
			return fiber.ErrBadRequest
		}
	}
	sections, err := o.Harvest.PrefillSections(c.Context(), provider, id.String(), key)
	if err != nil {
		return collectionFailure(err)
	}
	result := editorialPrefill{SourceKey: key, Texts: []prefillText{}, Sections: []string{}}
	switch provider {
	case "steam":
		result.readSteam(sections)
	case "web":
		result.readWeb(sections)
	}
	for _, section := range sections {
		if !slices.Contains(result.Sections, section.Section) {
			result.Sections = append(result.Sections, section.Section)
		}
	}
	return c.JSON(result)
}

func (out *editorialPrefill) readSteam(sections []collection.PrefillSection) {
	for _, section := range sections {
		if section.Section == "media" {
			out.Media = append(out.Media, prefillMedia{Condition: jsontext.Value(section.Condition), Data: section.Data})
		}
		if section.Section != "details" {
			continue
		}
		var condition struct {
			Language string `json:"language"`
		}
		var data struct {
			catalog.SteamDetails
			SourceURL string `json:"source_url"`
		}
		if json.Unmarshal(section.Data, &data) != nil || json.Unmarshal([]byte(section.Condition), &condition) != nil ||
			strings.TrimSpace(data.Name) == "" {
			continue
		}
		out.GameType, out.SourceURL = data.Type, data.SourceURL
		if out.SuggestedInformation == nil || condition.Language == "english" {
			info := catalog.SteamEditorialSuggestions(data.SteamDetails)
			if len(info.RuntimePlatforms)+len(info.SupportedLanguages) > 0 {
				out.SuggestedInformation = &info
			}
		}
		if slices.ContainsFunc(out.Texts, func(t prefillText) bool { return t.RequestedLanguage == condition.Language }) {
			continue
		}
		text := prefillText{RequestedLanguage: condition.Language, Name: data.Name, Summary: data.Description, State: "language_unverified"}
		evidence := data.Description
		if strings.TrimSpace(evidence) == "" {
			evidence = data.Name
		}
		han := strings.ContainsFunc(evidence, func(r rune) bool { return unicode.Is(unicode.Han, r) })
		kana := strings.ContainsFunc(evidence, func(r rune) bool { return unicode.Is(unicode.Hiragana, r) || unicode.Is(unicode.Katakana, r) })
		latin := strings.ContainsFunc(evidence, func(r rune) bool { return unicode.Is(unicode.Latin, r) })
		switch {
		case condition.Language == "schinese" && han && !kana:
			text.Locale, text.ActualLanguage, text.State = "zh", "zh", "localized"
		case condition.Language == "english" && latin && !han && !kana:
			text.Locale, text.ActualLanguage, text.State = "en", "en", "localized"
		}
		out.Texts = append(out.Texts, text)
	}
	for i, t := range out.Texts {
		if t.RequestedLanguage != "schinese" || t.Locale != "" {
			continue
		}
		if slices.ContainsFunc(out.Texts, func(english prefillText) bool {
			return english.Locale == "en" && t.Name == english.Name && t.Summary == english.Summary
		}) {
			out.Texts[i].ActualLanguage = "en"
			out.Texts[i].State = "english_fallback"
		}
	}
}

func (out *editorialPrefill) readWeb(sections []collection.PrefillSection) {
	for _, section := range sections {
		switch section.Section {
		case "http":
			var page struct {
				FinalURL  string         `json:"final_url"`
				Status    int            `json:"status"`
				Redirects jsontext.Value `json:"redirects"`
			}
			if json.Unmarshal(section.Data, &page) == nil {
				out.FinalURL, out.HTTPStatus, out.Redirects = page.FinalURL, page.Status, page.Redirects
			}
		case "html":
			var html struct {
				Title       string            `json:"title"`
				Description string            `json:"description"`
				Language    string            `json:"language"`
				OpenGraph   map[string]string `json:"open_graph"`
				Icons       []string          `json:"icons"`
			}
			if json.Unmarshal(section.Data, &html) != nil || len(out.Texts) > 0 {
				continue
			}
			out.Icons, out.Image = html.Icons, html.OpenGraph["image"]
			text := prefillText{ActualLanguage: firstValue(html.Language, html.OpenGraph["locale"]),
				Name:    firstValue(html.OpenGraph["title"], html.Title, html.OpenGraph["site_name"]),
				Summary: firstValue(html.OpenGraph["description"], html.Description), State: "language_unverified"}
			if text.Name == "" {
				continue
			}
			language, _, _ := strings.Cut(strings.ReplaceAll(strings.ToLower(text.ActualLanguage), "_", "-"), "-")
			if language == "zh" || language == "en" {
				text.Locale, text.State = language, "localized"
			}
			out.Texts = append(out.Texts, text)
		}
	}
}

func firstValue(values ...string) string {
	for _, value := range values {
		if value = strings.TrimSpace(value); value != "" {
			return value
		}
	}
	return ""
}

func (o *Operations) recordCollection(c fiber.Ctx, action string, result catalog.ManagementResult) error {
	result, err := o.Catalog.Manage(c.Context(), receipt(c, action), func(context.Context, *catalog.Service, *dbgen.Queries) (catalog.ManagementResult, error) {
		return result, nil
	})
	if err != nil {
		return failure(err)
	}
	return c.JSON(result)
}

func (o *Operations) beginRefresh(c fiber.Ctx, entity string, ids []string, input collectSelection) error {
	if o.Harvest == nil {
		return fiber.ErrServiceUnavailable
	}
	if len(ids) < 1 || len(ids) > 40 || len(input.Kinds) == 0 {
		return fiber.ErrBadRequest
	}
	ctx := c.Context()
	provider, keys, err := o.activeCollectionKeys(ctx, entity, ids)
	if err != nil {
		return err
	}
	if len(keys) == 0 {
		return fiber.NewError(422, "collection_no_active_sources")
	}
	status, err := o.submitCollection(ctx, provider, keys, input)
	if err != nil {
		return collectionFailure(err)
	}
	result := catalog.ManagementResult{Target: status.ID, CollectionRequest: status.ID}
	return o.recordCollection(c, "collection.refresh", result)
}

func (o *Operations) submitCollection(ctx context.Context, provider string, keys []string, input collectSelection) (collection.OnDemandStatus, error) {
	if err := o.Harvest.SyncInventory(ctx, provider); err != nil {
		return collection.OnDemandStatus{}, err
	}
	if len(input.Kinds) == 0 {
		return collection.OnDemandStatus{}, nil
	}
	return o.Harvest.RequestCollection(ctx, provider, collection.OnDemandInput{
		Execution: "manual", SourceKeys: keys, Kinds: input.Kinds, Refresh: input.Refresh,
	})
}

func (o *Operations) wakeFirstCollection() {
	if o.Harvest != nil {
		o.Harvest.WakeFirstCollection()
	}
}

func (o *Operations) activeCollectionKeys(ctx context.Context, entity string, ids []string) (string, []string, error) {
	provider := "steam"
	if entity == "sites" {
		provider = "web"
	}
	keys := make([]string, 0, len(ids))
	for _, id := range ids {
		if !catalog.ValidPublicID(id) {
			return provider, nil, fiber.ErrBadRequest
		}
		items, err := o.collectionSources(ctx, entity, id)
		if err != nil {
			return provider, nil, failure(err)
		}
		for _, item := range items {
			if item.State != "inactive" {
				keys = append(keys, item.SourceKey)
			}
		}
	}
	slices.Sort(keys)
	return provider, slices.Compact(keys), nil
}
