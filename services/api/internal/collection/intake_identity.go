package collection

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"regexp"
	"strings"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

var itchKey = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*/[a-z0-9]+(?:-[a-z0-9]+)*$`)
var errIntakeAmbiguousSource = errors.New("multiple legacy sources share a normalized platform key")

// NormalizeIntakeSource shares the canonical work identity with offline import.
func NormalizeIntakeSource(platform, key string) (catalog.Source, error) {
	return intakeSource(platform, key)
}

func intakeSource(platform, key string) (catalog.Source, error) {
	platform, key = strings.ToLower(strings.TrimSpace(platform)), strings.TrimSpace(key)
	switch platform {
	case "steam":
		return catalog.NormalizeGameSource(catalog.Source{PlatformCode: platform, ExternalKey: key})
	case "itch", "itch_io":
		key = strings.ToLower(key)
		owner, work, _ := strings.Cut(key, "/")
		if !itchKey.MatchString(key) || len(owner) > 63 || len(work) > 80 {
			return catalog.Source{}, ErrIntakeInput
		}
		return catalog.Source{PlatformCode: "itch_io", ExternalKey: key, SourceURL: "https://" + owner + ".itch.io/" + work}, nil
	default:
		return catalog.Source{}, ErrIntakeInput
	}
}

func lockIntakeCandidate(ctx context.Context, q *dbgen.Queries, source catalog.Source) (dbgen.GameIntakeCandidate, error) {
	row, err := q.LockIntakeCandidate(ctx, dbgen.LockIntakeCandidateParams{PlatformCode: source.PlatformCode, ExternalKey: source.ExternalKey})
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrIntakeState
	}
	return row, err
}

func (s *Intake) resolve(ctx context.Context, claim dbgen.GameIntakeCandidate, o intakeObservation, scopeKey string) error {
	return s.transact(ctx, func(ctx context.Context, q *dbgen.Queries) error {
		c, err := q.LockIntakeLease(ctx, dbgen.LockIntakeLeaseParams{ID: claim.ID, LeaseID: claim.LeaseID})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrIntakeState
		}
		if err != nil {
			return err
		}
		source, err := intakeSource(c.PlatformCode, c.ExternalKey)
		if err != nil {
			return err
		}
		decision := dbgen.SaveIntakeDecisionParams{ID: c.ID, AttemptID: c.AttemptID, Profile: []byte("{}"), Reason: "existing_source"}
		locale := "en"
		if o.detail.Localized {
			locale = "zh"
		}
		if v7(o.ID) {
			decision.ObservationID, decision.ObservationHash = &o.ID, o.Hash
			decision.ProfileAt, decision.ProfileScopeKey = timestamp(o.ObservedAt), scopeKey
			if title := strings.ToLower(o.detail.Name); len(title) <= 192 {
				decision.WorkTitle = title
			}
			decision.Profile, _ = json.Marshal(catalog.Localization{Locale: locale, Name: clean(o.detail.Name, 160), Summary: o.detail.Description})
			if err := q.NoteIntakeObservation(ctx, dbgen.NoteIntakeObservationParams{
				ID: c.ID, AttemptID: decision.AttemptID, ObservationID: decision.ObservationID, ObservationHash: o.Hash,
				ProfileScopeKey: scopeKey, Profile: decision.Profile, ProfileAt: decision.ProfileAt, WorkTitle: decision.WorkTitle,
			}); err != nil {
				return err
			}
		}

		current, err := findIntakeSource(ctx, q, source)
		if errors.Is(err, errIntakeAmbiguousSource) {
			return releaseIntake(ctx, q, c, "deferred", "source_key_conflict", 0, 0)
		}
		if err != nil {
			return err
		}
		if current != nil {
			if !current.Active {
				return releaseIntake(ctx, q, c, "rejected", "source_inactive", 0, 0)
			}
			if current.SourceUrl != source.SourceURL {
				return releaseIntake(ctx, q, c, "deferred", "source_url_unverified", 0, 0)
			}
			if o.detail.Type != "game" {
				decision.ObservationID, decision.Profile = nil, []byte("{}")
			}
		} else {
			if c.PlatformCode == "steam" && c.DiscoveredVia == "discovery" {
				if !v7(o.ID) {
					return releaseIntake(ctx, q, c, "deferred", "awaiting_details", 300, 0)
				}
				switch o.detail.Type {
				case "game":
				case "demo", "dlc", "music", "soundtrack", "video", "tool", "application", "bundle", "advertising", "episode", "series", "mod":
					return releaseIntake(ctx, q, c, "rejected", "not_full_game", 0, 0)
				default:
					return releaseIntake(ctx, q, c, "deferred", "unknown_app_type", 900, 0)
				}
			}
			if string(c.Relation) != "{}" || c.PlatformCode != "steam" {
				return releaseIntake(ctx, q, c, "deferred", "related_source_unavailable", 0, 0)
			}
			name := "Steam " + c.ExternalKey
			if v7(o.ID) {
				if c.DiscoveredVia == "discovery" && decision.WorkTitle != "" {
					similar, err := q.IntakeTitleConflict(ctx, decision.WorkTitle)
					if err != nil {
						return err
					}
					if similar {
						return releaseIntake(ctx, q, c, "deferred", "weak_identity_match", 0, 0)
					}
				}
				name = o.detail.Name
			}
			game, err := s.catalog.CreateIntakeGame(ctx, q, name)
			if err != nil {
				return err
			}
			decision.Reason = "created_game"
			inserted, err := q.InsertIntakeSource(ctx, dbgen.InsertIntakeSourceParams{
				ID: uuid.NewV7(), GameID: game.ID, PlatformCode: source.PlatformCode, ExternalKey: source.ExternalKey, SourceUrl: source.SourceURL,
			})
			if errors.Is(err, pgx.ErrNoRows) {
				// A catalog writer won the unique source key. Roll back any
				// new Game and re-read ownership on the next leased attempt.
				return ErrIntakeState
			}
			if err != nil {
				return err
			}
			current = &inserted
			if err := catalog.InitializeIntakeGameText(ctx, q, game, inserted.ID, o.ID,
				catalog.Localization{Locale: locale, Name: clean(o.detail.Name, 160), Summary: o.detail.Description}); err != nil {
				return err
			}
		}
		game, err := q.LockGame(ctx, current.GameID)
		if err != nil {
			return err
		}
		if game.Status == catalog.Archived {
			return releaseIntake(ctx, q, c, "deferred", "game_archived", 0, 0)
		}
		confirmed, err := findIntakeSource(ctx, q, source)
		if err != nil {
			return err
		}
		if confirmed == nil || !confirmed.Active || confirmed.ID != current.ID || confirmed.GameID != current.GameID {
			return ErrIntakeState
		}
		decision.GameID, decision.GameSourceID = &game.ID, &current.ID
		if err := q.SaveIntakeDecision(ctx, decision); err != nil {
			return err
		}
		if c.PlatformCode == "steam" {
			if err := q.PickIntakeSource(ctx, dbgen.PickIntakeSourceParams{ID: game.ID, IntakeDisplaySource: &current.ID}); err != nil {
				return err
			}
		}
		return nil
	})
}

func findIntakeSource(ctx context.Context, q *dbgen.Queries, source catalog.Source) (*dbgen.GameSource, error) {
	if source.PlatformCode == "itch_io" {
		rows, err := q.ExistingIntakeItchSources(ctx, source.ExternalKey)
		if err != nil || len(rows) == 0 {
			return nil, err
		}
		if len(rows) != 1 {
			return nil, errIntakeAmbiguousSource
		}
		return &rows[0], nil
	}
	value, err := q.ExistingIntakeSource(ctx, dbgen.ExistingIntakeSourceParams{PlatformCode: source.PlatformCode, ExternalKey: source.ExternalKey})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &value, err
}
