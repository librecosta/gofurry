package catalog

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

const ShowcasePageSize = 24

var ErrShowcasePosition = errors.New("showcase_position_conflict")

type ShowcaseCandidate struct {
	PublicID     string             `json:"public_id"`
	Name         string             `json:"name"`
	Eligible     bool               `json:"showcase_eligible"`
	Reason       string             `json:"reason"`
	Image        *PublicGalleryItem `json:"image,omitempty"`
	Release      *GameRelease       `json:"release,omitempty"`
	RecentDays   int32              `json:"recent_days"`
	BaselineDays int32              `json:"baseline_days"`
	Recent       float64            `json:"recent"`
	Baseline     float64            `json:"baseline"`
}

type ShowcasePage[T any] struct {
	Items []T  `json:"items"`
	More  bool `json:"more"`
}

type ShowcasePick struct {
	Source   string
	Position int
	Game     GameCard
}

type ShowcaseRecommendation struct {
	ShowcaseRecommendationEdit
	PublicID string `json:"public_id"`
	Name     string `json:"name"`
	Eligible bool   `json:"showcase_eligible"`
}

type ShowcaseRecommendationEdit struct {
	Position int32      `json:"position"`
	StartsAt *time.Time `json:"starts_at"`
	EndsAt   *time.Time `json:"ends_at"`
	Enabled  bool       `json:"enabled"`
	Revision int64      `json:"revision"`
}

func (s *Service) ShowcaseCandidates(ctx context.Context, market ChannelMarket, locale, pool, keyword, status string, page int32) (ShowcasePage[ShowcaseCandidate], error) {
	if !slices.Contains([]string{"upcoming", "released", "growth", "manual"}, pool) || !slices.Contains([]string{"", "available", "pending", "unqualified"}, status) ||
		(locale != "en" && locale != "zh") || !validText(keyword, 0, 100, false) || page < 1 || page > 10000 {
		return ShowcasePage[ShowcaseCandidate]{}, ErrInvalid
	}
	if s.pool == nil {
		return ShowcasePage[ShowcaseCandidate]{}, ErrUnavailable
	}
	country, _, egress := market.scope()
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return ShowcasePage[ShowcaseCandidate]{}, err
	}
	defer tx.Rollback(context.Background())
	// Private operator diagnostics cover both ratings, including published artwork.
	ctx, err = database.WithNSFWVisibility(ctx, tx)
	if err != nil {
		return ShowcasePage[ShowcaseCandidate]{}, classify(err)
	}
	rows, err := q.ShowcaseCandidates(ctx, dbgen.ShowcaseCandidatesParams{Pool: pool, Locale: locale, Keyword: strings.ToLower(keyword), Status: status,
		Country: country, Egress: egress, TakeRows: ShowcasePageSize + 1, SkipRows: (page - 1) * ShowcasePageSize})
	if err != nil {
		return ShowcasePage[ShowcaseCandidate]{}, classify(err)
	}
	out := ShowcasePage[ShowcaseCandidate]{Items: make([]ShowcaseCandidate, 0, min(len(rows), ShowcasePageSize)), More: len(rows) > ShowcasePageSize}
	for _, row := range rows[:min(len(rows), ShowcasePageSize)] {
		item := ShowcaseCandidate{PublicID: row.PublicID, Name: row.Name, Eligible: row.ShowcaseEligible, Reason: row.Reason,
			RecentDays: row.RecentDays, BaselineDays: row.BaselineDays, Recent: row.Recent, Baseline: row.Baseline}
		if len(row.Image) > 0 && json.Unmarshal(row.Image, &item.Image) != nil || len(row.Release) > 0 && json.Unmarshal(row.Release, &item.Release) != nil {
			return ShowcasePage[ShowcaseCandidate]{}, ErrUnavailable
		}
		item.Image = s.validPublicCover(item.Image)
		out.Items = append(out.Items, item)
	}
	return out, classify(tx.Commit(ctx))
}

