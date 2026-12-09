package catalog

import (
	"context"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type siteInputError string

func (e siteInputError) Error() string { return string(e) }
func (e siteInputError) Unwrap() error { return ErrInvalid }

const (
	ErrSiteNameRequired      = siteInputError("site needs a name")
	ErrSiteAddressRequired   = siteInputError("site needs a primary URL")
	ErrSiteAddressInvalid    = siteInputError("site primary URL is invalid")
	ErrSiteCategoryRequired  = siteInputError("site needs a primary category")
	ErrSiteSecondaryConflict = siteInputError("site secondary categories conflict with the primary category")
	ErrSiteReviewRequired    = siteInputError("site needs a reviewed content rating")
)

type SiteAddressConflict struct{ PublicID string }

func (e SiteAddressConflict) Error() string { return "site address already exists: " + e.PublicID }
func (e SiteAddressConflict) Unwrap() error { return ErrConflict }

type SiteAddressHistory struct{ PublicID string }

func (e SiteAddressHistory) Error() string { return "site address has history: " + e.PublicID }
func (e SiteAddressHistory) Unwrap() error { return ErrConflict }

var explicitURLScheme = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9+.-]*://`)

func normalizeSiteIntakeAddress(addresses []Address) ([]Address, *url.URL, error) {
	for i, address := range addresses {
		if address.Kind != "primary" {
			continue
		}
		raw := strings.TrimSpace(address.URL)
		if raw == "" {
			break
		}
		if !explicitURLScheme.MatchString(raw) {
			raw = "https://" + raw
		}
		normalized, err := normalizeURL(raw)
		if err != nil {
			return nil, nil, ErrSiteAddressInvalid
		}
		parsed, err := url.Parse(normalized)
		if err != nil {
			return nil, nil, ErrSiteAddressInvalid
		}
		addresses = slices.Clone(addresses)
		addresses[i].URL = normalized
		return addresses, parsed, nil
	}
	return nil, nil, ErrSiteAddressRequired
}

func siteIntakeSlug(u *url.URL) string {
	host := u.Hostname()
	if first, rest, ok := strings.Cut(host, "."); ok &&
		(first == "www" || strings.HasPrefix(first, "www") && decimal.MatchString(first[3:])) {
		host = rest
	}
	slug := strings.Join(strings.FieldsFunc(host, func(r rune) bool {
		return !(r >= 'a' && r <= 'z' || r >= '0' && r <= '9')
	}), "-")
	if len(slug) > 80 {
		slug = strings.TrimRight(slug[:80], "-")
	}
	if slug == "" {
		return "site"
	}
	return slug
}

func siteAddressCandidates(u *url.URL) (string, []string) {
	value := *u
	u = &value
	// Account for the equivalent root forms and preserve business paths and queries.
	root := u.EscapedPath() == "" || u.EscapedPath() == "/"
	if root {
		u.Path = ""
	}
	key := strings.TrimPrefix(u.String(), u.Scheme+":")
	var candidates []string
	for _, scheme := range []string{"http", "https"} {
		candidate := *u
		candidate.Scheme = scheme
		candidates = append(candidates, candidate.String())
		if root {
			candidate.Path = "/"
			candidates = append(candidates, candidate.String())
		}
	}
	return key, candidates
}

// SiteSearchAddress derives candidate keys with the same equivalence as address ownership.
func SiteSearchAddress(raw string) (urls, origins []string, hostname string) {
	absolute := explicitURLScheme.MatchString(raw)
	if !absolute {
		if !strings.ContainsAny(raw, ".[") {
			return nil, nil, ""
		}
		candidate, err := url.Parse("https://" + raw)
		if err != nil {
			return nil, nil, ""
		}
		scheme := "https://"
		if candidate.Port() == "80" {
			scheme = "http://"
		}
		raw = scheme + raw
	}
	normalized, err := normalizeURL(raw)
	if err != nil {
		return nil, nil, ""
	}
	u, err := url.Parse(normalized)
	if err != nil {
		return nil, nil, ""
	}
	_, urls = siteAddressCandidates(u)
	if (u.Path == "" || u.Path == "/") && u.RawQuery == "" && !u.ForceQuery {
		if !absolute && u.Port() == "" {
			hostname = u.Hostname()
		} else {
			origins = []string{"http://" + u.Host, "https://" + u.Host}
		}
	}
	return urls, origins, hostname
}

