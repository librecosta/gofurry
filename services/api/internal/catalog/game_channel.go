package catalog

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	json "encoding/json/v2"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
	"golang.org/x/text/unicode/norm"
)

// ChannelMarket selects store prices and observation evidence independently of locale.
// The zero value uses the US store and the historical international evidence cohort.
// Harvest-bound evidence remains eligible through the corresponding source bindings.
type ChannelMarket struct {
	Country, Egress string
	Regions         []string `json:",omitempty"`
}

// WithRegions accepts a single explicit store or an ordered display preference.
// Currency is always derived from the store. Release evidence keeps its configured country.
func (m ChannelMarket) WithRegions(raw string) (ChannelMarket, bool) {
	if raw == "" {
		return m, true
	}
	codes := strings.Split(raw, ",")
	if len(codes) > 3 {
		return m, false
	}
	for i, code := range codes {
		if SteamCurrency(code) == "" || slices.Contains(codes[:i], code) {
			return m, false
		}
	}
	m.Regions = codes
	return m, true
}

func (m ChannelMarket) stores() []string {
	if len(m.Regions) > 0 {
		return m.Regions
	}
	country, _, _ := m.scope()
	return []string{country}
}

// referencePrices resolves one quote per visible game in one batch, including repeated cards.
func (m ChannelMarket) referencePrices(ctx context.Context, q *dbgen.Queries, locale string, at time.Time, cards []*GameCard) error {
	if len(cards) == 0 {
		return nil
	}
	_, _, egress := m.scope()
	ids := make([]string, len(cards))
	for i, g := range cards {
		ids[i] = g.PublicID
	}
	rows, err := q.ReferenceGamePrices(ctx, dbgen.ReferenceGamePricesParams{
		Countries: m.stores(), PublicIds: ids, Language: steamLocale(locale), Egress: egress, AsOf: channelTime(at.UnixMicro()),
	})
	if err != nil {
		return classify(err)
	}
	prices := make(map[string]*GameQuote, len(rows))
	for _, row := range rows {
		var quote GameQuote
		if json.Unmarshal(row.Price, &quote) != nil {
			return ErrUnavailable
		}
		maincache.LimitExpiry(ctx, quote.ConfirmedAt.Add(48*time.Hour))
		prices[row.PublicID] = &quote
	}
	for _, g := range cards {
		g.Price = prices[g.PublicID]
		if g.Price != nil && g.Price.State == "free" {
			g.FreeDistribution = true
		}
	}
	return nil
}

func (s *Service) ReferencePrices(ctx context.Context, m ChannelMarket, locale string, cards []*GameCard) error {
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	return m.referencePrices(ctx, database.PublicQueries(ctx, s.pool), locale, time.Now(), cards)
}

const HistoricalSteamEgress = "intl"

func (m ChannelMarket) scope() (country, currency, egress string) {
	country, egress = m.Country, m.Egress
	if country == "" {
		country = "us"
	}
	if egress == "" {
		egress = HistoricalSteamEgress
	}
	return country, SteamCurrency(country), egress
}

type ChannelCriteria struct {
	Locale, Keyword, Store, System, Phase, Price, Sort, After string
	Rating                                                    string   `json:",omitzero"`
	TagsAll, TagsExclude                                      []string `json:",omitempty"`
	Genres, Languages, Terms                                  []string
	Market, ReleasedFrom, ReleasedTo                          string
	PlayableFrom, PlayableTo, PlannedFrom, PlannedTo          string `json:",omitzero"`
	MinPrice, MaxPrice                                        *int64
	Limit                                                     int32
	Tag                                                       string `json:",omitzero"`
	ContentMode                                               string `json:",omitzero"`
}

func (c *ChannelCriteria) NormalizeTags() error {
	return NormalizeTagSets(92, ValidEditorialCode, &c.Terms, &c.TagsAll, &c.TagsExclude)
}

const GameDirectoryPageSize = 48

