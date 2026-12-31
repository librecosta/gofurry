package catalog

import (
	"context"
	json "encoding/json/v2"
	"slices"
	"strconv"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

type GameStatistics struct {
	DetailViews         int64  `json:"detail_views"`
	OutboundClicks      int64  `json:"outbound_clicks"`
	TotalDetailViews    int64  `json:"total_detail_views"`
	TotalOutboundClicks int64  `json:"total_outbound_clicks"`
	HeatScore           *int64 `json:"heat_score,omitempty"`
	WindowStart         string `json:"window_start"`
	WindowEnd           string `json:"window_end"`
}

func (s *Service) WithGameInteractions(enabled bool) *Service {
	s.gameInteractions = enabled
	return s
}

func (s *Service) RandomGame(ctx context.Context, market ChannelMarket, locale, exclude string) (GameCard, error) {
	if locale != "en" && locale != "zh" || exclude != "" && !ValidPublicID(exclude) {
		return GameCard{}, ErrInvalid
	}
	if s.pool == nil {
		return GameCard{}, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	country, _, egress := market.scope()
	raw, err := database.PublicQueries(ctx, s.pool).RandomPublicGame(ctx, dbgen.RandomPublicGameParams{
		Locale: locale, Language: steamLocale(locale), Country: country, Egress: egress, ExcludeID: exclude,
	})
	if err != nil {
		return GameCard{}, classify(err)
	}
	game, err := s.decodeGameCard(raw)
	if err == nil {
		err = s.ReferencePrices(ctx, market, locale, []*GameCard{&game})
	}
	return game, err
}

type GameRankingFilter struct {
	Locale, Sort, Market, After string
	Limit                       int32
	Budget                      int64
}

func (f *GameRankingFilter) normalize() error {
	if f.Limit == 0 {
		f.Limit = 60
	}
	if f.Limit < 1 || f.Limit > 100 || f.Locale != "en" && f.Locale != "zh" {
		return ErrInvalid
	}
	return nil
}

func (f GameRankingFilter) cursor(ctx context.Context, market ChannelMarket, kind string) (channelCursor, error) {
	return newChannelCursor(ChannelCriteria{
		Locale: f.Locale, After: f.After, Sort: f.Sort, Market: f.Market, Limit: f.Limit, ContentMode: database.PublicMode(ctx),
	}, market, kind, strconv.FormatInt(f.Budget, 10), 0)
}

type PlayerRanking struct {
	ChannelPage[PlayerRank]
	Sort        string `json:"sort"`
	WindowStart string `json:"window_start"`
	WindowEnd   string `json:"window_end"`
}

type PlayerRank struct {
	RelatedGame
	Platform   string    `json:"platform"`
	AppID      string    `json:"app_id"`
	Latest     *int64    `json:"latest,omitempty"`
	ObservedAt time.Time `json:"latest_observed_at"`
	PeakDay    *int64    `json:"observed_peak_24h,omitempty"`
	Peak       int64     `json:"observed_peak_30d"`
	Average    float64   `json:"observed_average_30d"`
	Samples    int32     `json:"samples_30d"`
}

func (s *Service) PlayerRankings(ctx context.Context, market ChannelMarket, f GameRankingFilter) (PlayerRanking, error) {
	if f.Sort == "" {
		f.Sort = "latest"
	}
	if err := f.normalize(); err != nil || !slices.Contains([]string{"latest", "peak_24h", "peak_30d", "average_30d"}, f.Sort) {
		return PlayerRanking{}, ErrInvalid
	}
	if s.pool == nil {
		return PlayerRanking{}, ErrUnavailable
	}
	pos, err := f.cursor(ctx, market, "player_rankings")
	if err != nil {
		return PlayerRanking{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return PlayerRanking{}, err
	}
	defer tx.Rollback(ctx)
	at := channelTime(pos.AsOf)
	_, _, egress := market.scope()
	rows, err := q.GamePlayerRankings(ctx, dbgen.GamePlayerRankingsParams{
		Locale: f.Locale, RankBy: f.Sort, Egress: egress, AsOf: at, AfterID: pos.ID, AfterOrdering: pos.Ordering, TakeRows: f.Limit + 1,
	})
	if err != nil {
		return PlayerRanking{}, classify(err)
	}
	// Cached comparisons must not carry yesterday's UTC sample window forward.
	maincache.LimitExpiry(ctx, at.Time.UTC().Truncate(24*time.Hour).Add(24*time.Hour))
	out := PlayerRanking{Sort: f.Sort, WindowStart: at.Time.AddDate(0, 0, -29).Format(time.DateOnly), WindowEnd: at.Time.Format(time.DateOnly)}
	out.Items = make([]PlayerRank, 0, min(len(rows), int(f.Limit)))
	if len(rows) > int(f.Limit) {
		rows = rows[:f.Limit]
		last := rows[len(rows)-1]
		pos.ID, pos.Ordering = last.PublicID, last.Ordering
		out.After = pos.encode()
	}
	for _, row := range rows {
		game, err := s.rankingGame(row.PublicID, row.Slug, row.Localizations, row.Cover)
		if err != nil {
			return PlayerRanking{}, err
		}
		item := PlayerRank{RelatedGame: game, Platform: "steam", AppID: row.ExternalKey, ObservedAt: row.ObservedAt.Time,
			Peak: row.Peak, Average: float64(row.AverageCents) / 100, Samples: row.SampleCount}
		if row.PeakDay >= 0 {
			item.PeakDay = &row.PeakDay
		}
		if at.Time.Sub(row.ObservedAt.Time) <= 48*time.Hour {
			item.Latest = &row.Players
			maincache.LimitExpiry(ctx, row.ObservedAt.Time.Add(48*time.Hour))
		}
		out.Items = append(out.Items, item)
	}
	return out, classify(tx.Commit(ctx))
}

type MarketRanking struct {
	ChannelPage[MarketRank]
	Market        string  `json:"market"`
	Currency      string  `json:"currency"`
	Sort          string  `json:"sort"`
	BudgetOptions []int64 `json:"budget_options"`
	Budget        int64   `json:"budget,omitempty"`
}

type MarketRank struct {
	RelatedGame
	Quote           GameQuote            `json:"quote"`
	ObservedMinimum *ObservedGameMinimum `json:"observed_minimum,omitempty"`
}

type ObservedGameMinimum struct {
	Amount  int64  `json:"amount"`
	From    string `json:"from"`
	Through string `json:"through"`
}

func (s *Service) MarketRankings(ctx context.Context, market ChannelMarket, f GameRankingFilter) (MarketRanking, error) {
	if f.Sort == "" {
		f.Sort = "price"
	}
	if err := f.normalize(); err != nil || !slices.Contains([]string{"price", "discount", "budget"}, f.Sort) {
		return MarketRanking{}, ErrInvalid
	}
	country, currency, egress := market.scope()
	if f.Market != "" {
		country, currency = f.Market, SteamCurrency(f.Market)
	}
	var budgets []int64
	switch currency {
	case "CNY":
		budgets = []int64{1000, 1500, 2000, 2500}
	case "USD", "EUR":
		budgets = []int64{500, 1000, 1500, 2000}
	case "HKD", "BRL":
		budgets = []int64{2000, 4000, 6000, 8000}
	case "TWD":
		budgets = []int64{10000, 20000, 30000, 40000}
	case "JPY":
		budgets = []int64{50000, 100000, 150000, 200000}
	case "RUB":
		budgets = []int64{25000, 50000, 75000, 100000}
	default:
		return MarketRanking{}, ErrInvalid
	}
	if f.Sort == "budget" && f.Budget == 0 {
		f.Budget = budgets[0]
	}
	if f.Sort == "budget" && !slices.Contains(budgets, f.Budget) || f.Sort != "budget" && f.Budget != 0 {
		return MarketRanking{}, ErrInvalid
	}
	if s.pool == nil {
		return MarketRanking{}, ErrUnavailable
	}
	var lower int64
	if index := slices.Index(budgets, f.Budget); index > 0 {
		lower = budgets[index-1]
	}
	f.Market = country
	pos, err := f.cursor(ctx, market, "market_rankings")
	if err != nil {
		return MarketRanking{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return MarketRanking{}, err
	}
	defer tx.Rollback(ctx)
	rows, err := q.GameMarketRankings(ctx, dbgen.GameMarketRankingsParams{
		Locale: f.Locale, Language: steamLocale(f.Locale), RankBy: f.Sort, Country: country, Currency: currency, Egress: egress,
		AsOf: channelTime(pos.AsOf), MinPrice: lower, MaxPrice: f.Budget, AfterID: pos.ID, AfterOrdering: pos.Ordering, TakeRows: f.Limit + 1,
	})
	if err != nil {
		return MarketRanking{}, classify(err)
	}
	out := MarketRanking{Market: country, Currency: currency, Sort: f.Sort, BudgetOptions: budgets, Budget: f.Budget}
	out.Items = make([]MarketRank, 0, min(len(rows), int(f.Limit)))
	if len(rows) > int(f.Limit) {
		rows = rows[:f.Limit]
		last := rows[len(rows)-1]
		pos.ID, pos.Ordering = last.PublicID, last.Ordering
		out.After = pos.encode()
	}
	for _, row := range rows {
		game, err := s.rankingGame(row.PublicID, row.Slug, row.Localizations, row.Cover)
		if err != nil {
			return MarketRanking{}, err
		}
		item := MarketRank{RelatedGame: game}
		if err := json.Unmarshal(row.Price, &item.Quote); err != nil {
			return MarketRanking{}, ErrUnavailable
		}
		maincache.LimitExpiry(ctx, item.Quote.ConfirmedAt.Add(48*time.Hour))
		if row.Minimum >= 0 {
			item.ObservedMinimum = &ObservedGameMinimum{Amount: row.Minimum, From: row.FromDay, Through: row.ThroughDay}
		}
		out.Items = append(out.Items, item)
	}
	return out, classify(tx.Commit(ctx))
}

func (s *Service) rankingGame(id, slug string, localizations, cover []byte) (RelatedGame, error) {
	game, err := summary(id, slug, localizations)
	if err != nil {
		return RelatedGame{}, err
	}
	image, err := s.decodePublicCover(cover)
	return RelatedGame{Summary: game, Cover: image}, err
}
