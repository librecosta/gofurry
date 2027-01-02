package navigation

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	json "encoding/json/v2"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

const Algorithm = 1

type Service struct {
	pool         *pgxpool.Pool
	now          func() time.Time
	assets       *storage.Store
	interactions bool
}

func New(pool *pgxpool.Pool) *Service { return &Service{pool: pool, now: time.Now} }

func (s *Service) Presentation(assets *storage.Store, interactions bool) {
	s.assets, s.interactions = assets, interactions
}

type Card struct {
	catalog.Summary
	PrimaryCategory     *string    `json:"primary_category"`
	SecondaryCategories []string   `json:"secondary_categories"`
	Tags                []string   `json:"tags"`
	FirstPublishedAt    *time.Time `json:"first_published_at"`
	HeatQualified       bool       `json:"heat_qualified,omitempty"`
	LogoURL             string     `json:"logo_url,omitempty"`
	CoverURL            string     `json:"cover_url,omitempty"`
	VisitURL            string     `json:"visit_url,omitempty"`
	Rank                int        `json:"rank,omitempty"`
	HeatScore           *int64     `json:"heat_score,omitempty"`
	OperatingStatus     string     `json:"operating_status"`
}

type cardProjection struct {
	Card
	LogoKey    *string `json:"logo_asset_key"`
	CoverKey   *string `json:"cover_asset_key"`
	PrimaryURL *string `json:"visit_url"`
}

func (s *Service) project(p cardProjection) Card {
	card := p.Card
	if p.LogoKey != nil {
		card.LogoURL = s.assets.SiteAssetURL(storage.SiteLogo, *p.LogoKey)
	}
	if p.CoverKey != nil {
		card.CoverURL = s.assets.SiteAssetURL(storage.SiteCover, *p.CoverKey)
	}
	if p.PrimaryURL != nil {
		card.VisitURL = catalog.PublicVisitURL(*p.PrimaryURL)
	}
	return card
}

type Heat struct {
	Status          string     `json:"status"`
	Algorithm       int        `json:"algorithm"`
	WindowStart     string     `json:"window_start,omitempty"`
	WindowEnd       string     `json:"window_end,omitempty"`
	ComputedAt      *time.Time `json:"computed_at,omitempty"`
	AggregateCutoff *time.Time `json:"aggregate_cutoff,omitempty"`
}

type Category struct {
	catalog.NavigationTerm
	Count int64 `json:"count"`
}

type Home struct {
	Version      int                      `json:"version"`
	Featured     []Card                   `json:"featured"`
	Trending     []Card                   `json:"trending"`
	Recent       []Card                   `json:"recent"`
	Categories   []Category               `json:"categories"`
	Random       []Card                   `json:"random"`
	Heat         Heat                     `json:"heat"`
	Interactions bool                     `json:"interactions"`
	Tags         []catalog.NavigationTerm `json:"tag_registry"`
}

const DirectoryPageSize = 48

type Filters struct {
	Keyword, Sort, Locale, OperatingStatus string
	Rating                                 string   `json:",omitzero"`
	TagsAll, TagsExclude                   []string `json:",omitempty"`
	Categories, Tags, Languages            []string
	PageSize                               int32
}

type Directory struct {
	Version       int                      `json:"version"`
	Items         []Card                   `json:"items"`
	Total         int64                    `json:"total"`
	Next          string                   `json:"next,omitempty"`
	Sort          string                   `json:"sort"`
	EffectiveSort string                   `json:"effective_sort"`
	Heat          Heat                     `json:"heat"`
	Tags          []catalog.NavigationTerm `json:"tag_registry"`
	Interactions  bool                     `json:"interactions"`
}

type SearchSite struct {
	PublicID        string  `json:"public_id"`
	Slug            string  `json:"slug"`
	PrimaryCategory *string `json:"primary_category"`
	Name            string  `json:"name"`
	Locale          string  `json:"locale"`
	LogoURL         string  `json:"logo_url,omitempty"`
	OperatingStatus string  `json:"operating_status"`
}

type position struct {
	Filter     string `json:"f"`
	Generation int64  `json:"g"`
	ID         string `json:"id"`
}

