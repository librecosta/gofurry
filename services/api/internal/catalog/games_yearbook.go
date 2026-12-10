package catalog

import (
	"context"
	"encoding/base64"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type GamesYearbookQuery struct {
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
	Items jsontext.Value `json:"items"`
	After string         `json:"after,omitempty"`
}

type yearbookUpdate struct {
	PublicID      string         `json:"public_id"`
	Slug          string         `json:"slug"`
	Localizations jsontext.Value `json:"localizations"`
	GameStory
}

func (s *Service) GamesYearbookSection(ctx context.Context, market ChannelMarket, p GamesYearbookQuery) (any, error) {
	paged := p.Section == "releases" || p.Section == "discoveries" || p.Section == "changes"
	if (p.After != "" && !paged) || (p.Category != "" && (p.Section != "changes" ||
		p.Category != "release" && p.Category != "access" && p.Category != "platform" && p.Category != "price")) {
		return nil, ErrInvalid
	}
	if s.pool == nil {
		return nil, ErrUnavailable
	}
	q := database.PublicQueries(ctx, s.pool)
	scope := strings.Join([]string{market.Region, market.Egress, p.Locale, strconv.Itoa(int(p.Year)), p.Section, p.Category}, "~") + "~"
	after := pgtype.Timestamptz{Valid: true, InfinityModifier: pgtype.Infinity}
	var key uuid.UUID
	if p.After != "" {
		raw, scoped := database.ParsePublicCursor(ctx, p.After)
		decoded, err := base64.RawURLEncoding.DecodeString(raw)
		position, matches := strings.CutPrefix(string(decoded), scope)
		var parsed yearbookPosition
		if !scoped || !matches || err != nil || json.Unmarshal([]byte(position), &parsed) != nil ||
			parsed.Time.IsZero() || parsed.Time.After(time.Now()) || parsed.ID == uuid.Nil() {
			return nil, ErrInvalid
		}
		after = pgtype.Timestamptz{Time: parsed.Time, Valid: true}
		key = parsed.ID
	}
	var data []byte
	var err error
	switch p.Section {
	case "releases", "discoveries":
		data, err = q.GamesYearbookWorks(ctx, dbgen.GamesYearbookWorksParams{ReportYear: p.Year, Egress: market.Egress, Locale: p.Locale,
			Releases: p.Section == "releases", AfterTime: after, AfterID: key})
	case "landscape":
		data, err = q.GamesYearbookLandscape(ctx, dbgen.GamesYearbookLandscapeParams{ReportYear: p.Year, Egress: market.Egress, Locale: p.Locale})
	case "players":
		data, err = q.GamesYearbookPlayers(ctx, dbgen.GamesYearbookPlayersParams{ReportYear: p.Year, Egress: market.Egress})
	case "changes":
		data, err = q.GamesYearbookChanges(ctx, dbgen.GamesYearbookChangesParams{ReportYear: p.Year, Egress: market.Egress, Category: p.Category, AfterTime: after, AfterID: key})
	case "updates":
		return yearbookOfficialUpdates(ctx, q, market.Egress, p)
	case "attention":
		data, err = q.GamesYearbookAttention(ctx, p.Year)
	default:
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if !paged {
		return jsontext.Value(data), nil
	}
	var result struct {
		yearbookPage
		Next *yearbookPosition `json:"next"`
	}
	if err := json.Unmarshal(data, &result); err != nil {
		return nil, err
	}
	if result.Next != nil {
		position, err := json.Marshal(result.Next)
		if err != nil {
			return nil, err
		}
		result.After = database.PublicCursor(ctx, base64.RawURLEncoding.EncodeToString(append([]byte(scope), position...)))
	}
	return result.yearbookPage, nil
}

func yearbookOfficialUpdates(ctx context.Context, q *dbgen.Queries, egress string, p GamesYearbookQuery) ([]yearbookUpdate, error) {
	rows, err := q.GamesYearbookUpdates(ctx, dbgen.GamesYearbookUpdatesParams{ReportYear: p.Year, Egress: egress, Locale: p.Locale})
	if err != nil {
		return nil, err
	}
	items := make([]yearbookUpdate, 0, len(rows))
	for _, row := range rows {
		safe := officialStoryURL(row.Url, row.AppID)
		if safe == "" {
			continue
		}
		items = append(items, yearbookUpdate{PublicID: row.PublicID, Slug: row.Slug, Localizations: row.Localizations,
			GameStory: GameStory{ArticleID: row.ArticleID.String(), AppID: row.AppID, GID: row.Gid, Title: row.Title, URL: safe,
				Locale: eventLocale(row.Language), Summary: row.Summary, PublishedAt: row.PublishedAt.Time.UTC()}})
	}
	return items, nil
}
