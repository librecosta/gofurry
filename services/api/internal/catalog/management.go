package catalog

import (
	"context"
	"encoding/json/jsontext"
	"errors"
	"slices"
	"strings"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

type ManagementResult struct {
	Target            string                                  `json:"target"`
	Revision          int64                                   `json:"revision"`
	Affected          *int                                    `json:"affected,omitempty"`
	CollectionRequest string                                  `json:"collection_request,omitempty"`
	Existing          map[string]string                       `json:"existing,omitempty"`
	AddressHistory    map[string][]dbgen.SiteAddressOwnersRow `json:"address_history,omitempty"`
	CollectSite       bool                                    `json:"-"`
}

// Manage commits one verified operator receipt with all local catalogue changes.
func (s *Service) Manage(ctx context.Context, receipt dbgen.RecordManagementOperationParams, change func(context.Context, *Service, *dbgen.Queries) (ManagementResult, error)) (ManagementResult, error) {
	var decisionError error
	result, err := write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		managed := s.InTransaction(q)
		managed.management = &receipt
		result, err := change(ctx, managed, q)
		if err != nil {
			decisionError = err
			return result, err
		}
		receipt.Target, receipt.Revision = result.Target, result.Revision
		err = q.RecordManagementOperation(ctx, receipt)
		var dbError *pgconn.PgError
		if errors.As(err, &dbError) && dbError.Code == "23505" {
			err = ErrConflict
		}
		return result, err
	})
	// Management composes domain services that report their own operation errors.
	// Database and receipt failures still use the catalog transaction classifier.
	if decisionError != nil {
		return ManagementResult{}, decisionError
	}
	return result, err
}

type SiteOperatingEvent struct {
	ID              uuid.UUID          `json:"id"`
	PreviousStatus  string             `json:"previous_status"`
	OperatingStatus string             `json:"operating_status"`
	EffectiveOn     pgtype.Date        `json:"effective_on"`
	ConfirmedAt     pgtype.Timestamptz `json:"confirmed_at"`
	Actor           string             `json:"actor"`
}

type SiteManagement struct {
	NavigationProfile
	SiteInformation
	OperatingHistory         []SiteOperatingEvent               `json:"operating_history"`
	Status                   string                             `json:"status"`
	Slug                     string                             `json:"slug"`
	PreviouslyPublished      bool                               `json:"previously_published"`
	Localizations            []dbgen.ManagementSiteTextRow      `json:"localizations"`
	Addresses                []dbgen.ManagementSiteAddressesRow `json:"addresses"`
	HasLogo                  bool                               `json:"has_logo"`
	LogoURL                  string                             `json:"logo_url"`
	CoverURL                 string                             `json:"cover_url"`
	OperatingStatus          string                             `json:"operating_status"`
	OperatingEffectiveOn     pgtype.Date                        `json:"operating_effective_on"`
	SuspendedVisitAllowed    bool                               `json:"suspended_visit_allowed"`
	OperatingStatusChangedAt pgtype.Timestamptz                 `json:"operating_status_changed_at"`
	OperatingStatusChangedBy string                             `json:"operating_status_changed_by,omitempty"`
}

func (s *Service) ManagementSite(ctx context.Context, id string) (out SiteManagement, err error) {
	if !ValidPublicID(id) {
		return out, ErrInvalid
	}
	return readManagementSnapshot(ctx, s, func(ctx context.Context, q *dbgen.Queries) (SiteManagement, error) {
		row, err := q.FindYearbookSite(ctx, id)
		if err != nil {
			return out, err
		}
		out.NavigationProfile = profile(row)
		out.Status, out.Slug, out.PreviouslyPublished = row.Status, row.Slug, row.PublishedAt.Valid
		out.OperatingStatus, out.OperatingEffectiveOn = row.OperatingStatus, row.OperatingEffectiveOn
		out.SuspendedVisitAllowed = row.SuspendedVisitAllowed
		out.OperatingStatusChangedAt, out.OperatingStatusChangedBy = row.OperatingStatusChangedAt, row.OperatingStatusChangedBy.String
		out.Localizations, err = q.ManagementSiteText(ctx, row.ID)
		if err != nil {
			return out, err
		}
		out.Addresses, err = q.ManagementSiteAddresses(ctx, row.ID)
		if err != nil {
			return out, err
		}
		out.SiteInformation, err = readSiteInformation(row.SupportedLanguages, row.AccessContent, row.AccessRegistration, row.OfficialLinks)
		if err != nil {
			return out, err
		}
		history, err := q.SiteOperatingHistory(ctx, row.ID)
		if err != nil {
			return out, err
		}
		out.OperatingHistory = make([]SiteOperatingEvent, 0, len(history))
		for _, event := range history {
			out.OperatingHistory = append(out.OperatingHistory, SiteOperatingEvent{
				ID: event.ID, PreviousStatus: event.PreviousStatus, OperatingStatus: event.OperatingStatus,
				EffectiveOn: event.EffectiveOn, ConfirmedAt: event.ConfirmedAt, Actor: event.Actor,
			})
		}
		out.HasLogo = row.LogoAssetKey.Valid
		out.LogoURL = s.assets.SiteAssetURL(storage.SiteLogo, row.LogoAssetKey.String)
		out.CoverURL = s.assets.SiteAssetURL(storage.SiteCover, row.FeaturedCoverAssetKey.String)
		return out, nil
	})
}