func cleanCodes(values []string, maximum int, valid func(string) bool) ([]string, bool) {
	if len(values) > maximum {
		return nil, false
	}
	out := append([]string{}, values...)
	slices.Sort(out)
	for i, value := range out {
		if !valid(value) || (i > 0 && value == out[i-1]) {
			return nil, false
		}
	}
	return out, true
}

func normalize(f Filters) (Filters, error) {
	var valid bool
	f.Keyword = strings.TrimSpace(f.Keyword)
	if !utf8.ValidString(f.Keyword) || len(f.Keyword) > 2048 || strings.ContainsFunc(f.Keyword, unicode.IsControl) {
		return f, catalog.ErrInvalid
	}
	if utf8.RuneCountInString(f.Keyword) > 80 {
		if urls, _, _ := catalog.SiteSearchAddress(f.Keyword); len(urls) == 0 {
			return f, catalog.ErrInvalid
		}
	}
	if f.Locale != "en" && f.Locale != "zh" {
		return f, catalog.ErrInvalid
	}
	if f.OperatingStatus == "" {
		f.OperatingStatus = "available"
	}
	if f.OperatingStatus != "available" && f.OperatingStatus != "all" && !catalog.SiteOperatingStatus(f.OperatingStatus) {
		return f, catalog.ErrInvalid
	}
	if f.Sort == "" {
		f.Sort = "published_desc"
		if f.Keyword != "" {
			f.Sort = "relevance"
		}
	}
	if !slices.Contains([]string{"relevance", "published_desc", "heat_7d", "name_asc"}, f.Sort) || f.Sort == "relevance" && f.Keyword == "" {
		return f, catalog.ErrInvalid
	}
	if f.PageSize == 0 {
		f.PageSize = DirectoryPageSize
	}
	if f.PageSize < 1 || f.PageSize > DirectoryPageSize {
		return f, catalog.ErrInvalid
	}
	if f.Categories, valid = cleanCodes(f.Categories, 8, catalog.NavigationCategory); !valid {
		return f, catalog.ErrInvalid
	}
	if catalog.NormalizeTagSets(len(catalog.NavigationTags()), catalog.NavigationTag, &f.Tags, &f.TagsAll, &f.TagsExclude) != nil {
		return f, catalog.ErrInvalid
	}
	langs, err := catalog.SiteLanguages(f.Languages)
	if err != nil {
		return f, err
	}
	f.Languages = append([]string{}, langs...)
	slices.Sort(f.Languages)
	return f, nil
}

func keywordTags(keyword string) []string {
	matching := []string{}
	word := strings.ToLower(keyword)
	if word != "" {
		for _, tag := range catalog.NavigationTags() {
			if strings.Contains(tag.Code, word) || strings.Contains(strings.ToLower(tag.EN), word) || strings.Contains(tag.ZH, word) {
				matching = append(matching, tag.Code)
			}
		}
	}
	return matching
}

func pgDay(t time.Time) pgtype.Date { return pgtype.Date{Time: t.UTC(), Valid: true} }

func heatState(ctx context.Context, q *dbgen.Queries, now time.Time) (Heat, error) {
	out := Heat{Status: "cold", Algorithm: Algorithm}
	h, err := q.NavigationHeatState(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return out, err
	}
	end, computed, cutoff := h.WindowEnd.Time.UTC(), h.ComputedAt.Time.UTC(), h.AggregateCutoff.Time.UTC()
	out.Status = "stale"
	if h.Algorithm == Algorithm && end.Format(time.DateOnly) == now.Format(time.DateOnly) &&
		!computed.After(now) && now.Sub(computed) <= 2*time.Hour {
		out.Status = "ready"
	}
	out.WindowStart, out.WindowEnd = end.AddDate(0, 0, -6).Format(time.DateOnly), end.Format(time.DateOnly)
	out.ComputedAt, out.AggregateCutoff = &computed, &cutoff
	return out, nil
}

