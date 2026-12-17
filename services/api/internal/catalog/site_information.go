package catalog

import (
	"context"
	json "encoding/json/v2"
	"regexp"
	"slices"
	"strings"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"golang.org/x/text/language"
)

const SiteLanguageLimit = 64

var languageSyntax = regexp.MustCompile(`^[A-Za-z]{1,8}(-[A-Za-z0-9]{1,8})*$`)
var linkKindSyntax = regexp.MustCompile(`^[a-z][a-z0-9_]{0,31}$`)

type SiteAccess struct {
	Content      string `json:"content"`
	Registration string `json:"registration"`
}

type SiteOfficialLink struct {
	Kind string `json:"kind"`
	URL  string `json:"url"`
	EN   string `json:"en,omitempty"`
	ZH   string `json:"zh,omitempty"`
}

type SiteInformation struct {
	SupportedLanguages []string           `json:"supported_languages,omitempty"`
	Access             *SiteAccess        `json:"access,omitempty"`
	OfficialLinks      []SiteOfficialLink `json:"official_links,omitempty"`
}

// SiteLanguages canonicalizes operator-confirmed language tags, keeping their order.
func SiteLanguages(raw []string) ([]string, error) {
	if raw == nil {
		return nil, nil
	}
	if len(raw) > SiteLanguageLimit {
		return nil, ErrInvalid
	}
	result := make([]string, 0, len(raw))
	for _, code := range raw {
		code = strings.TrimSpace(code)
		if len(code) > 63 || !languageSyntax.MatchString(code) {
			return nil, ErrInvalid
		}
		tag, err := language.Parse(code)
		if err != nil {
			return nil, ErrInvalid
		}
		if value := tag.String(); !slices.Contains(result, value) {
			result = append(result, value)
		}
	}
	return result, nil
}

func saveSiteInformation(ctx context.Context, q *dbgen.Queries, site uuid.UUID, in SiteManagementEdit) error {
	langs, err := SiteLanguages(in.SupportedLanguages)
	if err != nil {
		return err
	}
	p := dbgen.UpdateSiteInformationParams{SiteID: site, Languages: langs}
	if access := in.Access; access != nil {
		if !slices.Contains([]string{"unknown", "public", "account", "restricted"}, access.Content) ||
			!slices.Contains([]string{"unknown", "open", "invite", "closed", "not_applicable"}, access.Registration) {
			return ErrInvalid
		}
		p.Content = pgtype.Text{String: access.Content, Valid: true}
		p.Registration = pgtype.Text{String: access.Registration, Valid: true}
	}
	if in.OfficialLinks != nil {
		links, err := normalizeOfficialLinks(in.OfficialLinks)
		if err != nil {
			return err
		}
		p.Links, err = json.Marshal(links)
		if err != nil {
			return err
		}
	}
	return q.UpdateSiteInformation(ctx, p)
}

func readSiteInformation(languages []string, content, registration string, raw []byte) (SiteInformation, error) {
	info := SiteInformation{SupportedLanguages: languages, Access: &SiteAccess{Content: content, Registration: registration}}
	if err := json.Unmarshal(raw, &info.OfficialLinks); err != nil {
		return info, err
	}
	return info, nil
}

func normalizeOfficialLinks(links []SiteOfficialLink) ([]SiteOfficialLink, error) {
	links = slices.Clone(links)
	if len(links) > 24 {
		return nil, ErrInvalid
	}
	for i := range links {
		link := &links[i]
		link.Kind, link.EN, link.ZH = strings.TrimSpace(link.Kind), strings.TrimSpace(link.EN), strings.TrimSpace(link.ZH)
		address, err := normalizeEditorialURL(strings.TrimSpace(link.URL))
		link.URL = address
		if err != nil || !linkKindSyntax.MatchString(link.Kind) || link.Kind == "custom" && link.EN == "" && link.ZH == "" ||
			!validText(link.EN, 0, 100, false) || !validText(link.ZH, 0, 100, false) {
			return nil, ErrInvalid
		}
	}
	return links, nil
}