type GameManagement struct {
	ShowcaseEligible      bool                             `json:"showcase_eligible"`
	AssetBaseURL          string                           `json:"asset_base_url,omitempty"`
	Information           GameInformation                  `json:"information"`
	PublishedInformation  GameInformation                  `json:"published_information"`
	Distribution          []Source                         `json:"distribution"`
	PublishedDistribution []Source                         `json:"published_distribution"`
	SuggestedInformation  GameInformation                  `json:"suggested_information"`
	PublicID              string                           `json:"public_id"`
	Slug                  string                           `json:"slug"`
	Status                string                           `json:"status"`
	Revision              int64                            `json:"revision"`
	ContentRating         string                           `json:"content_rating"`
	DraftSlug             *string                          `json:"draft_slug"`
	DraftPresentation     []GamePublicationLocale          `json:"draft_presentation"`
	PublishedPresentation []GamePublicationLocale          `json:"published_presentation"`
	SourceCandidates      []GameSourceCandidate            `json:"source_candidates"`
	HasUnpublishedChanges bool                             `json:"has_unpublished_changes"`
	PreviewToken          string                           `json:"preview_token"`
	Localizations         []dbgen.ManagementGameTextRow    `json:"localizations"`
	Sources               []dbgen.ManagementGameSourcesRow `json:"sources"`
	Facts                 []GameManagementFact             `json:"facts"`
}

type GameManagementFact struct {
	Localization
	PlatformCode     string             `json:"platform_code"`
	ExternalKey      string             `json:"external_key"`
	StoreCountry     string             `json:"store_country"`
	ObservedAt       pgtype.Timestamptz `json:"observed_at"`
	StorefrontRating jsontext.Value     `json:"storefront_rating"`
}

func (s *Service) ManagementGame(ctx context.Context, id string) (out GameManagement, err error) {
	if !ValidPublicID(id) {
		return out, ErrInvalid
	}
	return readManagementSnapshot(ctx, s, func(ctx context.Context, q *dbgen.Queries) (GameManagement, error) {
		row, err := q.ManagementGame(ctx, id)
		if err != nil {
			return out, err
		}
		out = GameManagement{PublicID: row.PublicID, Slug: row.Slug, Revision: row.Revision, Status: row.Status,
			ShowcaseEligible: row.ShowcaseEligible, ContentRating: row.ContentRating, PublishedPresentation: []GamePublicationLocale{}, AssetBaseURL: s.assets.PublicBase()}
		if row.DraftSlug.Valid {
			out.DraftSlug = &row.DraftSlug.String
		}
		out.Localizations, err = q.ManagementGameText(ctx, row.ID)
		if err != nil {
			return out, err
		}
		out.Sources, err = q.ManagementGameSources(ctx, row.ID)
		if err != nil {
			return out, err
		}
		facts, err := q.ManagementGameFacts(ctx, row.ID)
		if err != nil {
			return out, err
		}
		if err != nil {
			return out, err
		}
		out.Information, err = decodeGameInformation(row.DraftInformation)
		if err != nil {
			return out, err
		}
		out.PublishedInformation, err = decodeGameInformation(row.PublishedInformation)
		if err != nil {
			return out, err
		}
		out.Distribution, err = gameDraftDistribution(ctx, q, row)
		if err != nil {
			return out, err
		}
		if row.Status == Published {
			publishedRow := row
			publishedRow.DraftDistribution = nil
			out.PublishedDistribution, err = gameDraftDistribution(ctx, q, publishedRow)
			if err != nil {
				return out, err
			}
		}
		out.SuggestedInformation, err = gameSteamSuggestions(ctx, q, row)
		if err != nil {
			return out, err
		}
		out.Facts = make([]GameManagementFact, 0, len(facts))
		for _, fact := range facts {
			out.Facts = append(out.Facts, GameManagementFact{
				Localization: Localization{Locale: fact.Locale, Name: fact.Name, Summary: fact.Summary},
				PlatformCode: fact.PlatformCode, ExternalKey: fact.ExternalKey, StoreCountry: fact.StoreCountry,
				ObservedAt: fact.ObservedAt, StorefrontRating: fact.StorefrontRating,
			})
		}
		out.SourceCandidates, err = readGameSourceCandidates(ctx, q, row.ID)
		if err != nil {
			return out, err
		}
		out.DraftPresentation, err = gamePresentation(ctx, q, row.ID, false)
		if err != nil {
			return out, err
		}
		draft, err := gamePublicationContent(out.DraftPresentation)
		if err != nil {
			return out, err
		}
		out.PreviewToken, err = gamePreviewToken(row, draft)
		if err != nil || row.Status != Published {
			return out, err
		}
		out.PublishedPresentation, err = gamePresentation(ctx, q, row.ID, true)
		if err != nil {
			return out, err
		}
		public, err := gamePublicationContent(out.PublishedPresentation)
		if err != nil {
			return out, err
		}
		out.HasUnpublishedChanges, err = gameAssetDraftDiffers(ctx, q, row, draft, public)
		if err != nil {
			return out, err
		}
		return out, err
	})
}