func read[T any](ctx context.Context, pool *pgxpool.Pool, fn func(context.Context, *dbgen.Queries) (T, error)) (out T, err error) {
	if pool == nil {
		return out, catalog.ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	err = database.PublicRead(ctx, pool, func(tx pgx.Tx) error {
		var err error
		out, err = fn(ctx, dbgen.New(tx))
		return err
	})
	switch {
	case err == nil, errors.Is(err, catalog.ErrInvalid):
		return out, err
	case errors.Is(err, pgx.ErrNoRows):
		return out, catalog.ErrNotFound
	default:
		return out, catalog.ErrUnavailable
	}
}

// A ready head can become stale without a database write. Include both
// its status and timestamp, even when pagination falls back to publication time.
type heatRevision struct {
	Status   string
	Computed int64
}

func (h Heat) revision() heatRevision {
	v := heatRevision{Status: h.Status}
	if h.ComputedAt != nil {
		v.Computed = h.ComputedAt.UnixMicro()
	}
	return v
}

var errHeatChanged = errors.New("heat changed during directory cache fill")

func (s *Service) Directory(ctx context.Context, filters Filters, cursor string) (Directory, error) {
	if !catalog.ValidDirectoryRating(filters.Rating, database.PublicMode(ctx)) {
		return Directory{}, catalog.ErrInvalid
	}
	f, err := normalize(filters)
	if err != nil {
		return Directory{}, err
	}
	if f.Keyword != "" || cursor != "" || len(f.Tags)+len(f.TagsAll)+len(f.TagsExclude) > 2 || !maincache.Enabled(ctx) {
		return s.directory(ctx, f, cursor)
	}
	ttl := 30 * time.Minute
	params := []any{f, s.interactions}
	var expected heatRevision
	if f.Sort == "heat_7d" {
		ttl = 15 * time.Minute
		head, err := heatState(ctx, database.PublicQueries(ctx, s.pool), s.now().UTC())
		if err != nil {
			return Directory{}, catalog.ErrUnavailable
		}
		expected = head.revision()
		params = append(params, expected)
	}
	policy := maincache.Policy{Scope: maincache.Sites, Name: "directory", TTL: ttl}
	page, err := maincache.Read(ctx, policy, params, func(ctx context.Context) (Directory, error) {
		result, err := s.directory(ctx, f, "")
		// A miss or background refresh may have opened a newer snapshot
		// than the key lookup. Never store or share it under the old key.
		if err == nil && f.Sort == "heat_7d" && result.Heat.revision() != expected {
			return Directory{}, errHeatChanged
		}
		return result, err
	})
	if errors.Is(err, errHeatChanged) {
		return s.directory(ctx, f, "")
	}
	return page, err
}

func (s *Service) directory(ctx context.Context, f Filters, cursor string) (Directory, error) {
	fingerprint, _ := json.Marshal(f, json.Deterministic(true))
	digest := sha256.Sum256(append(fingerprint, database.PublicMode(ctx)...))
	key := hex.EncodeToString(digest[:16])
	var after position
	if cursor != "" {
		if len(cursor) > 200 {
			return Directory{}, catalog.ErrInvalid
		}
		raw, err := base64.RawURLEncoding.DecodeString(cursor)
		if err != nil || json.Unmarshal(raw, &after, json.RejectUnknownMembers(true)) != nil ||
			after.Filter != key || !catalog.ValidPublicID(after.ID) {
			return Directory{}, catalog.ErrInvalid
		}
	}
	return read(ctx, s.pool, func(ctx context.Context, q *dbgen.Queries) (Directory, error) {
		h, err := heatState(ctx, q, s.now().UTC())
		result := Directory{Version: catalog.NavigationVersion, Sort: f.Sort, EffectiveSort: f.Sort, Heat: h,
			Tags: catalog.NavigationTags(), Items: []Card{}, Interactions: s.interactions}
		if err != nil {
			return result, err
		}
		generation := int64(0)
		if f.Sort == "heat_7d" {
			if h.Status == "ready" {
				generation = h.revision().Computed
			} else {
				result.EffectiveSort = "published_desc"
			}
		}
		if cursor != "" && after.Generation != generation {
			return result, catalog.ErrInvalid
		}
		urls, origins, host := catalog.SiteSearchAddress(f.Keyword)
		row, err := q.NavigationDirectory(ctx, dbgen.NavigationDirectoryParams{Keyword: f.Keyword, OrderBy: result.EffectiveSort,
			ExactUrls: urls, ExactOrigins: origins, Hostname: host, Languages: f.Languages,
			SearchTags: keywordTags(f.Keyword), Locale: f.Locale, UseHeat: generation != 0, Categories: f.Categories, Tags: f.Tags, Rating: f.Rating, TagsAll: f.TagsAll, TagsExclude: f.TagsExclude,
			AfterID: after.ID, PageSize: f.PageSize + 1, OperatingStatus: f.OperatingStatus})
		if err != nil {
			return result, err
		}
		if !row.CursorValid {
			return result, catalog.ErrInvalid
		}
		var items []cardProjection
		if err := json.Unmarshal(row.Items, &items); err != nil {
			return result, err
		}
		result.Total = row.Total
		if len(items) > int(f.PageSize) {
			items = items[:f.PageSize]
			last := items[len(items)-1]
			raw, _ := json.Marshal(position{key, generation, last.PublicID})
			result.Next = base64.RawURLEncoding.EncodeToString(raw)
		}
		for _, item := range items {
			result.Items = append(result.Items, s.project(item))
		}
		return result, nil
	})
}

func (s *Service) Search(ctx context.Context, keyword, locale string, limit int32) ([]SearchSite, error) {
	f, err := normalize(Filters{Keyword: keyword, Locale: locale, PageSize: limit})
	if err != nil || f.Keyword == "" || limit < 1 || limit > 12 {
		return nil, catalog.ErrInvalid
	}
	if s.pool == nil {
		return nil, catalog.ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	urls, origins, host := catalog.SiteSearchAddress(f.Keyword)
	rows, err := database.PublicQueries(ctx, s.pool).NavigationSearch(ctx, dbgen.NavigationSearchParams{
		ExactUrls: urls, ExactOrigins: origins, Hostname: host,
		Keyword: f.Keyword, SearchTags: keywordTags(f.Keyword), Locale: f.Locale, PageSize: limit,
	})
	if err != nil {
		return nil, catalog.ErrUnavailable
	}
	items := make([]SearchSite, 0, len(rows))
	for _, row := range rows {
		item := SearchSite{PublicID: row.PublicID, Slug: row.Slug, Name: row.Name, Locale: row.Locale,
			OperatingStatus: row.OperatingStatus, LogoURL: s.assets.SiteAssetURL(storage.SiteLogo, row.LogoAssetKey.String)}
		if row.PrimaryCategory.Valid {
			item.PrimaryCategory = &row.PrimaryCategory.String
		}
		items = append(items, item)
	}
	return items, nil
}

func (s *Service) Home(ctx context.Context) (Home, error) {
	out, err := maincache.Read(ctx, maincache.Policy{Scope: maincache.Sites, Name: "discovery-v2", TTL: 15 * time.Minute}, s.interactions, s.home)
	if err != nil {
		return Home{}, err
	}
	avoid := []string{}
	for _, section := range [][]Card{out.Featured, out.Trending, out.Recent} {
		for _, card := range section {
			avoid = append(avoid, card.PublicID)
		}
	}
	out.Random, err = read(ctx, s.pool, func(ctx context.Context, q *dbgen.Queries) ([]Card, error) {
		return s.randomSites(ctx, q, []string{}, avoid, 6)
	})
	return out, err
}
func (s *Service) home(ctx context.Context) (Home, error) {
	now := s.now().UTC()
	return read(ctx, s.pool, func(ctx context.Context, q *dbgen.Queries) (Home, error) {
		out := Home{Version: 2, Featured: []Card{}, Trending: []Card{}, Recent: []Card{}, Interactions: s.interactions, Tags: catalog.NavigationTags()}
		var err error
		out.Heat, err = heatState(ctx, q, now)
		if err != nil {
			return out, err
		}
		rows, err := q.NavigationHome(ctx, dbgen.NavigationHomeParams{UseHeat: out.Heat.Status == "ready"})
		if err != nil {
			return out, err
		}
		for _, row := range rows {
			var projection cardProjection
			if err := json.Unmarshal(row.Item, &projection); err != nil {
				return out, err
			}
			card := s.project(projection)
			switch row.Section {
			case "featured":
				out.Featured = append(out.Featured, card)
			case "trending":
				out.Trending = append(out.Trending, card)
			case "recent":
				out.Recent = append(out.Recent, card)
			}
		}
		totals, err := q.NavigationCategoryCounts(ctx)
		if err != nil {
			return out, err
		}
		counts := make(map[string]int64, len(totals))
		for _, value := range totals {
			counts[value.Code] = value.Count
		}
		for _, category := range catalog.NavigationCategories() {
			out.Categories = append(out.Categories, Category{category, counts[category.Code]})
		}
		return out, nil
	})
}

type Stats struct {
	WindowStart         string `json:"window_start"`
	WindowEnd           string `json:"window_end"`
	HeatScore           *int64 `json:"heat_score,omitempty"`
	DetailViews         *int64 `json:"detail_views,omitempty"`
	OutboundClicks      *int64 `json:"outbound_clicks,omitempty"`
	TotalDetailViews    *int64 `json:"total_detail_views,omitempty"`
	TotalOutboundClicks *int64 `json:"total_outbound_clicks,omitempty"`
}

type RandomBatch struct {
	Items []Card `json:"items"`
}

func (s *Service) Random(ctx context.Context, previous, avoid []string) (RandomBatch, error) {
	if !validRandomIDs(previous, 6) || !validRandomIDs(avoid, 20) {
		return RandomBatch{}, catalog.ErrInvalid
	}
	return read(ctx, s.pool, func(ctx context.Context, q *dbgen.Queries) (RandomBatch, error) {
		sites, err := s.randomSites(ctx, q, previous, avoid, 6)
		return RandomBatch{Items: sites}, err
	})
}

func validRandomIDs(ids []string, max int) bool {
	return len(ids) <= max && !slices.ContainsFunc(ids, func(id string) bool { return !catalog.ValidPublicID(id) })
}

func (s *Service) randomSites(ctx context.Context, q *dbgen.Queries, previous, avoid []string, size int32) ([]Card, error) {
	rows, err := q.NavigationRandom(ctx, dbgen.NavigationRandomParams{PreviousIds: previous, AvoidIds: avoid, BatchSize: size})
	if err != nil {
		return nil, err
	}
	out := make([]Card, 0, len(rows))
	for _, row := range rows {
		var item cardProjection
		if err := json.Unmarshal(row, &item); err != nil {
			return nil, err
		}
		out = append(out, s.project(item))
	}
	return out, nil
}

func (s *Service) readRelated(ctx context.Context, q *dbgen.Queries, params dbgen.NavigationRelatedParams) ([]Card, error) {
	raw, err := q.NavigationRelated(ctx, params)
	if err != nil {
		return nil, err
	}
	var cards []cardProjection
	if err = json.Unmarshal(raw, &cards); err != nil {
		return nil, err
	}
	out := make([]Card, 0, len(cards))
	for _, item := range cards {
		out = append(out, s.project(item))
	}
	return out, nil
}

func (s *Service) readStats(ctx context.Context, q *dbgen.Queries, id uuid.UUID, now time.Time, useHeat bool) (Stats, error) {
	out := Stats{WindowStart: now.AddDate(0, 0, -6).Format(time.DateOnly), WindowEnd: now.Format(time.DateOnly)}
	counts, err := q.NavigationStats(ctx, dbgen.NavigationStatsParams{SiteID: id, UtcDay: pgDay(now), UseHeat: useHeat})
	if err != nil {
		return Stats{}, err
	}
	if s.interactions || counts.HasHistory {
		out.TotalDetailViews, out.TotalOutboundClicks = &counts.TotalDetailViews, &counts.TotalOutboundClicks
		out.DetailViews, out.OutboundClicks = &counts.DetailViews, &counts.OutboundClicks
	}
	if counts.HasHeat {
		out.HeatScore = &counts.HeatScore
	}
	return out, nil
}
