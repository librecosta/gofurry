package catalog

import (
	"context"
	json "encoding/json/v2"
	"slices"
	"strings"
	"time"

	"golang.org/x/text/unicode/norm"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

const chartSize = 50

type ChartEntry struct {
	RelatedGame
	Position int64      `json:"position"`
	Peak     *int64     `json:"peak,omitempty"`
	Average  *float64   `json:"average,omitempty"`
	Released string     `json:"released,omitempty"`
	Free     bool       `json:"free,omitempty"`
	Quote    *GameQuote `json:"quote,omitempty"`
	Previous *float64   `json:"previous,omitempty"`
	Recent   *float64   `json:"recent,omitempty"`
	Growth   *float64   `json:"growth,omitempty"`
	Trend    []*float64 `json:"trend,omitempty"`
}

type GameChart struct {
	Items  []ChartEntry `json:"items"`
	Total  int64        `json:"total"`
	AsOf   time.Time    `json:"as_of"`
	Market string       `json:"market,omitempty"`
}

func (s *Service) GameChart(ctx context.Context, market ChannelMarket, locale, kind, query string, page int, at time.Time) (GameChart, error) {
	if !slices.Contains([]string{"players", "discount", "released", "rising"}, kind) || locale != "en" && locale != "zh" || page < 1 || page > 1<<31/chartSize || !validText(query, 0, 100, false) {
		return GameChart{}, ErrInvalid
	}
	if s.pool == nil {
		return GameChart{}, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return GameChart{}, err
	}
	defer tx.Rollback(ctx)
	country, _, egress := market.scope()
	store := market.stores()[0]
	rows, err := q.GameChart(ctx, dbgen.GameChartParams{
		Chart: kind, Locale: locale, Language: steamLocale(locale), Country: country, Egress: egress, Store: store, Currency: SteamCurrency(store),
		AsOf: channelTime(at.UnixMicro()), PageSize: chartSize, SkipRows: int32((page - 1) * chartSize), Keyword: norm.NFKC.String(strings.ToLower(strings.TrimSpace(query))),
	})
	if err != nil {
		return GameChart{}, classify(err)
	}
	maincache.LimitExpiry(ctx, at.UTC().Truncate(24*time.Hour).Add(24*time.Hour))
	out := GameChart{AsOf: at, Items: make([]ChartEntry, 0, len(rows))}
	if kind == "discount" {
		out.Market = store
	}
	var prices []*GameCard
	for _, row := range rows {
		out.Total = row.Total
		if row.Position == 0 {
			continue
		}
		game, err := s.rankingGame(row.PublicID, row.Slug, row.Localizations, row.Cover)
		if err != nil {
			return GameChart{}, err
		}
		item := ChartEntry{RelatedGame: game, Position: row.Position}
		if err = json.Unmarshal(row.Metrics, &item); err != nil {
			return GameChart{}, ErrUnavailable
		}
		if item.Quote != nil {
			maincache.LimitExpiry(ctx, item.Quote.ConfirmedAt.Add(48*time.Hour))
		}
		if kind == "released" {
			prices = append(prices, &GameCard{GameCardSummary: GameCardSummary{Summary: game.Summary}, FreeDistribution: item.Free})
		}
		out.Items = append(out.Items, item)
	}
	if err = market.referencePrices(ctx, q, locale, at, prices); err != nil {
		return GameChart{}, err
	}
	for i, card := range prices {
		out.Items[i].Quote = card.Price
		out.Items[i].Free = card.FreeDistribution
	}
	return out, classify(tx.Commit(ctx))
}