func (s *Service) ShowcaseRecommendations(ctx context.Context, locale string, page int32) (ShowcasePage[ShowcaseRecommendation], error) {
	if (locale != "en" && locale != "zh") || page < 1 || page > 10000 {
		return ShowcasePage[ShowcaseRecommendation]{}, ErrInvalid
	}
	if s.pool == nil {
		return ShowcasePage[ShowcaseRecommendation]{}, ErrUnavailable
	}
	rows, err := dbgen.New(s.pool).ShowcaseRecommendations(ctx, dbgen.ShowcaseRecommendationsParams{Locale: locale, TakeRows: ShowcasePageSize + 1, SkipRows: (page - 1) * ShowcasePageSize})
	if err != nil {
		return ShowcasePage[ShowcaseRecommendation]{}, classify(err)
	}
	results := ShowcasePage[ShowcaseRecommendation]{Items: make([]ShowcaseRecommendation, 0, min(len(rows), ShowcasePageSize)), More: len(rows) > ShowcasePageSize}
	for _, row := range rows[:min(len(rows), ShowcasePageSize)] {
		item := ShowcaseRecommendation{PublicID: row.PublicID, Name: row.Name, Eligible: row.ShowcaseEligible,
			ShowcaseRecommendationEdit: ShowcaseRecommendationEdit{Position: row.Position, Enabled: row.Enabled, Revision: row.Revision}}
		if row.StartsAt.Valid {
			at := row.StartsAt.Time.UTC()
			item.StartsAt = &at
		}
		if row.EndsAt.Valid {
			at := row.EndsAt.Time.UTC()
			item.EndsAt = &at
		}
		results.Items = append(results.Items, item)
	}
	return results, nil
}

func (s *Service) ShowcasePicks(ctx context.Context, market ChannelMarket, locale string) ([]ShowcasePick, [3][]ShowcasePick, error) {
	var automatic [3][]ShowcasePick
	if s.pool == nil {
		return nil, automatic, ErrUnavailable
	}
	if locale != "en" && locale != "zh" {
		return nil, automatic, ErrInvalid
	}
	// Evaluate editorial windows on every draw. No advertising or delivery
	// tokens are part of the cached candidate set.
	rows, err := database.PublicQueries(ctx, s.pool).ShowcaseRecommendations(ctx, dbgen.ShowcaseRecommendationsParams{Locale: locale, OnlyLive: true, TakeRows: 24})
	if err != nil {
		return nil, automatic, classify(err)
	}
	type pin struct {
		ID       string
		Position int32
	}
	pins := make([]pin, 0, len(rows))
	for _, r := range rows {
		pins = append(pins, pin{r.PublicID, r.Position})
	}
	type selection struct {
		Manual    []ShowcasePick
		Automatic [3][]ShowcasePick
	}
	picks, err := maincache.Read(ctx, maincache.Policy{Scope: maincache.Games, Name: "showcase", TTL: 30 * time.Minute}, []any{market, locale, pins, time.Now().UTC().Format(time.DateOnly)}, func(ctx context.Context) (selection, error) {
		var out selection
		tx, q, err := s.channelRead(ctx)
		if err != nil {
			return out, err
		}
		defer tx.Rollback(context.Background())
		country, _, egress := market.scope()
		candidates, err := q.ShowcaseCandidates(ctx, dbgen.ShowcaseCandidatesParams{Locale: locale, Pool: "all", Country: country, Egress: egress, ForComposition: true, TakeRows: 8})
		if err != nil {
			return out, classify(err)
		}
		ids := make([]string, 0, len(pins)+len(candidates))
		for _, r := range pins {
			ids = append(ids, r.ID)
		}
		for _, r := range candidates {
			ids = append(ids, r.PublicID)
		}
		slices.Sort(ids)
		cards, err := q.PromotedGameCards(ctx, dbgen.PromotedGameCardsParams{PublicIds: slices.Compact(ids), Locale: locale, Language: steamLocale(locale), Country: country, Egress: egress, RequireEligible: true})
		if err != nil {
			return out, classify(err)
		}
		if err = tx.Commit(ctx); err != nil {
			return out, classify(err)
		}
		byID := make(map[string]GameCard, len(cards))
		for _, row := range cards {
			game, err := s.decodeGameCard(row.Card)
			if err != nil {
				return out, err
			}
			if game.Background != nil || game.Cover != nil {
				byID[row.PublicID] = game
			}
		}
		for _, r := range pins {
			if game, ok := byID[r.ID]; ok {
				out.Manual = append(out.Manual, ShowcasePick{Source: "manual", Position: int(r.Position), Game: game})
			}
		}
		for _, r := range candidates {
			i := slices.Index([]string{"upcoming", "released", "growth"}, r.CandidatePool)
			if game, ok := byID[r.PublicID]; ok && i >= 0 {
				out.Automatic[i] = append(out.Automatic[i], ShowcasePick{Source: r.CandidatePool, Game: game})
			}
		}
		return out, nil
	})
	return picks.Manual, picks.Automatic, err
}

