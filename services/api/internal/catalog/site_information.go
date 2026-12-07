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
	Paid         bool   `json:"paid"`
}

type SiteOfficialLink struct {
	Kind           string `json:"kind"`
	URL            string `json:"url"`
	EN             string `json:"en,omitempty"`
	ZH             string `json:"zh,omitempty"`
	KeepWhenClosed bool   `json:"keep_when_closed,omitempty"`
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
		p.Paid = pgtype.Bool{Bool: access.Paid, Valid: true}
	}
	if in.OfficialLinks != nil {
		if len(in.OfficialLinks) > 24 {
			return ErrInvalid
		}
		for i := range in.OfficialLinks {
			link := &in.OfficialLinks[i]
			link.Kind, link.EN, link.ZH = strings.TrimSpace(link.Kind), strings.TrimSpace(link.EN), strings.TrimSpace(link.ZH)
			link.URL = PublicVisitURL(strings.TrimSpace(link.URL))
			if link.URL == "" || !linkKindSyntax.MatchString(link.Kind) || link.Kind == "custom" && link.EN == "" && link.ZH == "" ||
				!validText(link.EN, 0, 100, false) || !validText(link.ZH, 0, 100, false) {
				return ErrInvalid
			}
		}
		p.Links, err = json.Marshal(in.OfficialLinks)
		if err != nil {
			return err
		}
	}
	if err := q.UpdateSiteInformation(ctx, p); err != nil {
		return err
	}
	for _, text := range in.Localizations {
		if text.AccessNote == nil {
			continue
		}
		note := strings.TrimSpace(*text.AccessNote)
		if !validText(note, 0, 400, true) || htmlOpening.MatchString(note) {
			return ErrInvalid
		}
		if err := q.UpdateSiteAccessNote(ctx, dbgen.UpdateSiteAccessNoteParams{SiteID: site, Locale: text.Locale, AccessNote: note}); err != nil {
			return err
		}
	}
	return nil
}

func readSiteInformation(languages []string, content, registration string, paid bool, raw []byte, closed bool) (SiteInformation, error) {
	info := SiteInformation{SupportedLanguages: languages, Access: &SiteAccess{Content: content, Registration: registration, Paid: paid}}
	if err := json.Unmarshal(raw, &info.OfficialLinks); err != nil {
		return info, err
	}
	if closed {
		info.OfficialLinks = slices.DeleteFunc(info.OfficialLinks, func(link SiteOfficialLink) bool { return !link.KeepWhenClosed })
	}
	return info, nil
}
