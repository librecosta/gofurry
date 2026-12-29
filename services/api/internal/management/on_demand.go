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
	"time"
	"unicode"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/collection"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"golang.org/x/text/language"
)

type collectSelection struct {
	SourceKey string   `json:"source_key,omitempty"`
	History   bool     `json:"history,omitempty"`
	Kinds     []string `json:"kinds,omitempty"`
	Refresh   bool     `json:"refresh,omitempty"`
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
	ObservedAt           time.Time                `json:"observed_at,omitzero"`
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
		var kinds []string
		if input.Provider == "steam" {
			kinds = []string{"steam.details", "steam.links"}
		}
		status, err := o.Harvest.RequestCollection(c.Context(), input.Provider, collection.OnDemandInput{
			Execution: "prefill", SourceKeys: keys, Kinds: kinds, Refresh: input.Refresh,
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
	var info catalog.GameInformation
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
		if len(out.Texts) == 0 || condition.Language == "english" {
			info = catalog.SteamEditorialSuggestions(data.SteamDetails)
		}
		if slices.ContainsFunc(out.Texts, func(t prefillText) bool { return t.RequestedLanguage == condition.Language }) {
			continue
		}
		text := prefillText{RequestedLanguage: condition.Language, Name: data.Name, Summary: data.Description, State: "language_unverified"}
		evidence := data.Description
		if strings.TrimSpace(evidence) == "" {
			evidence = data.Name
		}
		// A localized title or proper noun alone does not establish the synopsis language.
		switch {
		case condition.Language == "schinese" && collection.HasChineseSynopsis(evidence):
			text.Locale, text.ActualLanguage, text.State = "zh", "zh", "localized"
		case condition.Language == "english" && predominantlyLatin(evidence):
			text.Locale, text.ActualLanguage, text.State = "en", "en", "localized"
		}
		out.Texts = append(out.Texts, text)
	}
	for _, section := range sections {
		if section.Section == "store_links" {
			info.SuggestSteamLinks(out.SourceKey, section.Data)
		}
	}
	if info.Classification != nil || len(info.RuntimePlatforms)+len(info.SupportedLanguages)+len(info.OfficialLinks) > 0 {
		out.SuggestedInformation = &info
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

func predominantlyLatin(text string) bool {
	latin, other := 0, 0
	for _, r := range text {
		if unicode.Is(unicode.Latin, r) {
			latin++
		} else if unicode.IsLetter(r) {
			other++
		}
	}
	return latin > other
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
			if out.ObservedAt.IsZero() || section.ObservedAt.After(out.ObservedAt) {
				out.ObservedAt = section.ObservedAt
				out.Texts, out.Icons = out.Texts[:0], nil
				out.readHTML(section.Data)
			}
		}
	}
}

// Use the same bounded HTML evidence for intake and saved sites. A page
// language does not establish the full set of languages a site supports.
func (out *editorialPrefill) readHTML(raw jsontext.Value) {
	var page struct {
		Title         string            `json:"title"`
		Description   string            `json:"description"`
		Language      string            `json:"language"`
		OpenGraph     map[string]string `json:"open_graph"`
		Twitter       map[string]string `json:"twitter"`
		MetadataScope string            `json:"metadata_scope"`
		Icons         []string          `json:"icons"`
		LinkedData    []struct {
			Kind        string `json:"kind"`
			Name        string `json:"name"`
			Description string `json:"description"`
		} `json:"json_ld"`
	}
	if json.Unmarshal(raw, &page) != nil {
		return
	}
	og := page.OpenGraph
	out.Image = og["image"]
	for _, icon := range page.Icons {
		if _, err := catalog.HarvestOrigin(icon); err == nil && !strings.Contains(icon, "?") {
			out.Icons = append(out.Icons, icon)
		}
	}
	var name, description string
	for _, item := range page.LinkedData {
		if item.Kind == "WebSite" {
			name, description = item.Name, item.Description
			break
		}
	}
	text := prefillText{
		Name:           firstValue(og["site_name"], name, og["title"], page.Title, page.Twitter["title"]),
		Summary:        firstValue(og["description"], page.Description, description, page.Twitter["description"]),
		ActualLanguage: firstValue(page.Language, og["locale"]), State: "language_unverified",
	}
	if text.Name == "" && text.Summary == "" {
		return
	}
	locale := siteTextLocale(text.ActualLanguage)
	if page.MetadataScope != "prefix" && locale != "" && (og["locale"] == "" || siteTextLocale(og["locale"]) == locale) {
		text.Locale, text.State = locale, "localized"
	}
	out.Texts = append(out.Texts, text)
}

func siteTextLocale(raw string) string {
	tag, err := language.Parse(strings.ReplaceAll(strings.TrimSpace(raw), "_", "-"))
	if err != nil {
		return ""
	}
	base, script, region := tag.Raw()
	switch base.String() {
	case "en":
		return "en"
	case "zh":
		if script.String() == "Hans" || script.String() == "Zzzz" && (region.String() == "ZZ" || region.String() == "CN" || region.String() == "SG") {
			return "zh"
		}
	}
	return ""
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
	if input.History && (entity != "games" || len(ids) != 1 || !slices.Equal(input.Kinds, []string{"steam.events"})) {
		return fiber.ErrBadRequest
	}
	if len(ids) < 1 || len(ids) > 40 || len(input.Kinds) == 0 {
		return fiber.ErrBadRequest
	}
	ctx := c.Context()
	provider, keys, err := o.activeCollectionKeys(ctx, entity, ids)
	if err != nil {
		return err
	}
	if input.SourceKey != "" {
		if entity != "games" || len(ids) != 1 || !slices.Contains(keys, input.SourceKey) {
			return fiber.ErrBadRequest
		}
		keys = []string{input.SourceKey}
	}
	if len(keys) == 0 {
		return fiber.NewError(422, "collection_no_active_sources")
	}
	status, err := o.Harvest.RequestCollection(ctx, provider, collection.OnDemandInput{
		Execution: "manual", SourceKeys: keys, Kinds: input.Kinds, Refresh: input.Refresh, History: input.History,
	})
	if err != nil {
		return collectionFailure(err)
	}
	result := catalog.ManagementResult{Target: status.ID, CollectionRequest: status.ID}
	return o.recordCollection(c, "collection.refresh", result)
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
