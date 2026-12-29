package catalog

import (
	"context"
	"encoding/json/v2"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

type GameCalendarQuery struct {
	From, Until  time.Time
	Kind, Locale string
	Overview     bool
}

type GameCalendarItem struct {
	PublicID string       `json:"public_id"`
	Slug     string       `json:"slug"`
	Text     Localization `json:"text"`
	GameTimeline
	Day         string             `json:"day,omitempty"`
	EarlyAccess bool               `json:"early_access"`
	Cover       *PublicGalleryItem `json:"cover,omitempty"`
}

type GameCalendar struct {
	From          string             `json:"from"`
	Until         string             `json:"until"`
	AsOf          time.Time          `json:"as_of"`
	DatedGames    []GameCalendarItem `json:"dated_games"`
	WindowedGames []GameCalendarItem `json:"windowed_games"`
	Events        []GameEvent        `json:"events"`
}

type GameCalendarTBA struct {
	Items []GameCalendarItem `json:"items"`
	Next  string             `json:"next,omitempty"`
}

func readPublicCalendar[T any](ctx context.Context, s *Service, read func(context.Context, *dbgen.Queries) (T, error)) (out T, err error) {
	if s.pool == nil {
		return out, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	err = database.PublicRead(ctx, s.pool, func(tx pgx.Tx) error {
		out, err = read(ctx, dbgen.New(tx))
		return err
	})
	return out, classify(err)
}

func (s *Service) ReadGameCalendar(ctx context.Context, market ChannelMarket, in GameCalendarQuery) (GameCalendar, error) {
	if !in.From.Before(in.Until) || in.Until.After(in.From.AddDate(1, 0, 0)) ||
		!slices.Contains([]string{"all", "games", "events"}, in.Kind) || in.Locale != "en" && in.Locale != "zh" {
		return GameCalendar{}, ErrInvalid
	}
	return readPublicCalendar(ctx, s, func(ctx context.Context, q *dbgen.Queries) (GameCalendar, error) {
		now := time.Now().UTC()
		out := GameCalendar{From: in.From.Format(time.DateOnly), Until: in.Until.Format(time.DateOnly), AsOf: now,
			DatedGames: []GameCalendarItem{}, WindowedGames: []GameCalendarItem{}, Events: []GameEvent{}}
		if in.Kind != "events" {
			country, _, egress := market.scope()
			if err := q.DisableGameChannelJIT(ctx); err != nil {
				return out, err
			}
			rows, err := q.GameCalendarReleases(ctx, dbgen.GameCalendarReleasesParams{Locale: in.Locale,
				Country: country, Egress: egress, Tba: false, Overview: in.Overview, FromDate: eventPGDate(in.From), UntilDate: eventPGDate(in.Until)})
			if err != nil {
				return out, err
			}
			for _, row := range rows {
				item, err := s.gameCalendarItem(row, in.Locale, now, false)
				if err != nil {
					return out, err
				}
				if item.Day != "" {
					out.DatedGames = append(out.DatedGames, item)
				} else {
					out.WindowedGames = append(out.WindowedGames, item)
				}
			}
		}
		if in.Kind != "games" {
			rows, err := q.ListPublicGameEvents(ctx, dbgen.ListPublicGameEventsParams{FromDate: eventPGDate(in.From),
				UntilDate: eventPGDate(in.Until), FromAt: eventPGTime(in.From), UntilAt: eventPGTime(in.Until)})
			if err != nil {
				return out, err
			}
			for _, row := range rows {
				item, err := s.publicGameEvent(ctx, row, in.Locale, now)
				if err != nil {
					return out, err
				}
				out.Events = append(out.Events, item)
			}
		}
		return out, nil
	})
}

func (s *Service) ReadGameCalendarTBA(ctx context.Context, market ChannelMarket, locale, after string) (GameCalendarTBA, error) {
	position, valid := database.ParsePublicCursor(ctx, after)
	if (locale != "en" && locale != "zh") || !valid || position != "" && !ValidPublicID(position) {
		return GameCalendarTBA{}, ErrInvalid
	}
	return readPublicCalendar(ctx, s, func(ctx context.Context, q *dbgen.Queries) (GameCalendarTBA, error) {
		country, _, egress := market.scope()
		if err := q.DisableGameChannelJIT(ctx); err != nil {
			return GameCalendarTBA{}, err
		}
		rows, err := q.GameCalendarReleases(ctx, dbgen.GameCalendarReleasesParams{Locale: locale, Tba: true, Country: country, Egress: egress, AfterID: position})
		out := GameCalendarTBA{Items: make([]GameCalendarItem, 0, min(len(rows), 30))}
		if err != nil {
			return out, err
		}
		if len(rows) > 30 {
			out.Next = database.PublicCursor(ctx, rows[29].PublicID)
			rows = rows[:30]
		}
		for _, row := range rows {
			item, err := s.gameCalendarItem(row, locale, time.Time{}, true)
			if err != nil {
				return out, err
			}
			out.Items = append(out.Items, item)
		}
		return out, nil
	})
}

func (s *Service) ReadPublicGameEvent(ctx context.Context, id, locale string) (GameEvent, error) {
	if !ValidPublicID(id) {
		return GameEvent{}, ErrNotFound
	}
	if locale != "zh" && locale != "en" {
		return GameEvent{}, ErrInvalid
	}
	return readPublicCalendar(ctx, s, func(ctx context.Context, q *dbgen.Queries) (GameEvent, error) {
		row, err := q.ReadPublicGameEvent(ctx, id)
		if err != nil {
			return GameEvent{}, err
		}
		return s.publicGameEvent(ctx, row, locale, time.Now().UTC())
	})
}

func (s *Service) gameCalendarItem(row dbgen.GameCalendarReleasesRow, locale string, now time.Time, tba bool) (GameCalendarItem, error) {
	var text []Localization
	var release GameRelease
	if err := json.Unmarshal(row.Localizations, &text); err != nil {
		return GameCalendarItem{}, err
	}
	if err := json.Unmarshal(row.Release, &release); err != nil {
		return GameCalendarItem{}, err
	}
	cover, err := s.decodePublicCover(row.Cover)
	if err != nil {
		return GameCalendarItem{}, err
	}
	selected := selectEventText(text, locale)
	selected.Summary, selected.Description = "", ""
	out := GameCalendarItem{PublicID: row.PublicID, Slug: row.Slug, Text: selected, Cover: cover,
		EarlyAccess: release.EarlyAccess != nil && *release.EarlyAccess}
	if tba {
		out.Phase = "upcoming_tba"
		return out, nil
	}
	start, end := release.WindowStart, release.WindowEnd
	if release.Day != nil {
		start, end = release.Day, release.Day
		if release.Precision == "day" {
			out.Day = *release.Day
		}
	}
	if start == nil || end == nil {
		return out, ErrUnavailable
	}
	out.Phase = row.ReleaseState
	source := "release"
	if row.ReleaseState == "upcoming" {
		source = "planned_release"
		if *end < now.Format(time.DateOnly) {
			out.Phase = "upcoming_overdue"
		}
	} else if out.EarlyAccess {
		out.Phase, source = "early_access", "early_access"
	}
	out.Chronology = &GameChronology{Source: source, Precision: release.Precision, WindowStart: *start, WindowEnd: *end}
	return out, nil
}