func (c *ChannelCriteria) normalize(kind string) error {
	if c.Limit == 0 {
		c.Limit = 24
		if kind == "directory" {
			c.Limit = GameDirectoryPageSize
		}
	}
	if c.Limit < 1 || c.Limit > 48 || (c.Locale != "en" && c.Locale != "zh") || !validText(c.Keyword, 0, 100, false) ||
		c.Tag != "" && (kind != "directory" || !ValidEditorialCode(c.Tag)) {
		return ErrInvalid
	}
	c.Keyword = norm.NFKC.String(strings.ToLower(strings.TrimSpace(c.Keyword)))
	if !validText(c.Keyword, 0, 200, false) {
		return ErrInvalid
	}
	if kind == "members" {
		if c.Sort == "" {
			c.Sort = "editorial"
		}
		if c.Sort != "editorial" && c.Sort != "timeline" {
			return ErrInvalid
		}
		if c.Phase != "" && (c.Sort != "timeline" || !slices.Contains([]string{
			"released", "released_unknown", "upcoming_overdue", "upcoming", "upcoming_tba", "unknown",
		}, c.Phase)) {
			return ErrInvalid
		}
		return nil
	}
	if kind == "collections" {
		if c.Sort == "" {
			c.Sort = "published_desc"
		}
		if !slices.Contains([]string{"published_desc", "members_desc", "members_asc", "name_asc", "name_desc"}, c.Sort) {
			return ErrInvalid
		}
		return nil
	}
	if c.Sort == "" {
		c.Sort = "added_desc"
	}
	if !slices.Contains([]string{"added_desc", "name_asc", "release_desc", "upcoming_asc", "updated_desc", "heat_7d", "price_asc", "price_desc", "discount_desc"}, c.Sort) ||
		!slices.Contains([]string{"", "released", "upcoming", "unknown"}, c.Phase) || !slices.Contains([]string{"", "free", "discount"}, c.Price) ||
		len(c.Genres) > gameGenreLimit {
		return ErrInvalid
	}
	var ok bool
	c.Store, ok = directoryPlatforms(c.Store, gameDistributionPlatforms, false)
	if !ok {
		return ErrInvalid
	}
	c.System, ok = directoryPlatforms(c.System, gameRuntimePlatforms, true)
	if !ok {
		return ErrInvalid
	}
	c.Genres = append([]string{}, c.Genres...)
	slices.Sort(c.Genres)
	for i, genre := range c.Genres {
		if !ValidEditorialCode(genre) || (i > 0 && c.Genres[i-1] == genre) {
			return ErrInvalid
		}
	}
	if !ValidDirectoryRating(c.Rating, c.ContentMode) || c.Market != "" && SteamCurrency(c.Market) == "" {
		return ErrInvalid
	}
	if err := c.NormalizeTags(); err != nil {
		return err
	}
	var err error
	c.Languages, err = SiteLanguages(c.Languages)
	if err != nil {
		return ErrInvalid
	}
	slices.Sort(c.Languages)
	if !validDirectoryPrice(c.MinPrice) || !validDirectoryPrice(c.MaxPrice) ||
		c.MinPrice != nil && c.MaxPrice != nil && *c.MinPrice > *c.MaxPrice {
		return ErrInvalid
	}
	for _, bounds := range [][2]string{{c.ReleasedFrom, c.ReleasedTo}, {c.PlayableFrom, c.PlayableTo}, {c.PlannedFrom, c.PlannedTo}} {
		from, fromErr := directoryDate(bounds[0])
		to, toErr := directoryDate(bounds[1])
		if fromErr != nil || toErr != nil || from.Valid && to.Valid && from.Time.After(to.Time) {
			return ErrInvalid
		}
	}
	return nil
}