func SaveShowcaseEligibility(ctx context.Context, q *dbgen.Queries, id string, eligible bool) (ManagementResult, error) {
	game, err := q.LockGamePublicID(ctx, id)
	if err != nil {
		return ManagementResult{}, err
	}
	if game.Status == Archived {
		return ManagementResult{}, ErrConflict
	}
	err = q.SetGameShowcaseEligible(ctx, dbgen.SetGameShowcaseEligibleParams{ID: game.ID, ShowcaseEligible: eligible})
	return ManagementResult{Target: id, Revision: game.Revision}, err
}

func SaveShowcaseRecommendation(ctx context.Context, q *dbgen.Queries, id string, in ShowcaseRecommendationEdit) (ManagementResult, error) {
	if in.Position < 0 || in.Position > 4 || in.Revision < 0 || (in.StartsAt != nil && in.EndsAt != nil && !in.EndsAt.After(*in.StartsAt)) {
		return ManagementResult{}, ErrInvalid
	}
	if err := q.LockShowcaseRecommendations(ctx); err != nil {
		return ManagementResult{}, err
	}
	game, err := q.LockGamePublicID(ctx, id)
	if err != nil {
		return ManagementResult{}, err
	}
	if in.Revision == 0 && (!game.ShowcaseEligible || game.Status != Published) {
		return ManagementResult{}, ErrConflict
	}
	var start, end pgtype.Timestamptz
	if in.StartsAt != nil {
		start = pgtype.Timestamptz{Time: *in.StartsAt, Valid: true}
	}
	if in.EndsAt != nil {
		end = pgtype.Timestamptz{Time: *in.EndsAt, Valid: true}
	}
	if in.Enabled && in.Position > 0 {
		conflict, err := q.ConflictingShowcasePosition(ctx, dbgen.ConflictingShowcasePositionParams{GameID: game.ID, Position: in.Position, StartsAt: start, EndsAt: end})
		if err != nil {
			return ManagementResult{}, err
		}
		if conflict {
			return ManagementResult{}, ErrShowcasePosition
		}
	}
	var revision int64
	if in.Revision == 0 {
		revision, err = q.CreateShowcaseRecommendation(ctx, dbgen.CreateShowcaseRecommendationParams{GameID: game.ID, Position: in.Position, StartsAt: start, EndsAt: end, Enabled: in.Enabled})
	} else {
		revision, err = q.UpdateShowcaseRecommendation(ctx, dbgen.UpdateShowcaseRecommendationParams{GameID: game.ID, Position: in.Position, StartsAt: start, EndsAt: end, Enabled: in.Enabled, ExpectedRevision: in.Revision})
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return ManagementResult{}, ErrConflict
	}
	return ManagementResult{Target: id, Revision: revision}, err
}

func RemoveShowcaseRecommendation(ctx context.Context, q *dbgen.Queries, id string, revision int64) (ManagementResult, error) {
	if revision < 1 {
		return ManagementResult{}, ErrInvalid
	}
	if err := q.LockShowcaseRecommendations(ctx); err != nil {
		return ManagementResult{}, err
	}
	game, err := q.LockGamePublicID(ctx, id)
	if err != nil {
		return ManagementResult{}, err
	}
	previous, err := q.RemoveShowcaseRecommendation(ctx, dbgen.RemoveShowcaseRecommendationParams{GameID: game.ID, Revision: revision})
	if errors.Is(err, pgx.ErrNoRows) {
		return ManagementResult{}, ErrConflict
	}
	return ManagementResult{Target: id, Revision: previous + 1}, err
}
