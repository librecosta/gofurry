package catalog

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"slices"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const (
	collectionMemberPageSize = 30
	maxCollectionRules       = 128
	maxCollectionPins        = 512
	maxCollectionExclusions  = 128
)

type CollectionConfiguration struct {
	Rules        []string `json:"rules"`
	RulesAll     []string `json:"rules_all"`
	RulesExclude []string `json:"rules_exclude"`
	Legacy       bool     `json:"legacy"`
	Manual       []string `json:"manual"`
	Excluded     []string `json:"excluded"`
}

type CollectionCompositionEdit struct {
	Revision      int64                   `json:"revision"`
	Localizations []Localization          `json:"localizations"`
	Composition   CollectionConfiguration `json:"composition"`
}

type CollectionCounts struct {
	Automatic int64 `json:"automatic"`
	Manual    int32 `json:"manual"`
	Excluded  int32 `json:"excluded"`
	Effective int64 `json:"effective"`
	SFW       int64 `json:"sfw"`
	NSFW      int64 `json:"nsfw"`
}

type CollectionMember struct {
	PublicID      string             `json:"public_id"`
	Name          string             `json:"name"`
	Status        string             `json:"status"`
	ContentRating string             `json:"content_rating"`
	Cover         *PublicGalleryItem `json:"cover,omitempty"`
}

type CollectionComposition struct {
	CollectionSummary
	Status       string             `json:"status"`
	Revision     int64              `json:"revision"`
	Rules        []string           `json:"rules"`
	RulesAll     []string           `json:"rules_all"`
	RulesExclude []string           `json:"rules_exclude"`
	Legacy       bool               `json:"legacy"`
	Manual       []CollectionMember `json:"manual"`
	Excluded     []CollectionMember `json:"excluded"`
}

type CollectionMemberCriteria struct {
	Keyword string
	Source  string
	After   string
}

type collectionMemberMembership struct {
	PublicID string `json:"public_id"`
	Source   string `json:"source"`
	Position *int   `json:"position,omitempty"`
}

type EffectiveCollectionMember struct {
	CollectionMember
	Source   string `json:"source"`
	Position *int   `json:"position,omitempty"`
}

type CollectionMemberPage struct {
	Items  []EffectiveCollectionMember `json:"items"`
	Counts CollectionCounts            `json:"counts"`
	Total  int64                       `json:"total"`
	Next   string                      `json:"next,omitempty"`
}

// Derived changes invalidate public paging, without invalidating an editor's draft.
func collectionEditRevision(row dbgen.GameCollection) int64 {
	return row.Revision - row.DerivedMembershipRevision
}

func readCollectionConfiguration(ctx context.Context, q *dbgen.Queries, row dbgen.GameCollection) (in CollectionConfiguration, err error) {
	rules, err := q.ManagementCollectionTags(ctx, row.ID)
	in.Rules, in.RulesAll, in.RulesExclude = []string{}, []string{}, []string{}
	for _, r := range rules {
		switch r.MatchKind {
		case "all":
			in.RulesAll = append(in.RulesAll, r.Code)
		case "exclude":
			in.RulesExclude = append(in.RulesExclude, r.Code)
		default:
			in.Rules = append(in.Rules, r.Code)
			in.Legacy = in.Legacy || r.MatchKind == "legacy"
		}
	}
	if err != nil {
		return in, err
	}
	in.Manual, err = q.PrivateGameCollectionMembers(ctx, row.ID)
	if err != nil {
		return in, err
	}
	in.Excluded, err = q.ManagementCollectionExclusions(ctx, row.ID)
	return in, err
}

func (in *CollectionConfiguration) validate(ctx context.Context, q *dbgen.Queries) error {
	if in.Rules == nil || in.Manual == nil || in.Excluded == nil ||
		len(in.Manual) > maxCollectionPins || len(in.Excluded) > maxCollectionExclusions {
		return ErrInvalid
	}
	seen := make(map[string]bool, len(in.Manual)+len(in.Excluded))
	for _, group := range [][]string{in.Manual, in.Excluded} {
		for _, id := range group {
			if !ValidPublicID(id) || seen[id] {
				return ErrInvalid
			}
			seen[id] = true
		}
	}
	if NormalizeTagSets(maxCollectionRules, ValidEditorialCode, &in.Rules, &in.RulesAll, &in.RulesExclude) != nil ||
		len(in.Rules)+len(in.RulesAll) == 0 && len(in.RulesExclude) > 0 ||
		in.Legacy && (len(in.RulesAll)+len(in.RulesExclude) > 0 || len(in.Rules) == 0) {
		return ErrInvalid
	}
	codes := slices.Concat(in.Rules, in.RulesAll, in.RulesExclude)
	terms, err := q.GameTaxonomyTermDomains(ctx, codes)
	if err != nil {
		return err
	}
	if len(terms) != len(codes) {
		return ErrInvalid
	}
	return nil
}