func directoryPlatforms(value string, registry []string, runtime bool) (string, bool) {
	if value == "" {
		return "", true
	}
	codes := strings.Split(value, ",")
	for i, code := range codes {
		if runtime && code == "mac" {
			codes[i] = "macos"
		}
		if !slices.Contains(registry, codes[i]) {
			return "", false
		}
	}
	slices.Sort(codes)
	return strings.Join(slices.Compact(codes), ","), true
}

func directoryCodes(value string) []string {
	if value == "" {
		return []string{}
	}
	return strings.Split(value, ",")
}

func validDirectoryPrice(price *int64) bool {
	return price == nil || *price >= 0 && *price <= 1_000_000_000
}

func directoryDate(day string) (pgtype.Date, error) {
	if day == "" {
		return pgtype.Date{}, nil
	}
	date, err := time.Parse(time.DateOnly, day)
	return pgtype.Date{Time: date, Valid: err == nil}, err
}

func priceBound(bound *int64) int64 {
	if bound == nil {
		return -1
	}
	return *bound
}

type EditorialLabel struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

type GameCardSummary struct {
	Summary
	FirstPublishedAt *time.Time         `json:"first_published_at"`
	Cover            *PublicGalleryItem `json:"cover,omitempty"`
	EditorialTags    []EditorialLabel   `json:"editorial_tags"`
}

type GameCard struct {
	GameCardSummary
	FreeDistribution bool               `json:"free_distribution,omitempty"`
	Platforms        []Source           `json:"platforms"`
	Genres           []string           `json:"genres"`
	Systems          []string           `json:"systems"`
	ReleaseState     string             `json:"release_state"`
	Release          *GameRelease       `json:"release,omitempty"`
	Timeline         *GameTimeline      `json:"timeline,omitempty"`
	Price            *GameQuote         `json:"price_summary,omitempty"`
	HeatScore        *int64             `json:"heat_score,omitempty"`
	LastUpdate       *time.Time         `json:"last_update,omitempty"`
	Portrait         *PublicGalleryItem `json:"portrait,omitempty"`
	Background       *PublicGalleryItem `json:"background,omitempty"`
}

type GameTimeline struct {
	Phase      string          `json:"phase"`
	Chronology *GameChronology `json:"chronology,omitempty"`
}

type GameChronology struct {
	Source      string `json:"source"`
	Precision   string `json:"precision"`
	WindowStart string `json:"window_start"`
	WindowEnd   string `json:"window_end"`
	Inferred    bool   `json:"inferred,omitempty"`
}

type GameRelease struct {
	WindowStart              *string   `json:"window_start,omitempty"`
	WindowEnd                *string   `json:"window_end,omitempty"`
	FirstObservedAvailableOn *string   `json:"first_observed_available_on,omitempty"`
	Platform                 string    `json:"platform"`
	AppID                    string    `json:"app_id"`
	Text                     string    `json:"text"`
	Precision                string    `json:"precision"`
	Day                      *string   `json:"day"`
	EarlyAccess              *bool     `json:"early_access,omitempty"`
	StoreCountry             string    `json:"store_country"`
	Locale                   string    `json:"locale"`
	ObservedAt               time.Time `json:"observed_at"`
	ObservationID            uuid.UUID `json:"observation_id"`
}

type GameQuote struct {
	SteamStoreScope
	Platform      string        `json:"platform"`
	AppID         string        `json:"app_id"`
	State         string        `json:"state"`
	Amounts       *SteamAmounts `json:"amounts"`
	ObservedAt    time.Time     `json:"observed_at"`
	ConfirmedAt   time.Time     `json:"confirmed_at"`
	ObservationID uuid.UUID     `json:"observation_id"`
}

