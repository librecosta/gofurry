package advertising

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

type Placement struct {
	ID      string   `json:"id"`
	Formats []string `json:"formats"`
}

var placements = []Placement{
	{"home.lead", []string{"portrait", "compact"}},
	{"home.banner", []string{"content"}},
	{"sites.overview", []string{"compact"}},
	{"sites.directory", []string{"wide", "compact"}},
	{"sites.profile", []string{"wide", "compact"}},
	{"sites.yearbook", []string{"wide", "compact"}},
	{"games.overview.sidebar", []string{"portrait", "compact"}},
	{"games.directory", []string{"wide", "compact"}},
	{"games.profile", []string{"wide", "compact"}},
	{"games.overview.showcase", []string{"content"}},
}

func Placements() []Placement { return placements }

func Formats(id string) []string {
	for _, p := range placements {
		if p.ID == id {
			return p.Formats
		}
	}
	return nil
}

type Service struct {
	Pool    *pgxpool.Pool
	Assets  *storage.Store
	Region  string
	Catalog *catalog.Service
	Market  catalog.ChannelMarket
}

type Creative struct {
	Locale    string  `json:"locale"`
	Format    string  `json:"format"`
	ObjectKey *string `json:"object_key"`
	Title     string  `json:"title"`
	Summary   string  `json:"summary"`
	Target    string  `json:"target"`
}

type Campaign struct {
	ID           uuid.UUID  `json:"id,omitzero"`
	Revision     int64      `json:"revision"`
	Name         string     `json:"name"`
	Enabled      bool       `json:"enabled"`
	StartsAt     time.Time  `json:"starts_at"`
	EndsAt       time.Time  `json:"ends_at"`
	Regions      []string   `json:"regions"`
	Placements   []string   `json:"placements"`
	GamePublicID string     `json:"game_public_id"`
	Creatives    []Creative `json:"creatives"`
}

type CampaignPage struct {
	Items []Campaign `json:"items"`
	After string     `json:"after,omitempty"`
}

type Delivery struct {
	Placement    string            `json:"placement"`
	CampaignID   uuid.UUID         `json:"campaign_id"`
	CreativeID   uuid.UUID         `json:"creative_id"`
	Format       string            `json:"format"`
	Title        string            `json:"title"`
	Summary      string            `json:"summary,omitempty"`
	Target       string            `json:"target,omitempty"`
	Image        string            `json:"image,omitempty"`
	Still        string            `json:"still,omitempty"`
	GamePublicID string            `json:"game_public_id,omitempty"`
	Game         *catalog.GameCard `json:"game,omitempty"`
}

