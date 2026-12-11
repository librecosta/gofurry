package catalog

import (
	"context"
	"encoding/base64"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type ChannelYearbook struct {
	Year    int32           `json:"year"`
	Years   []int32         `json:"years"`
	Cutoff  time.Time       `json:"cutoff"` // Exclusive UTC boundary for timestamped facts.
	Current bool            `json:"current"`
	Months  []YearbookMonth `json:"months"`
}

type YearbookMonth struct {
	Month    int    `json:"month"`
	Added    *int64 `json:"added"`
	Released *int64 `json:"released"` // Null for Sites and future months.
}

type GamesYearbook struct {
	ChannelYearbook
	Metrics struct {
		Released        int64 `json:"released"`
		Added           int64 `json:"added"`
		ChangedGames    int64 `json:"changed_games"`
		OfficialUpdates int64 `json:"official_updates"`
	} `json:"metrics"`
	ReleaseQuarters []struct {
		Quarter int   `json:"quarter"`
		Games   int64 `json:"games"`
	} `json:"release_quarters"`
	YearPrecisionReleases int64            `json:"year_precision_releases"`
	Changes               map[string]int64 `json:"changes"`
	Coverage              struct {
		PlayerGames    int64 `json:"player_games"`
		PlayerGameDays int64 `json:"player_game_days"`
		PriceGames     int64 `json:"price_games"`
		PriceGameDays  int64 `json:"price_game_days"`
	} `json:"coverage"`
}

type SitesYearbook struct {
	ChannelYearbook
	Metrics struct {
		Added               int64 `json:"added"`
		Observed            int64 `json:"observed"`
		OperatingChanges    int64 `json:"operating_changes"`
		TechnicalChanges    int64 `json:"technical_changes"`
		AddressMigrations   int64 `json:"address_migrations"`
		IndividualYearbooks int64 `json:"individual_yearbooks"`
	} `json:"metrics"`
	Coverage struct {
		SiteDays     int64 `json:"site_days"`
		ObservedDays int64 `json:"observed_days"`
		Days         []struct {
			Day   string `json:"day"`
			Sites int64  `json:"sites"`
		} `json:"days"`
	} `json:"coverage"`
}

func (s *Service) GamesYearbook(ctx context.Context, year int32, market ChannelMarket) (GamesYearbook, error) {
	if s.pool == nil {
		return GamesYearbook{}, ErrUnavailable
	}
	_, _, egress := market.scope()
	data, err := database.PublicQueries(ctx, s.pool).GamesChannelYearbook(ctx, dbgen.GamesChannelYearbookParams{ReportYear: year, Egress: egress})
	var report GamesYearbook
	err = decodeChannelYearbook(data, err, year, &report, &report.ChannelYearbook)
	return report, err
}

func (s *Service) SitesYearbook(ctx context.Context, year int32) (SitesYearbook, error) {
	if s.pool == nil {
		return SitesYearbook{}, ErrUnavailable
	}
	data, err := database.PublicQueries(ctx, s.pool).SitesChannelYearbook(ctx, dbgen.SitesChannelYearbookParams{ReportYear: year, LastYear: SiteYearbookEligibleThrough(time.Now())})
	var report SitesYearbook
	err = decodeChannelYearbook(data, err, year, &report, &report.ChannelYearbook)
	return report, err
}

func decodeChannelYearbook(data []byte, err error, year int32, report any, header *ChannelYearbook) error {
	if err != nil {
		return err
	}
	if err = json.Unmarshal(data, report); err != nil {
		return err
	}
	if !slices.Contains(header.Years, year) {
		return ErrNotFound
	}
	header.Year = year
	return nil
}

type ChannelYearbookQuery struct {
	Year                             int32
	Locale, Section, Category, After string
}

type yearbookPosition struct {
	Time time.Time `json:"time"`
	ID   uuid.UUID `json:"id"`
}

type yearbookPage struct {
	Total int64          `json:"total"`
	Games *int64         `json:"games,omitempty"`
	Sites *int64         `json:"sites,omitempty"`
	Items jsontext.Value `json:"items"`
	After string         `json:"after,omitempty"`
}

func yearbookScope(channel string, market ChannelMarket, p ChannelYearbookQuery) string {
	country, _, egress := market.scope()
	scope := strings.Join([]string{country, egress, p.Locale, strconv.Itoa(int(p.Year)), p.Section, p.Category}, "~") + "~"
	if channel == "sites" {
		return channel + "~" + scope
	}
	return scope
}

func decodeYearbookPosition(ctx context.Context, scope, token string) (pgtype.Timestamptz, uuid.UUID, error) {
	after := pgtype.Timestamptz{Valid: true, InfinityModifier: pgtype.Infinity}
	if token == "" {
		return after, uuid.Nil(), nil
	}
	raw, scoped := database.ParsePublicCursor(ctx, token)
	decoded, err := base64.RawURLEncoding.DecodeString(raw)
	position, matches := strings.CutPrefix(string(decoded), scope)
	var parsed yearbookPosition
	if !scoped || !matches || err != nil || json.Unmarshal([]byte(position), &parsed) != nil ||
		parsed.Time.IsZero() || parsed.Time.After(time.Now()) || parsed.ID == uuid.Nil() {
		return pgtype.Timestamptz{}, uuid.Nil(), ErrInvalid
	}
	return pgtype.Timestamptz{Time: parsed.Time, Valid: true}, parsed.ID, nil
}

func decodeYearbookPage(ctx context.Context, scope string, data []byte) (yearbookPage, error) {
	var result struct {
		yearbookPage
		Next *yearbookPosition `json:"next"`
	}
	if err := json.Unmarshal(data, &result); err != nil {
		return yearbookPage{}, err
	}
	if result.Next != nil {
		position, err := json.Marshal(result.Next)
		if err != nil {
			return yearbookPage{}, err
		}
		result.After = database.PublicCursor(ctx, base64.RawURLEncoding.EncodeToString(append([]byte(scope), position...)))
	}
	return result.yearbookPage, nil
}

// SiteYearbookEligibleThrough applies the shared public archive calendar and annual publication schedule.
func SiteYearbookEligibleThrough(now time.Time) int32 {
	now = now.UTC()
	latest := now.Year() - 1
	if now.Before(time.Date(now.Year(), 1, 8, 0, 0, 0, 0, time.UTC)) {
		latest--
	}
	return min(9998, int32(latest))
}