type SiteManagementEdit struct {
	SiteInformation
	Slug                     string                    `json:"slug"`
	Localizations            []SiteLocalization        `json:"localizations"`
	Addresses                []Address                 `json:"addresses"`
	Primary                  string                    `json:"primary_category"`
	Secondary                []string                  `json:"secondary_categories"`
	Tags                     []string                  `json:"tags"`
	Revision                 int64                     `json:"revision"`
	OperatingStatus          string                    `json:"operating_status,omitempty"`
	OperatingEffectiveOn     string                    `json:"operating_effective_on,omitempty"`
	SuspendedVisitAllowed    bool                      `json:"suspended_visit_allowed,omitempty"`
	CreateWithAddressHistory bool                      `json:"create_with_address_history,omitempty"`
	OperatingCorrections     []SiteOperatingCorrection `json:"operating_corrections,omitempty"`
}

func (s *Service) SaveManagementSite(ctx context.Context, id string, in SiteManagementEdit, region, actor string) (ManagementResult, error) {
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		s := s.InTransaction(q)
		input := SiteInput{Editorial: Editorial{Slug: in.Slug, Localizations: []Localization{}}, Addresses: in.Addresses}
		for _, locale := range in.Localizations {
			input.Localizations = append(input.Localizations, locale.Localization)
		}
		var row dbgen.Site
		var err error
		var collect bool
		if id == "" {
			if len(in.Localizations) == 0 || !slices.ContainsFunc(in.Localizations, func(v SiteLocalization) bool { return strings.TrimSpace(v.Name) != "" }) {
				return ManagementResult{}, ErrSiteNameRequired
			}
			if in.Revision != 0 {
				return ManagementResult{}, ErrInvalid
			}
			if !NavigationCategory(in.Primary) {
				return ManagementResult{}, ErrSiteCategoryRequired
			}
			addresses, address, addressErr := normalizeSiteIntakeAddress(input.Addresses)
			if addressErr != nil {
				return ManagementResult{}, addressErr
			}
			input.Addresses = addresses
			input.Slug = siteIntakeSlug(address)
			row, err = s.createSite(ctx, input, !in.CreateWithAddressHistory)
			collect = true
		} else {
			if in.CreateWithAddressHistory {
				return ManagementResult{}, ErrInvalid
			}
			row, err = q.LockNavigationSite(ctx, id)
			if err == nil {
				row, err = s.editSite(ctx, row.ID, in.Revision, input, in.OperatingStatus, &collect)
			}
		}
		if err != nil {
			return ManagementResult{}, err
		}
		for _, locale := range in.Localizations {
			row.Revision, err = s.SetSiteDescription(ctx, row.PublicID, row.Revision, locale.Locale, locale.Body)
			if err != nil {
				return ManagementResult{}, err
			}
		}
		if in.OperatingStatus != "" {
			if err := saveSiteOperating(ctx, q, row, in, actor); err != nil {
				return ManagementResult{}, err
			}
		}
		if err := saveSiteInformation(ctx, q, row.ID, in); err != nil {
			return ManagementResult{}, err
		}
		if len(in.OperatingCorrections) > 0 {
			if err := correctSiteOperatingHistory(ctx, q, row.ID, in.OperatingCorrections); err != nil {
				return ManagementResult{}, err
			}
		}
		collect = collect && in.OperatingStatus != SiteOperatingClosed &&
			(in.OperatingStatus != "" || row.OperatingStatus != SiteOperatingClosed)
		// Taxonomy edits retain the durable content policy and its prior decision.
		if in.Primary != row.PrimaryCategory.String || !slices.Equal(in.Secondary, row.SecondaryCategories) ||
			!slices.Equal(in.Tags, row.NavigationTags) {
			p, err := s.ReviewSiteNavigation(ctx, region, row.PublicID, row.Revision, NavigationEdit{Rating: row.ContentRating, Primary: in.Primary, Secondary: in.Secondary,
				Tags: in.Tags, Actor: actor, Reason: "Catalog taxonomy edit"})
			return ManagementResult{Target: p.PublicID, Revision: p.Revision, CollectSite: collect}, err
		}
		return ManagementResult{Target: row.PublicID, Revision: row.Revision, CollectSite: collect}, nil
	})
}

