package catalog

import (
	"context"
	"encoding/json/v2"
	"slices"
	"strings"
	"time"
	_ "time/tzdata" // IANA time zones on native Windows as well as services without system tzdata.

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"golang.org/x/text/unicode/norm"
)

const eventWallTime = "2006-01-02T15:04"

var gameEventCategories = []string{"game_jam", "festival", "community"}

type GameEventEdit struct {
	Revision      int64          `json:"revision"`
	Localizations []Localization `json:"localizations"`
	ContentRating string         `json:"content_rating"`
	Category      string         `json:"category"`
	Organizer     string         `json:"organizer"`
	Format        string         `json:"format"`
	Location      string         `json:"location"`
	OfficialURL   string         `json:"official_url"`
	TimeZone      string         `json:"time_zone"`
	AllDay        bool           `json:"all_day"`
	Start         string         `json:"start"`
	End           string         `json:"end"`
	CoverKey      string         `json:"cover_key"`
}

type GameEventManagement struct {
	GameEventEdit
	PublicID  string `json:"public_id"`
	Status    string `json:"status"`
	Cancelled bool   `json:"cancelled"`
	Name      string `json:"name"`
	CoverURL  string `json:"cover_url,omitempty"`
}

type GameEventManagementPage struct {
	Items []GameEventManagement `json:"items"`
	Next  string                `json:"next,omitempty"`
}

type GameEvent struct {
	PublicID    string       `json:"public_id"`
	Text        Localization `json:"text"`
	Category    string       `json:"category"`
	Organizer   string       `json:"organizer"`
	Format      string       `json:"format"`
	Location    string       `json:"location,omitempty"`
	OfficialURL string       `json:"official_url,omitempty"`
	TimeZone    string       `json:"time_zone"`
	AllDay      bool         `json:"all_day"`
	StartDate   string       `json:"start_date"`
	EndDate     string       `json:"end_date"`
	StartAt     *time.Time   `json:"start_at,omitempty"`
	EndAt       *time.Time   `json:"end_at,omitempty"`
	TimeStatus  string       `json:"time_status"`
	Cancelled   bool         `json:"cancelled"`
	CoverURL    string       `json:"cover_url,omitempty"`
}

func eventDate(value string) (time.Time, error) {
	day, err := time.Parse(time.DateOnly, value)
	if err != nil || day.Year() < 1 || day.Format(time.DateOnly) != value {
		return time.Time{}, ErrInvalid
	}
	return day, nil
}

func eventInstant(value string, zone *time.Location) (time.Time, error) {
	if instant, err := time.Parse(time.RFC3339, value); err == nil {
		local := instant.In(zone)
		_, enteredOffset := instant.Zone()
		_, localOffset := local.Zone()
		if instant.Year() < 1 || enteredOffset != localOffset || value[:16] != local.Format(eventWallTime) {
			return time.Time{}, ErrInvalid
		}
		return instant.UTC(), nil
	}
	instant, err := time.ParseInLocation(eventWallTime, value, zone)
	if err != nil || instant.Year() < 1 || instant.Format(eventWallTime) != value {
		return time.Time{}, ErrInvalid
	}
	// At a backward transition a local minute can occur twice. Prefer its first occurrence.
	_, offset := instant.Zone()
	for _, nearby := range []time.Time{instant.Add(-24 * time.Hour), instant.Add(24 * time.Hour)} {
		_, otherOffset := nearby.Zone()
		other := instant.Add(time.Duration(offset-otherOffset) * time.Second)
		if other.Before(instant) && other.Format(eventWallTime) == value {
			return other.UTC(), nil
		}
	}
	return instant.UTC(), nil
}

func gameEventInput(in GameEventEdit) (dbgen.CreateGameEventParams, error) {
	var args dbgen.CreateGameEventParams
	if !slices.Contains(gameEventCategories, in.Category) || !slices.Contains([]string{"online", "offline", "hybrid"}, in.Format) ||
		(in.ContentRating != "sfw" && in.ContentRating != "nsfw") || in.TimeZone == "" || in.TimeZone == "Local" ||
		in.CoverKey != "" && !storage.ValidGameImageKey(in.CoverKey) {
		return args, ErrInvalid
	}
	zone, err := time.LoadLocation(in.TimeZone)
	if err != nil {
		return args, ErrInvalid
	}
	localizations, err := normalizeLocalizations(in.Localizations)
	if err != nil {
		return args, err
	}
	for i := range localizations {
		localizations[i].Description = ""
	}
	if localizations == nil {
		localizations = []Localization{}
	}
	args.Localizations, err = json.Marshal(localizations)
	if err != nil {
		return args, err
	}
	args.ContentRating, args.Category, args.Format, args.TimeZone = in.ContentRating, in.Category, in.Format, in.TimeZone
	args.Organizer, args.OfficialUrl = strings.TrimSpace(in.Organizer), strings.TrimSpace(in.OfficialURL)
	if in.Format != "online" {
		args.Location = strings.TrimSpace(in.Location)
	}
	if !validText(args.Organizer, 0, 160, false) || !validText(args.Location, 0, 320, false) {
		return args, ErrInvalid
	}
	if args.OfficialUrl != "" {
		args.OfficialUrl, err = normalizeURL(args.OfficialUrl)
		if err != nil {
			return args, err
		}
	}
	parse := eventDate
	if !in.AllDay {
		parse = func(value string) (time.Time, error) { return eventInstant(value, zone) }
	}
	start, startErr := parse(in.Start)
	end, endErr := parse(in.End)
	if startErr != nil || endErr != nil || !start.Before(end) {
		return args, ErrInvalid
	}
	if in.AllDay {
		args.StartDate, args.EndDate = eventPGDate(start), eventPGDate(end)
	} else {
		args.StartAt, args.EndAt = eventPGTime(start), eventPGTime(end)
	}
	args.CoverKey = pgtype.Text{String: in.CoverKey, Valid: in.CoverKey != ""}
	return args, nil
}