type ChannelNews struct {
	ArticleID     string             `json:"article_id"`
	PublicID      string             `json:"public_id"`
	Slug          string             `json:"slug"`
	AppID         string             `json:"app_id"`
	GID           string             `json:"gid"`
	Title         string             `json:"title"`
	URL           string             `json:"url"`
	PublishedAt   time.Time          `json:"published_at"`
	ObservationID uuid.UUID          `json:"observation_id"`
	Localizations []Localization     `json:"localizations"`
	Author        string             `json:"author,omitempty"`
	CoverURL      string             `json:"cover_url,omitempty"`
	GameCover     *PublicGalleryItem `json:"game_cover,omitempty"`
}
type GameChannel struct {
	Featured    []GameCard          `json:"featured,omitzero"`
	Recent      []GameCard          `json:"recent,omitzero"`
	Upcoming    []GameCard          `json:"upcoming"`
	Released    []GameCard          `json:"released"`
	Offers      []GameCard          `json:"offers"`
	Free        []GameCard          `json:"free"`
	Trending    []GameCard          `json:"trending"`
	Genres      []EditorialLabel    `json:"genres"`
	Collections []CollectionSummary `json:"collections,omitzero"`
	News        []ChannelNews       `json:"news"`
}
type ChannelPage[T any] struct {
	Items    []T    `json:"items"`
	After    string `json:"after,omitempty"`
	Total    *int64 `json:"total,omitempty"`
	asOfDate string
}

type channelCursor struct {
	Key      string
	AsOf     int64
	Bucket   int32
	Ordering int64
	Name, ID string
	Snapshot string `json:",omitempty"`
}

func newChannelCursor(c ChannelCriteria, market ChannelMarket, view, identity string, revision int64) (channelCursor, error) {
	after := c.After
	c.After = ""
	maxBucket := int32(2)
	if view == "members" && c.Sort == "timeline" {
		view = "collection-timeline"
		maxBucket = 5
	}
	data, err := json.Marshal([]any{view, identity, revision, market, c})
	if err != nil {
		return channelCursor{}, ErrInvalid
	}
	hash := sha256.Sum256(data)
	key := hex.EncodeToString(hash[:16])
	now := time.Now().UTC().UnixMicro()
	if after == "" {
		return channelCursor{Key: key, AsOf: now}, nil
	}
	var pos channelCursor
	if len(after) > 2048 {
		return pos, ErrInvalid
	}
	raw, err := base64.RawURLEncoding.Strict().DecodeString(after)
	if err != nil || json.Unmarshal(raw, &pos) != nil || pos.Key != key || !ValidPublicID(pos.ID) ||
		pos.Bucket < 0 || pos.Bucket > maxBucket || !validText(pos.Name, 0, 500, false) || pos.AsOf <= 0 || pos.AsOf > now ||
		pos.Ordering < -9007199254740991 || pos.Ordering > 9007199254740991 {
		return channelCursor{}, ErrInvalid
	}
	return pos, nil
}

func (p channelCursor) encode() string {
	raw, _ := json.Marshal(p)
	return base64.RawURLEncoding.EncodeToString(raw)
}
func channelTime(micro int64) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: time.UnixMicro(micro).UTC(), Valid: true}
}

type GameDirectoryPage struct {
	ChannelPage[GameCard]
	GenreOptions []EditorialLabel         `json:"genre_options"`
	Taxonomy     []DirectoryTaxonomyGroup `json:"taxonomy"`
}

type DirectoryTaxonomyGroup struct {
	EditorialLabel
	Terms []EditorialLabel `json:"terms"`
}

