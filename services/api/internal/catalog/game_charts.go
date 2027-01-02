package catalog

import (
	"context"
	"encoding/json/jsontext"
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

// The array ordinal is the original rank, independent of locale, search and page.
// Only the egress region affects player evidence. Public mode and publication
// generation are supplied by maincache, just like the other charts.
type playerBoard struct {
	AsOf time.Time
	Rows jsontext.Value
}

func (s *Service) playerBoard(ctx context.Context, kind, egress string, at time.Time) (playerBoard, error) {
	ttl := maincache.Prices
	if kind == "rising" {
		ttl = 24 * time.Hour
	}
	policy := maincache.Policy{Scope: maincache.Games, Name: "player-board", TTL: ttl}
	key := []string{kind, egress, at.UTC().Format(time.DateOnly)}
	return maincache.Read(ctx, policy, key, func(ctx context.Context) (playerBoard, error) {
		tx, q, err := s.channelRead(ctx)
		if err != nil {
			return playerBoard{}, err
		}
		defer tx.Rollback(context.Background())
		rows, err := q.PlayerChartProjection(ctx, dbgen.PlayerChartProjectionParams{
			Chart: kind, Egress: egress, AsOf: channelTime(at.UnixMicro()),
		})
		if err != nil {
			return playerBoard{}, classify(err)
		}
		maincache.LimitExpiry(ctx, at.UTC().Truncate(24*time.Hour).Add(24*time.Hour))
		// Reserve room for the timestamp and JSON envelope. Do not churn
		// snapshot-specific first pages when the board cannot be stored.
		if len(rows) > maincache.MaxValue-128 {
			rows = []byte("null")
		}
		return playerBoard{at, rows}, classify(tx.Commit(ctx))
	})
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
	_, _, egress := market.scope()
	board := []byte("[]")
	direct := false
	if kind == "players" || kind == "rising" {
		projection, err := s.playerBoard(ctx, kind, egress, at)
		if err != nil {
			return GameChart{}, err
		}
		if string(projection.Rows) == "null" {
			direct = true
		} else {
			at, board = projection.AsOf, projection.Rows
			if page == 1 && query == "" {
				// Sequential reads avoid nested build slots. A refreshed board
				// immediately selects a different localized first page.
				policy := maincache.Policy{Scope: maincache.Games, Name: "player-first", TTL: maincache.Prices}
				return maincache.Read(ctx, policy, []any{kind, egress, locale, at}, func(ctx context.Context) (GameChart, error) {
					return s.chartPage(ctx, market, locale, kind, "", 1, at, board, false)
				})
			}
		}
	}
	return s.chartPage(ctx, market, locale, kind, query, page, at, board, direct)
}

func (s *Service) chartPage(ctx context.Context, market ChannelMarket, locale, kind, query string, page int, at time.Time, board []byte, direct bool) (GameChart, error) {
	country, _, egress := market.scope()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return GameChart{}, err
	}
	defer tx.Rollback(ctx)
	store := market.stores()[0]
	rows, err := q.GameChart(ctx, dbgen.GameChartParams{
		Chart: kind, Board: board, Direct: direct, Locale: locale, Language: steamLocale(locale), Country: country, Egress: egress, Store: store, Currency: SteamCurrency(store),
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