func eventPGDate(day time.Time) pgtype.Date      { return pgtype.Date{Time: day, Valid: true} }
func eventPGTime(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

func selectEventText(text []Localization, locale string) Localization {
	for _, value := range text {
		if value.Locale == locale {
			return value
		}
	}
	if len(text) > 0 {
		return text[0]
	}
	return Localization{}
}

func (s *Service) SaveGameEvent(ctx context.Context, id string, in GameEventEdit) (ManagementResult, error) {
	if s.management == nil {
		return ManagementResult{}, ErrGamePublicationIdentity
	}
	args, err := gameEventInput(in)
	if err != nil {
		return ManagementResult{}, err
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		if id != "" {
			row, err := q.LockGameEvent(ctx, id)
			if err != nil {
				return ManagementResult{}, err
			}
			if err := editable(in.Revision, row.Revision, row.Status); err != nil {
				return ManagementResult{}, err
			}
			if row.Status == Published && len(in.Localizations) == 0 {
				return ManagementResult{}, ErrInvalid
			}
		} else if in.Revision != 0 {
			return ManagementResult{}, ErrInvalid
		}
		if args.CoverKey.Valid {
			image, err := q.LockGameImage(ctx, args.CoverKey.String)
			if err != nil {
				return ManagementResult{}, err
			}
			if !image.Ready || image.DeletionPending {
				return ManagementResult{}, ErrConflict
			}
		}
		if id == "" {
			return create(s, func(publicID string) (ManagementResult, error) {
				args.PublicID = publicID
				revision, err := q.CreateGameEvent(ctx, args)
				return ManagementResult{Target: publicID, Revision: revision}, err
			})
		}
		args.PublicID = id
		revision, err := q.UpdateGameEvent(ctx, dbgen.UpdateGameEventParams(args))
		return ManagementResult{Target: id, Revision: revision}, err
	})
}

func (s *Service) ChangeGameEvent(ctx context.Context, id, action string, expected int64) (ManagementResult, error) {
	if s.management == nil {
		return ManagementResult{}, ErrGamePublicationIdentity
	}
	if expected <= 0 {
		return ManagementResult{}, ErrInvalid
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		row, err := q.LockGameEvent(ctx, id)
		if err != nil {
			return ManagementResult{}, err
		}
		if expected != row.Revision || row.Status == Archived && action != "restore_draft" {
			return ManagementResult{}, ErrConflict
		}
		status, cancelled := row.Status, row.Cancelled
		switch action {
		case "publish":
			if status != Draft {
				return ManagementResult{}, ErrConflict
			}
			var text []Localization
			if err := json.Unmarshal(row.Localizations, &text); err != nil {
				return ManagementResult{}, err
			}
			if len(text) == 0 {
				return ManagementResult{}, ErrInvalid
			}
			status = Published
		case "unpublish":
			if status != Published {
				return ManagementResult{}, ErrConflict
			}
			status = Draft
		case "archive":
			status = Archived
		case "restore_draft":
			if status != Archived {
				return ManagementResult{}, ErrConflict
			}
			status = Draft
		case "cancel", "resume":
			cancelled = action == "cancel"
			if cancelled == row.Cancelled {
				return ManagementResult{}, ErrConflict
			}
		default:
			return ManagementResult{}, ErrInvalid
		}
		revision, err := q.SetGameEventState(ctx, dbgen.SetGameEventStateParams{PublicID: id, Status: status, Cancelled: cancelled})
		return ManagementResult{Target: id, Revision: revision}, err
	})
}