func (s *Service) compositionCards(ctx context.Context, q *dbgen.Queries, ids []string) ([]CollectionMember, error) {
	out := make([]CollectionMember, 0, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := q.CollectionMemberCards(ctx, ids)
	if err != nil {
		return nil, err
	}
	if len(rows) != len(ids) {
		return nil, ErrNotFound
	}
	for _, row := range rows {
		var cover *PublicGalleryItem
		if len(row.Cover) > 0 {
			if err := json.Unmarshal(row.Cover, &cover); err != nil {
				return nil, err
			}
		}
		out = append(out, CollectionMember{PublicID: row.PublicID, Name: row.Name, Status: row.Status,
			ContentRating: row.ContentRating, Cover: s.validPublicCover(cover)})
	}
	return out, nil
}

func (s *Service) ManagementCollectionComposition(ctx context.Context, id string) (out CollectionComposition, err error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return out, classify(err)
	}
	defer tx.Rollback(context.Background())
	row, err := q.ReadCollectionComposition(ctx, id)
	if err != nil {
		return out, classify(err)
	}
	in, err := readCollectionConfiguration(ctx, q, row)
	if err != nil {
		return out, classify(err)
	}
	out.CollectionSummary, err = collectionSummary(row.PublicID, row.Slug, row.Localizations, row.FirstPublishedAt)
	if err != nil {
		return out, err
	}
	out.RulesAll, out.RulesExclude, out.Legacy = in.RulesAll, in.RulesExclude, in.Legacy
	out.Status, out.Revision, out.Rules = row.Status, collectionEditRevision(row), in.Rules
	out.Manual, err = s.compositionCards(ctx, q, in.Manual)
	if err != nil {
		return out, classify(err)
	}
	out.Excluded, err = s.compositionCards(ctx, q, in.Excluded)
	return out, classify(err)
}

func (s *Service) ManagementCollectionMembers(ctx context.Context, id string, preview CollectionConfiguration, c CollectionMemberCriteria) (out CollectionMemberPage, err error) {
	switch c.Source {
	case "", "automatic", "manual", "both":
	default:
		return out, ErrInvalid
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return out, classify(err)
	}
	defer tx.Rollback(context.Background())
	in := preview
	if id != "" {
		row, err := q.ReadCollectionComposition(ctx, id)
		if err != nil {
			return out, classify(err)
		}
		in, err = readCollectionConfiguration(ctx, q, row)
		if err != nil {
			return out, classify(err)
		}
	} else {
		if err := in.validate(ctx, q); err != nil {
			return out, classify(err)
		}
		// Check references before calculating counts, including excluded IDs.
		if _, err := s.compositionCards(ctx, q, slices.Concat(in.Manual, in.Excluded)); err != nil {
			return out, classify(err)
		}
	}
	rows, err := q.CollectionCompositionPage(ctx, dbgen.CollectionCompositionPageParams{
		RuleCodes: in.Rules, RuleAll: in.RulesAll, RuleExclude: in.RulesExclude, Legacy: in.Legacy, ManualIds: in.Manual, ExcludedIds: in.Excluded,
		Keyword: c.Keyword, MemberSource: c.Source, AfterID: c.After,
	})
	if err != nil {
		return out, classify(err)
	}
	var page []collectionMemberMembership
	if err := json.Unmarshal(rows.Items, &page); err != nil {
		return out, ErrUnavailable
	}
	if len(page) > collectionMemberPageSize {
		page = page[:collectionMemberPageSize]
		out.Next = page[len(page)-1].PublicID
	}
	ids := make([]string, len(page))
	for i, item := range page {
		ids[i] = item.PublicID
	}
	cards, err := s.compositionCards(ctx, q, ids)
	if err != nil {
		return out, classify(err)
	}
	out.Items = make([]EffectiveCollectionMember, len(page))
	for i, item := range page {
		out.Items[i] = EffectiveCollectionMember{CollectionMember: cards[i], Source: item.Source, Position: item.Position}
	}
	out.Counts = CollectionCounts{Automatic: rows.Automatic, Manual: rows.Manual, Excluded: rows.Excluded,
		Effective: rows.Effective, SFW: rows.Sfw, NSFW: rows.Nsfw}
	out.Total = rows.Total
	return out, nil
}