func (s Service) Deliver(ctx context.Context, locale string, locations []string) ([]Delivery, error) {
	if locale != "zh" && locale != "en" || len(locations) == 0 || len(locations) > len(placements) {
		return nil, catalog.ErrInvalid
	}
	for _, id := range locations {
		if Formats(id) == nil {
			return nil, catalog.ErrInvalid
		}
	}
	if s.Pool == nil {
		return nil, catalog.ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	rows, err := database.PublicQueries(ctx, s.Pool).DeliverAdvertising(ctx, dbgen.DeliverAdvertisingParams{Locale: locale, Placements: locations, Region: s.Region})
	if err != nil {
		return nil, err
	}
	out := make([]Delivery, 0, len(rows))
	for _, r := range rows {
		if !slices.Contains(Formats(r.Placement), r.Format) {
			continue
		}
		image := s.Assets.PromotionImageURL(r.ObjectKey)
		if r.ObjectKey != "" && image == "" {
			continue
		}
		var card *catalog.GameCard
		if r.GamePublicID != "" && r.Format == "content" {
			game, e := s.Catalog.PromotedGame(ctx, s.Market, locale, r.GamePublicID, r.Placement == "games.overview.showcase")
			if e != nil || image == "" && game.Background == nil && game.Cover == nil {
				continue
			}
			card = &game
		}
		out = append(out, Delivery{Placement: r.Placement, CampaignID: r.CampaignID, CreativeID: r.CreativeID, Format: r.Format,
			Title: r.Title, Summary: r.Summary, Target: r.Target, Image: image, Still: s.Assets.PromotionImageURL(r.StillKey), GamePublicID: r.GamePublicID, Game: card})
	}
	return out, nil
}

func Campaigns(ctx context.Context, q *dbgen.Queries, after uuid.UUID) (CampaignPage, error) {
	rows, err := q.ListAdvertisingCampaigns(ctx, dbgen.ListAdvertisingCampaignsParams{HasAfter: after != uuid.Nil(), AfterID: after})
	if err != nil {
		return CampaignPage{}, err
	}
	result := CampaignPage{Items: make([]Campaign, 0, min(len(rows), 32))}
	if len(rows) > 32 {
		result.After = rows[31].ID.String()
		rows = rows[:32]
	}
	for _, r := range rows {
		c := Campaign{ID: r.ID, Revision: r.Revision, Name: r.Name, Enabled: r.Enabled, StartsAt: r.StartsAt.Time, EndsAt: r.EndsAt.Time,
			Regions: r.Regions, Placements: r.Placements, GamePublicID: r.GamePublicID}
		if err = json.Unmarshal(r.Creatives, &c.Creatives); err != nil {
			return CampaignPage{}, err
		}
		result.Items = append(result.Items, c)
	}
	return result, nil
}

func (c *Campaign) validate() error {
	c.Name = strings.TrimSpace(c.Name)
	if c.Name == "" || utf8.RuneCountInString(c.Name) > 100 || !c.EndsAt.After(c.StartsAt) || c.StartsAt.IsZero() ||
		len(c.Regions) < 1 || len(c.Regions) > 2 || len(c.Placements) < 1 || len(c.Placements) > len(placements) ||
		len(c.Creatives) < 1 || len(c.Creatives) > 12 || (c.ID == uuid.Nil()) != (c.Revision == 0) || c.Revision < 0 ||
		c.GamePublicID != "" && !catalog.ValidPublicID(c.GamePublicID) {
		return catalog.ErrInvalid
	}
	slices.Sort(c.Regions)
	c.Regions = slices.Compact(c.Regions)
	for _, region := range c.Regions {
		if region != "CN" && region != "INTL" {
			return catalog.ErrInvalid
		}
	}
	slices.Sort(c.Placements)
	c.Placements = slices.Compact(c.Placements)
	supported := make(map[string]bool)
	for _, id := range c.Placements {
		formats := Formats(id)
		if len(formats) == 0 {
			return catalog.ErrInvalid
		}
		for _, format := range formats {
			supported[format] = true
		}
	}
	used := make(map[string]bool)
	for i := range c.Creatives {
		v := &c.Creatives[i]
		v.Title, v.Summary, v.Target = strings.TrimSpace(v.Title), strings.TrimSpace(v.Summary), strings.TrimSpace(v.Target)
		key := v.Locale + ":" + v.Format
		if !supported[v.Format] || used[key] || !slices.Contains([]string{"en", "zh", "und"}, v.Locale) ||
			utf8.RuneCountInString(v.Title) > 120 || utf8.RuneCountInString(v.Summary) > 300 {
			return catalog.ErrInvalid
		}
		used[key] = true
		usesGame := v.Format == "content" && c.GamePublicID != ""
		if v.Target == "" && !usesGame || v.Target != "" && !validTarget(v.Target) ||
			(v.ObjectKey != nil && !storage.ValidPromotionImageKey(*v.ObjectKey)) ||
			!usesGame && (v.ObjectKey == nil || v.Title == "") {
			return catalog.ErrInvalid
		}
	}
	for _, id := range c.Placements {
		if !slices.ContainsFunc(c.Creatives, func(v Creative) bool { return slices.Contains(Formats(id), v.Format) }) {
			return catalog.ErrInvalid
		}
	}
	return nil
}

func validTarget(raw string) bool {
	if len(raw) > 2048 || strings.ContainsAny(raw, "\\\r\n\t ") {
		return false
	}
	u, err := url.Parse(raw)
	return err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Hostname() != "" && u.User == nil
}

var dimensions = map[string][2]int32{"portrait": {800, 1000}, "compact": {1080, 360}, "wide": {1200, 300}, "content": {1200, 300}}

func SaveCampaign(ctx context.Context, q *dbgen.Queries, c Campaign) (catalog.ManagementResult, error) {
	if err := c.validate(); err != nil {
		return catalog.ManagementResult{}, err
	}
	var gameID *uuid.UUID
	if c.GamePublicID != "" {
		row, err := q.LockGamePublicID(ctx, c.GamePublicID)
		if err != nil {
			return catalog.ManagementResult{}, err
		}
		gameID = &row.ID
	}
	for _, v := range c.Creatives {
		if v.ObjectKey == nil {
			continue
		}
		p, err := q.LockPromotionImage(ctx, *v.ObjectKey)
		if err != nil {
			return catalog.ManagementResult{}, err
		}
		d := dimensions[v.Format]
		if !p.Ready || p.DeletionPending || p.Width != d[0] || p.Height != d[1] {
			return catalog.ManagementResult{}, catalog.ErrInvalid
		}
	}
	starts, ends := pgtype.Timestamptz{Time: c.StartsAt, Valid: true}, pgtype.Timestamptz{Time: c.EndsAt, Valid: true}
	var revision int64
	var err error
	if c.ID == uuid.Nil() {
		c.ID = uuid.NewV7()
		revision, err = q.CreateAdvertisingCampaign(ctx, dbgen.CreateAdvertisingCampaignParams{ID: c.ID, Name: c.Name, Enabled: c.Enabled,
			StartsAt: starts, EndsAt: ends, Regions: c.Regions, Placements: c.Placements, GameID: gameID})
	} else {
		revision, err = q.EditAdvertisingCampaign(ctx, dbgen.EditAdvertisingCampaignParams{ID: c.ID, ExpectedRevision: c.Revision, Name: c.Name,
			Enabled: c.Enabled, StartsAt: starts, EndsAt: ends, Regions: c.Regions, Placements: c.Placements, GameID: gameID})
		if errors.Is(err, pgx.ErrNoRows) {
			err = catalog.ErrConflict
		}
	}
	if err != nil {
		return catalog.ManagementResult{}, err
	}
	for _, v := range c.Creatives {
		var key pgtype.Text
		if v.ObjectKey != nil {
			key = pgtype.Text{String: *v.ObjectKey, Valid: true}
		}
		err = q.SaveAdvertisingCreative(ctx, dbgen.SaveAdvertisingCreativeParams{ID: uuid.NewV7(), CampaignID: c.ID, CampaignRevision: revision,
			Locale: v.Locale, Format: v.Format, Title: v.Title, Summary: v.Summary, Target: v.Target, ObjectKey: key})
		if err != nil {
			return catalog.ManagementResult{}, err
		}
	}
	return catalog.ManagementResult{Target: c.ID.String(), Revision: revision}, nil
}

func Statistics(ctx context.Context, q *dbgen.Queries, from, through, region, placement, campaign string) ([]dbgen.AdvertisingStatisticsRow, error) {
	today := time.Now().UTC().Truncate(24 * time.Hour)
	start, end := today.AddDate(0, 0, -29), today
	var err error
	if from != "" {
		start, err = time.Parse(time.DateOnly, from)
		if err != nil {
			return nil, catalog.ErrInvalid
		}
	}
	if through != "" {
		end, err = time.Parse(time.DateOnly, through)
		if err != nil {
			return nil, catalog.ErrInvalid
		}
	}
	if end.Before(start) || end.Sub(start) > 366*24*time.Hour || region != "" && region != "CN" && region != "INTL" ||
		placement != "" && Formats(placement) == nil {
		return nil, catalog.ErrInvalid
	}
	var id *uuid.UUID
	if campaign != "" {
		value, e := uuid.Parse(campaign)
		if e != nil || value.String() != campaign {
			return nil, catalog.ErrInvalid
		}
		id = &value
	}
	rows, err := q.AdvertisingStatistics(ctx, dbgen.AdvertisingStatisticsParams{FromDay: pgtype.Date{Time: start, Valid: true},
		ThroughDay: pgtype.Date{Time: end, Valid: true}, Region: region, Placement: placement, CampaignID: id})
	if len(rows) > 5000 {
		return nil, catalog.ErrInvalid
	}
	return rows, err
}
