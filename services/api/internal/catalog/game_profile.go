package catalog

import (
	"context"
	json "encoding/json/v2"
	"net/url"
	"path"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

type GameProfile struct {
	ContentRating string `json:"content_rating"`
	Restricted    bool   `json:"restricted,omitzero"`
	Summary
	GameInformation
	Taxonomy           []GameTaxonomyLabel      `json:"taxonomy,omitempty"`
	FirstPublishedAt   *time.Time               `json:"first_published_at,omitempty"`
	SystemRequirements []GameSystemRequirements `json:"system_requirements,omitempty"`
	ReleaseState       string                   `json:"release_state"`
	Release            *GameRelease             `json:"release,omitempty"`
	FreeDistribution   bool                     `json:"free_distribution,omitzero"`
	PublishedDetails   *PublicGameRichDetails   `json:"published_details,omitempty"`
	Gallery            *PublicGameGallery       `json:"gallery_presentation,omitempty"`
	SteamFacts         *PublicSteamFacts        `json:"steam_facts,omitempty"`
	SteamFactsAppID    string                   `json:"steam_facts_app_id,omitempty"`
	Sources            []GameProfileSource      `json:"sources"`
	News               ChannelPage[GameStory]   `json:"news"`
	NewsStatus         string                   `json:"news_status"`
	Related            []RelatedGame            `json:"related"`
	Statistics         *GameStatistics          `json:"statistics,omitempty"`
	Interactions       bool                     `json:"interactions,omitzero"`
}

type RelatedGame struct {
	Summary
	Cover         *PublicGalleryItem `json:"cover,omitempty"`
	Genres        []string           `json:"genres,omitempty"`
	EditorialTags []EditorialLabel   `json:"editorial_tags,omitempty"`
}

type GameProfileSource struct {
	Source
	Active         bool                           `json:"active"`
	InteractionKey string                         `json:"interaction_key,omitempty"`
	Preferred      bool                           `json:"preferred"`
	Details        *StoreDetails                  `json:"details,omitempty"`
	Quotes         []StoreQuote                   `json:"quotes"`
	PriceMinimums  map[string]ObservedGameMinimum `json:"price_minimums,omitempty"`
	Players        *PlayerSample                  `json:"players,omitempty"`
}

type StoreEvidence struct {
	Locale       string    `json:"locale"`
	StoreCountry string    `json:"store_country"`
	ObservedAt   time.Time `json:"observed_at"`
	Status       string    `json:"status"`
}

type StoreDetails struct {
	StoreEvidence
	SteamDetails
	GenreCodes []string `json:"genre_codes"`
}

type StoreQuote struct {
	Locale       string        `json:"locale"`
	StoreCountry string        `json:"store_country"`
	Currency     string        `json:"currency"`
	State        string        `json:"state"`
	Amounts      *SteamAmounts `json:"amounts"`
	ObservedAt   time.Time     `json:"observed_at"`
	ConfirmedAt  time.Time     `json:"confirmed_at"`
}

type PlayerSample struct {
	Count      int64     `json:"count"`
	ObservedAt time.Time `json:"observed_at"`
}

func steamLocale(locale string) string {
	if locale == "zh" {
		return "zh-cn"
	}
	return "en"
}

// SteamCurrency validates the requested store independently of the language and egress.
func SteamCurrency(country string) string {
	switch country {
	case "cn":
		return "CNY"
	case "us", "tr", "ar":
		return "USD"
	case "hk":
		return "HKD"
	case "tw":
		return "TWD"
	case "jp":
		return "JPY"
	case "de":
		return "EUR"
	case "br":
		return "BRL"
	case "ru":
		return "RUB"
	}
	return ""
}

func validAppID(id string) bool {
	n, err := strconv.ParseUint(id, 10, 32)
	return err == nil && n > 0 && strconv.FormatUint(n, 10) == id
}

func officialGameURL(source Source) string {
	if source.Delisted {
		return ""
	}
	switch source.PlatformCode {
	case "steam":
		if validAppID(source.ExternalKey) {
			return "https://store.steampowered.com/app/" + source.ExternalKey + "/"
		}
	default:
		if slices.Contains(gameDistributionPlatforms, source.PlatformCode) {
			return PublicVisitURL(source.SourceURL)
		}
	}
	return ""
}

func profileMedia(raw string, video bool) string {
	raw = SteamMediaURL(raw)
	u, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	ext := strings.ToLower(path.Ext(u.Path))
	if video && (ext == ".mp4" || ext == ".webm") ||
		!video && slices.Contains([]string{".jpg", ".jpeg", ".png", ".webp", ".avif"}, ext) {
		return raw
	}
	return ""
}

func profileMediaList(items []string, video bool, limit int) []string {
	out := []string{}
	for _, raw := range items {
		if safe := profileMedia(raw, video); safe != "" && !slices.Contains(out, safe) {
			out = append(out, safe)
			if len(out) == limit {
				break
			}
		}
	}
	return out
}

func preferredSteamDetails(rows []SteamMetadata, locale, country string) *SteamMetadata {
	var chosen *SteamMetadata
	score := 0
	for i := range rows {
		item := &rows[i]
		if item.Section != "details" || item.Details == nil {
			continue
		}
		rank := 1
		if item.StoreCountry == country {
			rank += 2
		}
		if item.Locale == locale && (locale != "zh-cn" || item.VerifiedChinese) {
			rank += 4
		} else if item.Locale == "en" {
			rank++
		}
		if chosen == nil || rank > score || rank == score && item.ObservedAt.After(chosen.ObservedAt) {
			chosen, score = item, rank
		}
	}
	return chosen
}

func readStoreEvidence(m *SteamMetadata) StoreEvidence {
	locale := m.Locale
	if m.Section == "details" && locale == "zh-cn" && !m.VerifiedChinese {
		locale = "und"
	}
	return StoreEvidence{Locale: locale, StoreCountry: m.StoreCountry, ObservedAt: m.ObservedAt, Status: m.State}
}

func projectGameSource(item GameSourceSnapshot, preferred bool, locale, country string) GameProfileSource {
	out := GameProfileSource{Source: item.Source, Active: item.Active, Preferred: preferred, Quotes: []StoreQuote{}}
	if item.Active {
		out.SourceURL = officialGameURL(item.Source)
	} else {
		out.SourceURL = ""
	}
	if item.PlatformCode != "steam" || !validAppID(item.ExternalKey) {
		return out
	}
	if selected := preferredSteamDetails(item.Metadata, locale, country); selected != nil {
		details := *selected.Details
		details.Content, details.Release = nil, nil
		details.Name, details.Description = "", ""
		out.Details = &StoreDetails{StoreEvidence: readStoreEvidence(selected), SteamDetails: details, GenreCodes: selected.GenreCodes}
		if details.Type == "demo" {
			out.Preferred = false
			return out
		}
	}
	markets := []string{country}
	for _, price := range item.Prices {
		if !slices.Contains(markets, price.StoreCountry) {
			markets = append(markets, price.StoreCountry)
		}
	}
	for _, market := range markets {
		currency := SteamCurrency(market)
		var picked *SteamPrice
		for i := range item.Prices {
			quote := &item.Prices[i]
			if quote.StoreCountry != market || quote.ObservedAt.After(quote.ConfirmedAt) ||
				!validStoreQuote(quote, currency) {
				continue
			}
			if picked == nil || quote.ConfirmedAt.After(picked.ConfirmedAt) ||
				quote.ConfirmedAt.Equal(picked.ConfirmedAt) && quote.Locale == locale && picked.Locale != locale {
				picked = quote
			}
		}
		if picked != nil {
			out.Quotes = append(out.Quotes, StoreQuote{Locale: picked.Locale, StoreCountry: market, Currency: currency,
				State: picked.State, Amounts: picked.Amounts, ObservedAt: picked.ObservedAt, ConfirmedAt: picked.ConfirmedAt})
		}
	}
	if item.Players != nil {
		out.Players = &PlayerSample{Count: item.Players.Count, ObservedAt: item.Players.ObservedAt}
	}
	return out
}

func validStoreQuote(q *SteamPrice, currency string) bool {
	if currency == "" {
		return false
	}
	if q.State == "free" {
		return q.Amounts == nil
	}
	a := q.Amounts
	return a != nil && a.Currency == currency && a.Initial != nil && a.Final != nil && *a.Initial >= *a.Final &&
		a.Discount != nil && *a.Discount >= 0 && *a.Discount <= 100 &&
		(q.State == "priced" && *a.Final > 0 || q.State == "zero_price" && *a.Final == 0)
}

func (s *Service) PublicGameProfile(ctx context.Context, market ChannelMarket, id, locale string) (GameProfile, error) {
	if !ValidPublicID(id) {
		return GameProfile{}, ErrNotFound
	}
	country, _, egress := market.scope()
	if (locale != "en" && locale != "zh") || !steamEgress.MatchString(egress) {
		return GameProfile{}, ErrInvalid
	}
	if s.pool == nil {
		return GameProfile{}, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return GameProfile{}, err
	}
	defer tx.Rollback(ctx)
	p, err := readGamePresentation(ctx, q, id, egress, true)
	if err != nil {
		return GameProfile{}, err
	}
	out := GameProfile{
		Summary: p.Summary, GameInformation: p.GameInformation,
		Sources: []GameProfileSource{}, Related: []RelatedGame{}, NewsStatus: "available",
	}
	out.ContentRating = p.contentRating
	out.Restricted = p.restricted
	out.Interactions = s.gameInteractions && !p.restricted
	out.PublishedDetails, out.SystemRequirements, err = readGameSourceRichDetails(ctx, q, p, s.assets, locale, country, egress)
	if err != nil {
		return GameProfile{}, classify(err)
	}
	release, err := q.GameProfileSummaryFacts(ctx, dbgen.GameProfileSummaryFactsParams{PublicID: id, Locale: locale, Language: steamLocale(locale), Country: country, Egress: egress})
	if err != nil {
		return GameProfile{}, classify(err)
	}
	if out.Interactions || release.HasHistory {
		out.Statistics = &GameStatistics{
			DetailViews: release.DetailViews, OutboundClicks: release.OutboundClicks,
			TotalDetailViews: release.TotalDetailViews, TotalOutboundClicks: release.TotalOutboundClicks,
			WindowStart: release.WindowStart, WindowEnd: release.WindowEnd,
		}
		if release.HasHeat {
			out.Statistics.HeatScore = &release.HeatScore
		}
	}
	if json.Unmarshal(release.Taxonomy, &out.Taxonomy) != nil {
		return GameProfile{}, ErrUnavailable
	}
	out.ReleaseState, out.FreeDistribution = release.ReleaseState, release.FreeDistribution
	if release.FirstPublishedAt.Valid {
		out.FirstPublishedAt = &release.FirstPublishedAt.Time
	}
	out.RuntimePlatforms = release.Systems
	if len(release.Release) > 0 && json.Unmarshal(release.Release, &out.Release) != nil {
		return GameProfile{}, ErrUnavailable
	}
	if p.restricted {
		// The Web requires an array even when news and media are withheld.
		out.News.Items = []GameStory{}
		for _, source := range p.Sources {
			if source.Active {
				out.Sources = append(out.Sources, projectGameSource(source, p.PreferredSource != nil && source.ID == *p.PreferredSource, steamLocale(locale), country))
			}
		}
		return out, nil
	}
	out.Gallery, err = s.readPublicGameGallery(ctx, q, id, locale, 0, -1)
	if err != nil {
		return GameProfile{}, err
	}
	facts, err := readSteamFacts(ctx, q, id, egress, country, steamLocale(locale), false)
	if err != nil {
		return GameProfile{}, classify(err)
	}
	if facts.AppID != "" && (len(facts.Sources)+len(facts.Prices) > 0 || facts.Players.Samples > 0 || facts.FirstAvailable != nil) {
		recent, err := q.ListSteamGameChanges(ctx, dbgen.ListSteamGameChangesParams{
			PublicID: id, Egress: egress, Market: country, PublishedOnly: true, TakeRows: 5,
		})
		if err != nil {
			return GameProfile{}, classify(err)
		}
		for _, row := range recent {
			facts.Changes = append(facts.Changes, publicSteamChange(row))
		}
		if (out.Release != nil && out.Release.AppID != facts.AppID) || !slices.ContainsFunc(p.Sources, func(source GameSourceSnapshot) bool {
			if source.PlatformCode != "steam" || source.ExternalKey != facts.AppID || !source.Active {
				return false
			}
			details := preferredSteamDetails(source.Metadata, steamLocale(locale), country)
			return details == nil || details.Details.Type != "demo"
		}) {
			facts.OfficialRelease, facts.ReleaseObservedAt, facts.FirstAvailable = nil, nil, nil
		}
		out.SteamFacts = &facts.PublicSteamFacts
		out.SteamFactsAppID = facts.AppID
	}
	// Keep the publication-selected source first, irrespective of quote freshness.
	if p.PreferredSource != nil {
		slices.SortStableFunc(p.Sources, func(a, b GameSourceSnapshot) int {
			switch {
			case a.ID == b.ID:
				return 0
			case a.ID == *p.PreferredSource:
				return -1
			case b.ID == *p.PreferredSource:
				return 1
			default:
				return 0
			}
		})
	}
	minimums, err := q.ProfilePriceMinimums(ctx, dbgen.ProfilePriceMinimumsParams{PublicID: id, Egress: egress})
	if err != nil {
		return GameProfile{}, classify(err)
	}
	for _, source := range p.Sources {
		projected := projectGameSource(source, p.PreferredSource != nil && source.ID == *p.PreferredSource, steamLocale(locale), country)
		for _, minimum := range minimums {
			if minimum.GameSourceID == source.ID && minimum.Currency == SteamCurrency(minimum.StoreCountry) {
				if projected.PriceMinimums == nil {
					projected.PriceMinimums = make(map[string]ObservedGameMinimum)
				}
				projected.PriceMinimums[minimum.StoreCountry] = ObservedGameMinimum{Amount: minimum.Minimum, From: minimum.FromDay, Through: minimum.ThroughDay}
			}
		}
		for _, quote := range projected.Quotes {
			if expires := quote.ConfirmedAt.Add(48 * time.Hour); expires.After(time.Now()) {
				maincache.LimitExpiry(ctx, expires)
			}
		}
		if projected.Active && !projected.Delisted {
			out.FreeDistribution = out.FreeDistribution || slices.ContainsFunc(projected.Quotes, func(q StoreQuote) bool {
				return q.StoreCountry == country && q.State == "free" && time.Since(q.ConfirmedAt) <= 48*time.Hour
			})
		}
		if out.Interactions && projected.SourceURL != "" {
			projected.InteractionKey = source.ID.String()
		}
		out.Sources = append(out.Sources, projected)
	}
	rows, err := q.RelatedGameProfiles(ctx, dbgen.RelatedGameProfilesParams{PublicID: id, Locale: locale})
	if err != nil {
		return GameProfile{}, classify(err)
	}
	for _, row := range rows {
		item, err := summary(row.PublicID, row.Slug, row.Localizations)
		if err != nil {
			return GameProfile{}, err
		}
		cover, err := s.decodePublicCover(row.Cover)
		if err != nil {
			return GameProfile{}, err
		}
		var taxonomy []GameTaxonomyLabel
		if json.Unmarshal(row.Taxonomy, &taxonomy) != nil {
			return GameProfile{}, ErrUnavailable
		}
		related := RelatedGame{Summary: item, Cover: cover}
		for _, term := range taxonomy {
			if term.Role == "primary" || term.Role == "secondary" {
				related.Genres = append(related.Genres, term.Code)
				related.EditorialTags = append(related.EditorialTags, term.EditorialLabel)
			}
		}
		out.Related = append(out.Related, related)
	}
	out.News, err = gameProfileNews(ctx, q, id, "", egress, locale, "", 6)
	if err != nil {
		return GameProfile{}, err
	}
	return out, classify(tx.Commit(ctx))
}