// ManagementSiteAddressOwners uses the same equivalent URLs as the write path.
func (s *Service) ManagementSiteAddressOwners(ctx context.Context, raw string) ([]dbgen.SiteAddressOwnersRow, error) {
	_, address, err := normalizeSiteIntakeAddress([]Address{{Kind: "primary", URL: raw}})
	if err != nil {
		return nil, err
	}
	_, candidates := siteAddressCandidates(address)
	return dbgen.New(s.pool).SiteAddressOwners(ctx, dbgen.SiteAddressOwnersParams{Urls: candidates})
}

func checkSiteAddresses(ctx context.Context, q *dbgen.Queries, siteID uuid.UUID, addresses []Address, requireHistoryApproval bool) error {
	byKey := make(map[string][]string, len(addresses))
	for _, address := range addresses {
		u, err := url.Parse(address.URL)
		if err != nil {
			return ErrSiteAddressInvalid
		}
		key, candidates := siteAddressCandidates(u)
		byKey[key] = candidates
	}
	keys := make([]string, 0, len(byKey))
	for key := range byKey {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	for _, key := range keys {
		if err := q.LockSiteAddress(ctx, key); err != nil {
			return err
		}
	}
	var history string
	for _, key := range keys {
		owners, err := q.SiteAddressOwners(ctx, dbgen.SiteAddressOwnersParams{SiteID: siteID, Urls: byKey[key]})
		if err != nil {
			return err
		}
		for _, owner := range owners {
			if owner.Current {
				return SiteAddressConflict{PublicID: owner.PublicID}
			}
			if history == "" {
				history = owner.PublicID
			}
		}
	}
	if requireHistoryApproval && history != "" {
		return SiteAddressHistory{PublicID: history}
	}
	return nil
}

func configuredSiteAddresses(ctx context.Context, q *dbgen.Queries, id uuid.UUID) ([]Address, error) {
	rows, err := q.ManagementSiteAddresses(ctx, id)
	if err != nil {
		return nil, err
	}
	addresses := make([]Address, 0, len(rows))
	for _, row := range rows {
		addresses = append(addresses, Address{URL: row.Url, Kind: row.Kind})
	}
	return addresses, nil
}

func sameSiteAddresses(left, right []Address) bool {
	return len(left) == len(right) && !slices.ContainsFunc(left, func(address Address) bool {
		return !slices.Contains(right, address)
	})
}

func (s *Service) CreateSite(ctx context.Context, in SiteInput) (dbgen.Site, error) {
	return s.createSite(ctx, in, false)
}

func (s *Service) createSite(ctx context.Context, in SiteInput, requireHistoryApproval bool) (dbgen.Site, error) {
	var err error
	in.Editorial, err = normalizeEditorial(in.Editorial, "")
	if err != nil {
		return dbgen.Site{}, err
	}
	in.Addresses, err = normalizeAddresses(in.Addresses)
	if err != nil {
		return dbgen.Site{}, err
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (dbgen.Site, error) {
		id := uuid.NewV7()
		if err := checkSiteAddresses(ctx, q, id, in.Addresses, requireHistoryApproval); err != nil {
			return dbgen.Site{}, err
		}
		row, err := create(s, func(publicID string) (dbgen.Site, error) {
			return q.CreateSite(ctx, dbgen.CreateSiteParams{ID: id, PublicID: publicID, Slug: in.Slug})
		})
		if err != nil {
			return row, err
		}
		return row, saveSiteContent(ctx, q, row.ID, in)
	})
}

func (s *Service) EditSite(ctx context.Context, id uuid.UUID, revision int64, in SiteInput) (dbgen.Site, error) {
	return s.editSite(ctx, id, revision, in, "", nil)
}

func (s *Service) editSite(ctx context.Context, id uuid.UUID, revision int64, in SiteInput, operatingAfter string, collect *bool) (dbgen.Site, error) {
	var err error
	in.Addresses, err = normalizeAddresses(in.Addresses)
	if err != nil {
		return dbgen.Site{}, err
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (dbgen.Site, error) {
		row, err := q.LockSite(ctx, id)
		if err != nil {
			return row, err
		}
		if err = editable(revision, row.Revision, row.Status); err != nil {
			return row, err
		}
		previous, err := configuredSiteAddresses(ctx, q, id)
		if err != nil {
			return row, err
		}
		if operatingAfter == "" {
			operatingAfter = row.OperatingStatus
		}
		addressesChanged := !sameSiteAddresses(previous, in.Addresses)
		claim := operatingAfter != SiteOperatingClosed && (addressesChanged || row.OperatingStatus == SiteOperatingClosed)
		if claim {
			if err := checkSiteAddresses(ctx, q, id, in.Addresses, false); err != nil {
				return row, err
			}
		}
		in.Editorial, err = normalizeEditorial(in.Editorial, row.Slug)
		if err != nil {
			return row, err
		}
		if err = saveSiteContent(ctx, q, id, in); err != nil {
			return row, err
		}
		if claim {
			opened, err := q.OpenSiteAddressPeriods(ctx, id)
			if err != nil {
				return row, err
			}
			if collect != nil {
				*collect = opened > 0 || slices.ContainsFunc(in.Addresses, func(address Address) bool {
					return row.OperatingStatus == SiteOperatingClosed || !slices.Contains(previous, address)
				})
			}
		}
		if row.Status == Published {
			if err := requireSitePresentation(ctx, q, id); err != nil {
				return row, err
			}
		}
		return q.UpdateSite(ctx, dbgen.UpdateSiteParams{ID: id, Slug: in.Slug})
	})
}

func (s *Service) SetSiteStatus(ctx context.Context, id uuid.UUID, revision int64, desired string) (dbgen.Site, error) {
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (dbgen.Site, error) {
		row, err := q.LockSite(ctx, id)
		if err != nil {
			return row, err
		}
		if err = editable(revision, row.Revision, row.Status); err != nil {
			return row, err
		}
		if err = canChange(row.Status, desired); err != nil {
			return row, err
		}
		action := "publish"
		if desired == Archived {
			action = "archive"
		} else if row.PublishedAt.Valid {
			action = "restore"
		}
		return changeSiteVisibility(ctx, q, row, action, PublicationDecision{Actor: "catalog", Reason: "Explicit editorial status change"})
	})
}