func (s *Service) gameEventManagement(row dbgen.GameEvent) (GameEventManagement, error) {
	var text []Localization
	if err := json.Unmarshal(row.Localizations, &text); err != nil {
		return GameEventManagement{}, err
	}
	out := GameEventManagement{PublicID: row.PublicID, Status: row.Status, Cancelled: row.Cancelled, Name: selectEventText(text, "zh").Name}
	out.GameEventEdit = GameEventEdit{
		Revision: row.Revision, Localizations: text, ContentRating: row.ContentRating, Category: row.Category,
		Organizer: row.Organizer, Format: row.Format, Location: row.Location, OfficialURL: row.OfficialUrl,
		TimeZone: row.TimeZone, AllDay: row.StartDate.Valid, CoverKey: row.CoverKey.String,
	}
	if out.AllDay {
		out.Start, out.End = row.StartDate.Time.Format(time.DateOnly), row.EndDate.Time.Format(time.DateOnly)
	} else {
		zone, err := time.LoadLocation(row.TimeZone)
		if err != nil {
			return out, err
		}
		out.Start, out.End = row.StartAt.Time.In(zone).Format(time.RFC3339), row.EndAt.Time.In(zone).Format(time.RFC3339)
	}
	if s.assets != nil && row.CoverKey.Valid {
		out.CoverURL = s.assets.GameImageURL(row.CoverKey.String)
	}
	return out, nil
}

func (s *Service) ReadGameEvent(ctx context.Context, id string) (GameEventManagement, error) {
	return readManagementSnapshot(ctx, s, func(ctx context.Context, q *dbgen.Queries) (GameEventManagement, error) {
		row, err := q.ReadGameEvent(ctx, id)
		if err != nil {
			return GameEventManagement{}, err
		}
		return s.gameEventManagement(row)
	})
}

func (s *Service) ListGameEvents(ctx context.Context, keyword, category, status, after string) (GameEventManagementPage, error) {
	keyword = norm.NFKC.String(strings.ToLower(strings.TrimSpace(keyword)))
	if !validText(keyword, 0, 160, false) || category != "" && !slices.Contains(gameEventCategories, category) ||
		status != "" && !slices.Contains([]string{Draft, Published, Archived}, status) || after != "" && !ValidPublicID(after) {
		return GameEventManagementPage{}, ErrInvalid
	}
	return readManagementSnapshot(ctx, s, func(ctx context.Context, q *dbgen.Queries) (GameEventManagementPage, error) {
		rows, err := q.ListGameEvents(ctx, dbgen.ListGameEventsParams{Keyword: keyword, CategoryFilter: category, StatusFilter: status, AfterID: after})
		out := GameEventManagementPage{Items: make([]GameEventManagement, 0, min(len(rows), 30))}
		if err != nil {
			return out, err
		}
		if len(rows) > 30 {
			out.Next = rows[29].PublicID
			rows = rows[:30]
		}
		for _, row := range rows {
			item, err := s.gameEventManagement(row)
			if err != nil {
				return out, err
			}
			out.Items = append(out.Items, item)
		}
		return out, nil
	})
}

func (s *Service) publicGameEvent(ctx context.Context, row dbgen.PublicGameEvent, locale string, now time.Time) (GameEvent, error) {
	var text []Localization
	if err := json.Unmarshal(row.Localizations, &text); err != nil {
		return GameEvent{}, err
	}
	out := GameEvent{PublicID: row.PublicID, Text: selectEventText(text, locale), Category: row.Category,
		Organizer: row.Organizer, Format: row.Format, Location: row.Location, OfficialURL: row.OfficialUrl,
		TimeZone: row.TimeZone, Cancelled: row.Cancelled, AllDay: row.StartDate.Valid}
	start, end := row.StartAt.Time.UTC(), row.EndAt.Time.UTC()
	if out.AllDay {
		zone, err := time.LoadLocation(row.TimeZone)
		if err != nil {
			return out, err
		}
		from, until := row.StartDate.Time, row.EndDate.Time
		out.StartDate, out.EndDate = from.Format(time.DateOnly), until.Format(time.DateOnly)
		for _, day := range []time.Time{from, until} {
			midnight := time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, zone)
			if midnight.After(now) {
				maincache.LimitExpiry(ctx, midnight)
			}
		}
		localToday := now.In(zone).Format(time.DateOnly)
		out.TimeStatus = "ongoing"
		if localToday < out.StartDate {
			out.TimeStatus = "upcoming"
		} else if localToday >= out.EndDate {
			out.TimeStatus = "ended"
		}
	} else {
		if start.After(now) {
			maincache.LimitExpiry(ctx, start)
		} else if end.After(now) {
			maincache.LimitExpiry(ctx, end)
		}
		out.StartAt, out.EndAt = &start, &end
		out.StartDate, out.EndDate = start.Format(time.DateOnly), end.Add(-time.Nanosecond).AddDate(0, 0, 1).Format(time.DateOnly)
		out.TimeStatus = "ongoing"
		if now.Before(start) {
			out.TimeStatus = "upcoming"
		} else if !now.Before(end) {
			out.TimeStatus = "ended"
		}
	}
	if s.assets != nil && row.CoverKey.Valid {
		out.CoverURL = s.assets.GameImageURL(row.CoverKey.String)
	}
	return out, nil
}