func (s *Service) GameDirectory(ctx context.Context, market ChannelMarket, c ChannelCriteria) (GameDirectoryPage, error) {
	c.ContentMode = database.PublicMode(ctx)
	if err := c.normalize("directory"); err != nil {
		return GameDirectoryPage{}, err
	}
	if s.pool == nil {
		return GameDirectoryPage{}, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	q := database.PublicQueries(ctx, s.pool)
	if !c.recentDirectory() {
		tx, queries, err := s.channelRead(ctx)
		if err != nil {
			return GameDirectoryPage{}, err
		}
		defer tx.Rollback(context.Background())
		q = queries
	}
	choices, err := q.DirectoryGameTaxonomy(ctx, c.Locale)
	if err != nil {
		return GameDirectoryPage{}, classify(err)
	}
	taxonomy := make([]DirectoryTaxonomyGroup, 0, 10)
	domains := make(map[string]string, len(choices))
	var genres []EditorialLabel
	for _, choice := range choices {
		if len(taxonomy) == 0 || taxonomy[len(taxonomy)-1].Code != choice.Domain {
			taxonomy = append(taxonomy, DirectoryTaxonomyGroup{EditorialLabel: EditorialLabel{Code: choice.Domain, Name: choice.DomainName}})
		}
		group := &taxonomy[len(taxonomy)-1]
		group.Terms = append(group.Terms, EditorialLabel{Code: choice.Code, Name: choice.Name})
		domains[choice.Code] = choice.Domain
		if choice.Domain == "genre" {
			genres = group.Terms
		}
	}
	for _, code := range c.Genres {
		if domains[code] != "genre" {
			return GameDirectoryPage{}, ErrInvalid
		}
	}
	c.Terms = append(c.Terms, c.Genres...)
	if c.Tag != "" {
		c.Terms = append(c.Terms, c.Tag)
	}
	if err := NormalizeTagSets(92, func(code string) bool { return domains[code] != "" }, &c.Terms, &c.TagsAll, &c.TagsExclude); err != nil {
		return GameDirectoryPage{}, err
	}
	c.Genres, c.Tag = nil, ""
	items, err := s.channelCards(ctx, q, market, c, "directory", nil, "", 0)
	return GameDirectoryPage{ChannelPage: items, GenreOptions: genres, Taxonomy: taxonomy}, err
}

func (c ChannelCriteria) recentDirectory() bool {
	return c.Sort == "added_desc" && len(c.Genres) == 0 && c.Tag == "" && c.Store == "" && c.System == "" && c.Phase == "" && c.Price == "" && c.Keyword == "" && c.Rating == "" && len(c.Terms)+len(c.TagsAll)+len(c.TagsExclude) == 0 && len(c.Languages) == 0 &&
		c.MinPrice == nil && c.MaxPrice == nil && c.ReleasedFrom == "" && c.ReleasedTo == "" && c.PlayableFrom == "" && c.PlayableTo == "" && c.PlannedFrom == "" && c.PlannedTo == ""
}

func (s *Service) channelRead(ctx context.Context) (pgx.Tx, *dbgen.Queries, error) {
	tx, err := database.BeginPublicRead(ctx, s.pool)
	if err != nil {
		return nil, nil, ErrUnavailable
	}
	q := dbgen.New(tx)
	// PostgreSQL otherwise JIT-compiles long branches in generic plans even
	// for tiny indexed pages. Limit the setting to this read transaction.
	if err := q.DisableGameChannelJIT(ctx); err != nil {
		_ = tx.Rollback(context.Background())
		return nil, nil, ErrUnavailable
	}
	return tx, q, nil
}

func (s *Service) channelCards(ctx context.Context, q *dbgen.Queries, market ChannelMarket, c ChannelCriteria, kind string, id *uuid.UUID, identity string, revision int64) (ChannelPage[GameCard], error) {
	pos, err := newChannelCursor(c, market, kind, identity, revision)
	if err != nil {
		return ChannelPage[GameCard]{}, err
	}
	country, _, egress := market.scope()
	if c.Market != "" {
		market.Regions = []string{c.Market}
	}
	comparison := c.Price != "" || c.MinPrice != nil || c.MaxPrice != nil || slices.Contains([]string{"price_asc", "price_desc", "discount_desc"}, c.Sort)
	if comparison {
		country = market.stores()[0]
	}
	currency := SteamCurrency(country)
	rows, err := readChannelRows(ctx, q, c, kind, id, pos, country, currency, egress)
	if err != nil {
		return ChannelPage[GameCard]{}, classify(err)
	}
	result := ChannelPage[GameCard]{Items: make([]GameCard, 0, min(int(c.Limit), len(rows)))}
	if len(rows) > 0 {
		result.Total = &rows[0].Total
	}
	if kind == "members" && c.Sort == "timeline" {
		result.asOfDate = channelTime(pos.AsOf).Time.Format(time.DateOnly)
		// Release facts can change independently of the collection configuration.
		if pos.ID != "" && pos.Snapshot != rows[0].Snapshot {
			return ChannelPage[GameCard]{}, ErrInvalid
		}
		pos.Snapshot = rows[0].Snapshot
	}
	if len(rows) == 1 && rows[0].PublicID == "" {
		return result, nil
	}
	if len(rows) > int(c.Limit) {
		rows = rows[:c.Limit]
		last := rows[len(rows)-1]
		pos.ID, pos.Bucket, pos.Ordering, pos.Name = last.PublicID, last.EBucket, last.EOrdering, last.ENameKey
		result.After = pos.encode()
	}
	for _, row := range rows {
		card, err := s.decodeGameCard(row.Card)
		if err != nil {
			return ChannelPage[GameCard]{}, err
		}
		if card.Price != nil {
			maincache.LimitExpiry(ctx, card.Price.ConfirmedAt.Add(48*time.Hour))
		}
		result.Items = append(result.Items, card)
	}
	if !comparison {
		cards := make([]*GameCard, len(result.Items))
		for i := range result.Items {
			cards[i] = &result.Items[i]
		}
		if err := market.referencePrices(ctx, q, c.Locale, channelTime(pos.AsOf).Time, cards); err != nil {
			return ChannelPage[GameCard]{}, err
		}
	}
	return result, nil
}

func readChannelRows(ctx context.Context, q *dbgen.Queries, c ChannelCriteria, kind string, id *uuid.UUID, pos channelCursor, country, currency, egress string) ([]dbgen.GameChannelCardsRow, error) {
	if kind == "directory" && c.recentDirectory() {
		language := "en"
		if c.Locale == "zh" {
			language = "zh-cn"
		}
		stream, err := q.RecentGameChannelCards(ctx, dbgen.RecentGameChannelCardsParams{
			Language: language, Country: country, Egress: egress,
			AsOf: channelTime(pos.AsOf), HasAfter: pos.ID != "", AfterBucket: pos.Bucket, AfterTime: channelTime(-pos.Ordering),
			AfterID: pos.ID, TakeRows: c.Limit + 1,
		})
		if err != nil {
			return nil, err
		}
		rows := make([]dbgen.GameChannelCardsRow, 0, len(stream))
		for _, row := range stream {
			rows = append(rows, dbgen.GameChannelCardsRow(row))
		}
		return rows, nil
	}
	from, _ := directoryDate(c.ReleasedFrom)
	to, _ := directoryDate(c.ReleasedTo)
	playableFrom, _ := directoryDate(c.PlayableFrom)
	playableTo, _ := directoryDate(c.PlayableTo)
	plannedFrom, _ := directoryDate(c.PlannedFrom)
	plannedTo, _ := directoryDate(c.PlannedTo)
	return q.GameChannelCards(ctx, dbgen.GameChannelCardsParams{
		Locale: c.Locale, Country: country, Currency: currency, Egress: egress, ViewKind: kind, SortKey: c.Sort,
		StoreFilters: directoryCodes(c.Store), SystemFilters: directoryCodes(c.System), PhaseFilter: c.Phase, PriceFilter: c.Price, Keyword: c.Keyword,
		LanguageFilters: append([]string{}, c.Languages...), TaxonomyFilters: append([]string{}, c.Terms...), Rating: c.Rating, TagsAll: append([]string{}, c.TagsAll...), TagsExclude: append([]string{}, c.TagsExclude...),
		MinPrice: priceBound(c.MinPrice), MaxPrice: priceBound(c.MaxPrice), ReleasedFrom: from, ReleasedTo: to,
		PlayableFrom: playableFrom, PlayableTo: playableTo, PlannedFrom: plannedFrom, PlannedTo: plannedTo,
		CollectionID: id, AsOf: channelTime(pos.AsOf), HasAfter: pos.ID != "", AfterBucket: pos.Bucket,
		AfterOrdering: pos.Ordering, AfterName: pos.Name, AfterID: pos.ID, TakeRows: c.Limit + 1,
	})
}

func (s *Service) decodeGameCard(raw []byte) (GameCard, error) {
	var card GameCard
	if json.Unmarshal(raw, &card) != nil || !s.validGameCard(&card.GameCardSummary) {
		return GameCard{}, ErrUnavailable
	}
	card.Portrait, card.Background = s.validPublicCover(card.Portrait), s.validPublicCover(card.Background)
	return card, nil
}

func (s *Service) validGameCard(c *GameCardSummary) bool {
	c.Cover = s.validPublicCover(c.Cover)
	return ValidPublicID(c.PublicID) && len(c.Localizations) > 0 && c.EditorialTags != nil
}

// SteamMediaURL applies the same allowlist to durable metadata writes and public reads.
func SteamMediaURL(raw string) string {
	if len(raw) > 512 || strings.ContainsAny(raw, "<>\\") || strings.ContainsFunc(raw, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }) {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || u.Scheme != "https" || u.Host != u.Hostname() || u.Path == "" || u.Path == "/" ||
		strings.ContainsAny(u.Path, "\\<>") || strings.ContainsFunc(u.Path, unicode.IsControl) {
		return ""
	}
	host := u.Hostname()
	if !strings.HasSuffix(host, ".steamstatic.com") && !strings.HasSuffix(host, ".steamcontent.com") &&
		host != "steamcdn-a.akamaihd.net" && host != "steamuserimages-a.akamaihd.net" {
		return ""
	}
	u.RawQuery, u.Fragment, u.RawFragment, u.ForceQuery = "", "", "", false
	return u.String()
}

func (s *Service) GameHome(ctx context.Context, market ChannelMarket, locale string) (GameChannel, error) {
	if locale != "zh" && locale != "en" {
		return GameChannel{}, ErrInvalid
	}
	if s.pool == nil {
		return GameChannel{}, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return GameChannel{}, ErrUnavailable
	}
	defer tx.Rollback(context.Background())
	result, err := s.ReadDiscovery(ctx, q, market, locale, nil)
	if err != nil {
		return GameChannel{}, err
	}
	return result, classify(tx.Commit(ctx))
}

// ReadDiscovery uses the caller's snapshot. A non-nil pick list selects the
// homepage lanes, including when the editor has cleared every pick.
func (s *Service) ReadDiscovery(ctx context.Context, q *dbgen.Queries, market ChannelMarket, locale string, picks []string) (GameChannel, error) {
	homepage := picks != nil
	country, _, egress := market.scope()
	store := market.stores()[0]
	rows, err := q.GameChannelHome(ctx, dbgen.GameChannelHomeParams{Locale: locale, Country: country, Store: store, Currency: SteamCurrency(store), Egress: egress, Homepage: homepage, FeaturedIds: picks})
	if err != nil {
		return GameChannel{}, classify(err)
	}
	result := GameChannel{Recent: []GameCard{}, Upcoming: []GameCard{}, Released: []GameCard{}, Offers: []GameCard{}, Free: []GameCard{}, Trending: []GameCard{},
		Collections: []CollectionSummary{}, News: []ChannelNews{}, Genres: []EditorialLabel{}}
	if homepage {
		result.Featured = []GameCard{}
		result.Recent, result.Collections = nil, nil
	}
	lanes := map[string]*[]GameCard{"featured": &result.Featured, "recent": &result.Recent, "upcoming": &result.Upcoming, "released": &result.Released, "offers": &result.Offers, "free": &result.Free, "trending": &result.Trending}
	for _, r := range rows {
		card, err := s.decodeGameCard(r.Payload)
		if err != nil {
			return GameChannel{}, err
		}
		if card.Price != nil {
			maincache.LimitExpiry(ctx, card.Price.ConfirmedAt.Add(48*time.Hour))
		}
		if homepage {
			// Only release lanes render dates on the homepage.
			card.Localizations = homepageNames(card.Localizations, locale)
			if r.Kind != "upcoming" && r.Kind != "released" {
				card.Release = nil
			}
			if card.Cover != nil && card.Cover.Thumbnail != "" {
				card.Cover.Full = ""
			}
		}
		if lane := lanes[r.Kind]; lane != nil {
			*lane = append(*lane, card)
		}
	}
	var cards []*GameCard
	priced := [][]GameCard{result.Featured, result.Released}
	if !homepage {
		priced = append(priced, result.Recent, result.Upcoming, result.Trending)
	}
	for _, lane := range priced {
		for i := range lane {
			cards = append(cards, &lane[i])
		}
	}
	if err := market.referencePrices(ctx, q, locale, time.Now(), cards); err != nil {
		return GameChannel{}, err
	}
	genres, err := readPublicGameOverviewEditorial(ctx, q, locale)
	if err != nil {
		return GameChannel{}, classify(err)
	}
	result.Genres = genres
	if !homepage {
		collections, err := q.FeaturedGameCollections(ctx)
		if err != nil {
			return GameChannel{}, classify(err)
		}
		for _, r := range collections {
			if !r.HasMembers {
				continue
			}
			item, err := collectionSummary(r.PublicID, r.Slug, r.Localizations, r.FirstPublishedAt)
			if err != nil {
				return GameChannel{}, err
			}
			result.Collections = append(result.Collections, item)
			if len(result.Collections) == 4 {
				break
			}
		}
	}
	news, err := q.GameChannelNews(ctx, locale)
	if err != nil {
		return GameChannel{}, classify(err)
	}
	for _, r := range news {
		sourceURL := officialStoryURL(r.Url, r.ExternalKey)
		if sourceURL == "" {
			continue
		}
		item := ChannelNews{PublicID: r.PublicID, Slug: r.Slug, AppID: r.ExternalKey, GID: r.Gid, PublishedAt: r.PublishedAt.Time, ObservationID: r.ObservationID, ArticleID: r.ArticleID.String()}
		item.Title, item.URL, item.Author = r.Title, sourceURL, r.Author
		item.CoverURL = publicMediaURL(r.CoverUrl, "")
		if json.Unmarshal(r.Localizations, &item.Localizations) != nil || (len(r.GameCover) != 0 && json.Unmarshal(r.GameCover, &item.GameCover) != nil) {
			return GameChannel{}, ErrUnavailable
		}
		item.GameCover = s.validPublicCover(item.GameCover)
		if homepage {
			item.Localizations = homepageNames(item.Localizations, locale)
		}
		result.News = append(result.News, item)
		if !homepage && len(result.News) == 4 {
			break
		}
	}
	return result, nil
}

func homepageNames(texts []Localization, locale string) []Localization {
	for i := range texts {
		texts[i].Summary = ""
		if texts[i].Locale == locale {
			return texts[i : i+1]
		}
	}
	return texts
}

func (s *Service) PromotedGame(ctx context.Context, market ChannelMarket, locale, id string, requireEligible bool) (GameCard, error) {
	country, _, egress := market.scope()
	rows, err := database.PublicQueries(ctx, s.pool).PromotedGameCards(ctx, dbgen.PromotedGameCardsParams{PublicIds: []string{id}, Locale: locale, Language: steamLocale(locale), Country: country, Egress: egress, RequireEligible: requireEligible})
	if err != nil {
		return GameCard{}, classify(err)
	}
	if len(rows) == 0 {
		return GameCard{}, ErrNotFound
	}
	return s.decodeGameCard(rows[0].Card)
}
