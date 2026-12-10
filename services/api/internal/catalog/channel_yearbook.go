package catalog

import (
	"context"
	json "encoding/json/v2"
	"slices"
	"time"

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

func (s *Service) GamesYearbook(ctx context.Context, year int32, egress string) (GamesYearbook, error) {
	if s.pool == nil {
		return GamesYearbook{}, ErrUnavailable
	}
	data, err := database.PublicQueries(ctx, s.pool).GamesChannelYearbook(ctx, dbgen.GamesChannelYearbookParams{ReportYear: year, Egress: egress})
	var report GamesYearbook
	err = decodeChannelYearbook(data, err, year, &report, &report.ChannelYearbook)
	return report, err
}

func (s *Service) SitesYearbook(ctx context.Context, year int32) (SitesYearbook, error) {
	if s.pool == nil {
		return SitesYearbook{}, ErrUnavailable
	}
	data, err := database.PublicQueries(ctx, s.pool).SitesChannelYearbook(ctx, year)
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