type GameManagementEdit struct {
	ShowcaseEligible *bool              `json:"showcase_eligible,omitempty"`
	Information      *GameInformation   `json:"information,omitempty"`
	Sources          []Source           `json:"sources,omitempty"`
	Slug             string             `json:"slug"`
	SteamAppID       string             `json:"steam_app_id,omitempty"`
	Localizations    []Localization     `json:"localizations"`
	Revision         int64              `json:"revision"`
	TextAdoptions    []GameTextAdoption `json:"text_adoptions,omitempty"`
}

func (s *Service) SaveManagementGame(ctx context.Context, id string, in GameManagementEdit) (ManagementResult, error) {
	var row dbgen.Game
	var err error
	data := GameInput{Editorial: Editorial{Slug: in.Slug, Localizations: in.Localizations}, Sources: in.Sources, Information: in.Information}
	if id == "" {
		if in.Revision != 0 || len(in.Localizations) == 0 || len(in.TextAdoptions) > 0 {
			return ManagementResult{}, ErrInvalid
		}
		if data.Slug == "" {
			data.Slug = NewGameSlug(data.Localizations)
		}
		data.ShowcaseEligible = in.ShowcaseEligible != nil && *in.ShowcaseEligible
		row, err = s.CreateGame(ctx, data)
	} else {
		if in.SteamAppID != "" || in.Localizations == nil {
			return ManagementResult{}, ErrInvalid
		}
		row, err = write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (dbgen.Game, error) {
			g, e := q.LockGamePublicID(ctx, id)
			if e != nil {
				return g, e
			}
			if in.Slug == "" {
				in.Slug = g.Slug
				if g.DraftSlug.Valid {
					in.Slug = g.DraftSlug.String
				}
			}
			next, err := s.saveGameDraft(ctx, q, g, in)
			if err != nil {
				return next, err
			}
			next, err = saveGameEditorial(ctx, q, next, in, g.Revision)
			if err == nil && in.ShowcaseEligible != nil && *in.ShowcaseEligible != g.ShowcaseEligible {
				err = q.SetGameShowcaseEligible(ctx, dbgen.SetGameShowcaseEligibleParams{ID: g.ID, ShowcaseEligible: *in.ShowcaseEligible})
			}
			return next, err
		})
	}
	return ManagementResult{Target: row.PublicID, Revision: row.Revision}, err
}

func (s *Service) CorrectGameSources(ctx context.Context, id string, rev int64, src []Source, decision PublicationDecision) (ManagementResult, error) {
	if !decision.Valid() || src == nil {
		return ManagementResult{}, ErrInvalid
	}
	sources, err := normalizeSources(src)
	if err != nil {
		return ManagementResult{}, err
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		row, err := q.LockGamePublicID(ctx, id)
		if err != nil {
			return ManagementResult{}, err
		}
		if err := editable(rev, row.Revision, row.Status); err != nil {
			return ManagementResult{}, err
		}
		if row.Status != Draft {
			return ManagementResult{}, ErrConflict
		}
		row, err = editGameSources(ctx, q, row, sources, rev)
		return ManagementResult{Target: row.PublicID, Revision: row.Revision}, err
	})
}

func ManagementSearch(q string) bool {
	return validText(q, 0, 100, false) && q == strings.TrimSpace(q)
}

func ManagementConflict(err error) bool {
	return errors.Is(err, ErrConflict)
}

func ManagementMissing(err error) bool {
	return errors.Is(err, pgx.ErrNoRows) || errors.Is(err, ErrNotFound)
}