func requireSitePublication(ctx context.Context, q *dbgen.Queries, site dbgen.Site) error {
	if err := requireSitePresentation(ctx, q, site.ID); err != nil {
		return err
	}
	if !site.PrimaryCategory.Valid {
		return ErrSiteCategoryRequired
	}
	if !reviewedRating(site.ContentRating) {
		return ErrSiteReviewRequired
	}
	return nil
}

func requireSitePresentation(ctx context.Context, q *dbgen.Queries, id uuid.UUID) error {
	fields, err := q.SitePublicationFields(ctx, id)
	if err != nil {
		return err
	}
	switch {
	case !fields.HasName:
		return ErrSiteNameRequired
	case !fields.HasAddress:
		return ErrSiteAddressRequired
	}
	return nil
}

func saveSiteContent(ctx context.Context, q *dbgen.Queries, id uuid.UUID, in SiteInput) error {
	locales := make([]string, 0, len(in.Localizations))
	for _, localization := range in.Localizations {
		locales = append(locales, localization.Locale)
	}
	if err := q.RemoveOmittedSiteLocalizations(ctx, dbgen.RemoveOmittedSiteLocalizationsParams{SiteID: id, Locales: locales}); err != nil {
		return err
	}
	for _, localization := range in.Localizations {
		if err := q.AddSiteLocalization(ctx, dbgen.AddSiteLocalizationParams{
			SiteID: id, Locale: localization.Locale, Name: localization.Name, Summary: localization.Summary,
		}); err != nil {
			return err
		}
	}
	urls := make([]string, 0, len(in.Addresses))
	var primary string
	for _, address := range in.Addresses {
		urls = append(urls, address.URL)
		if address.Kind == "primary" {
			primary = address.URL
		}
	}
	if err := q.DisableSiteAddresses(ctx, dbgen.DisableSiteAddressesParams{SiteID: id, Urls: urls, PrimaryUrl: primary}); err != nil {
		return err
	}
	for _, address := range in.Addresses {
		if err := q.SaveSiteAddress(ctx, dbgen.SaveSiteAddressParams{ID: uuid.NewV7(), SiteID: id, Url: address.URL, Kind: address.Kind}); err != nil {
			return err
		}
	}
	return nil
}