func (s *Service) SaveCollectionComposition(ctx context.Context, id string, in CollectionCompositionEdit) (ManagementResult, error) {
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (out ManagementResult, err error) {
		explicitRoles := in.Composition.RulesAll != nil && in.Composition.RulesExclude != nil
		if err := in.Composition.validate(ctx, q); err != nil {
			return out, err
		}
		service := s.InTransaction(q)
		editorial := Editorial{Localizations: in.Localizations}
		var record CollectionRecord
		if id == "" {
			if in.Revision != 0 {
				return out, ErrInvalid
			}
			record, err = service.CreateGameCollection(ctx, editorial)
		} else {
			var row dbgen.GameCollection
			row, err = q.LockGameCollection(ctx, id)
			if err != nil {
				return out, err
			}
			if err := editable(in.Revision, collectionEditRevision(row), row.Status); err != nil {
				return out, err
			}
			record, err = service.EditGameCollection(ctx, id, row.Revision, editorial)
			if err != nil {
				return out, err
			}
		}
		if err != nil {
			return out, err
		}
		row, err := q.LockGameCollection(ctx, record.PublicID)
		if err != nil {
			return out, err
		}
		if err := editCollectionTags(ctx, q, row.ID, in.Composition, explicitRoles); err != nil {
			return out, err
		}
		if err := editCollectionExclusions(ctx, q, row.ID, in.Composition.Excluded); err != nil {
			return out, err
		}
		if !slices.Equal(record.Members, in.Composition.Manual) {
			row, err = q.LockGameCollection(ctx, row.PublicID)
			if err != nil {
				return out, err
			}
			_, err = service.SetGameCollectionMembers(ctx, row.PublicID, row.Revision, in.Composition.Manual)
			if err != nil {
				return out, err
			}
		}
		row, err = q.LockGameCollection(ctx, row.PublicID)
		return ManagementResult{Target: row.PublicID, Revision: collectionEditRevision(row)}, err
	})
}

func (s *Service) SetManagementCollectionStatus(ctx context.Context, id string, revision int64, status string) (ManagementResult, error) {
	if revision <= 0 {
		return ManagementResult{}, ErrInvalid
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		row, err := q.LockGameCollection(ctx, id)
		if err != nil {
			return ManagementResult{}, err
		}
		if revision != collectionEditRevision(row) {
			return ManagementResult{}, ErrConflict
		}
		record, err := s.InTransaction(q).SetGameCollectionStatus(ctx, id, row.Revision, status)
		return ManagementResult{Target: record.PublicID, Revision: record.Revision - row.DerivedMembershipRevision}, err
	})
}

func syncCollectionKeys(current, desired []string, remove, add func(string) error) error {
	for _, code := range current {
		if !slices.Contains(desired, code) {
			if err := remove(code); err != nil {
				return err
			}
		}
	}
	for _, code := range desired {
		if !slices.Contains(current, code) {
			if err := add(code); err != nil {
				return err
			}
		}
	}
	return nil
}

func editCollectionTags(ctx context.Context, q *dbgen.Queries, id uuid.UUID, in CollectionConfiguration, explicitRoles bool) error {
	current, err := q.ManagementCollectionTags(ctx, id)
	if err != nil {
		return err
	}
	// Older editors cannot express conversion or preserve required and excluded tags.
	if !explicitRoles && slices.ContainsFunc(current, func(r dbgen.ManagementCollectionTagsRow) bool { return r.MatchKind != "any" }) {
		return ErrInvalid
	}
	if in.Legacy {
		if len(current) != len(in.Rules) {
			return ErrInvalid
		}
		for _, r := range current {
			if r.MatchKind != "legacy" || !slices.Contains(in.Rules, r.Code) {
				return ErrInvalid
			}
		}
		return nil
	}
	desired := make(map[string]string)
	for kind, codes := range map[string][]string{"any": in.Rules, "all": in.RulesAll, "exclude": in.RulesExclude} {
		for _, code := range codes {
			desired[code] = kind
		}
	}
	for _, r := range current {
		if desired[r.Code] == r.MatchKind {
			delete(desired, r.Code)
			continue
		}
		if err := q.RemoveGameCollectionRule(ctx, dbgen.RemoveGameCollectionRuleParams{CollectionID: id, Code: r.Code}); err != nil {
			return err
		}
	}
	for _, code := range slices.Concat(in.Rules, in.RulesAll, in.RulesExclude) {
		if kind, ok := desired[code]; ok {
			if _, err := q.AddGameTaxonomyCollectionRule(ctx, dbgen.AddGameTaxonomyCollectionRuleParams{CollectionID: id, Code: code, MatchKind: kind}); err != nil {
				return editorialReference(err)
			}
		}
	}
	return nil
}

func editorialReference(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrInvalid
	}
	return err
}

func editCollectionExclusions(ctx context.Context, q *dbgen.Queries, id uuid.UUID, desired []string) error {
	current, err := q.ManagementCollectionExclusions(ctx, id)
	if err != nil {
		return err
	}
	return syncCollectionKeys(current, desired,
		func(value string) error {
			return q.RemoveGameCollectionExclusion(ctx, dbgen.RemoveGameCollectionExclusionParams{CollectionID: id, PublicID: value})
		}, func(value string) error {
			game, err := q.ResolveEditorialGame(ctx, value)
			if err != nil {
				return editorialReference(err)
			}
			return q.AddGameCollectionExclusion(ctx, dbgen.AddGameCollectionExclusionParams{CollectionID: id, GameID: game})
		})
}
