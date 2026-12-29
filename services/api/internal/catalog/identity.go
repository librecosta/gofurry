package catalog

import (
	"crypto/rand"
	"encoding/base32"
	"errors"
	"net"
	"net/netip"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/net/idna"
)

var (
	ErrInvalid     = errors.New("invalid catalog input")
	ErrNotFound    = errors.New("catalog entity not found")
	ErrConflict    = errors.New("catalog state, revision or source conflict")
	ErrUnavailable = errors.New("catalog unavailable")

	publicEncoding = base32.NewEncoding("0123456789abcdefghjkmnpqrstvwxyz").WithPadding(base32.NoPadding)
	publicPattern  = regexp.MustCompile(`^[0123456789abcdefghjkmnpqrstvwxyz]{16}$`)
	slugPattern    = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	latinLabel     = regexp.MustCompile(`^[A-Za-z0-9 _-]+$`)
	platformCode   = regexp.MustCompile(`^[a-z][a-z0-9_]{0,31}$`)
	dnsLabel       = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`)
	decimal        = regexp.MustCompile(`^[0-9]+$`)
)

const (
	Draft     = "draft"
	Published = "published"
	Archived  = "archived"
)

type Localization struct {
	Locale      string `json:"locale"`
	Name        string `json:"name"`
	Summary     string `json:"summary,omitempty"`
	Description string `json:"description,omitempty"`
}

type Address struct {
	Kind string `json:"kind"`
	URL  string `json:"url"`
}

type Source struct {
	PlatformCode     string `json:"platform_code"`
	ExternalKey      string `json:"external_key,omitempty"`
	ChannelName      string `json:"channel_name,omitempty"`
	Delisted         bool   `json:"delisted,omitzero"`
	FreeDistribution bool   `json:"free_distribution,omitzero"`
	SourceURL        string `json:"source_url,omitempty"`
}

type Editorial struct {
	Slug          string
	Localizations []Localization
}

type SiteInput struct {
	Editorial
	Addresses []Address
}

type GameInput struct {
	Editorial
	Sources          []Source
	Information      *GameInformation
	ShowcaseEligible bool
}

// NewPublicID creates a URL-safe product record ID. It grants no access.
func NewPublicID() string {
	var entropy [10]byte
	rand.Read(entropy[:])
	return publicEncoding.EncodeToString(entropy[:])
}

// NormalizeEditorial validates an editorial candidate with the same rules as writes.
func NormalizeEditorial(input Editorial) (Editorial, error) { return normalizeEditorial(input, "") }

func ValidPublicID(value string) bool { return publicPattern.MatchString(value) }

func normalizeLocalizations(localizations []Localization) ([]Localization, error) {
	if len(localizations) > 2 {
		return nil, ErrInvalid
	}
	localizations = slices.Clone(localizations)
	seen := map[string]bool{}
	for i, l := range localizations {
		l.Name, l.Summary = strings.TrimSpace(l.Name), strings.TrimSpace(l.Summary)
		if (l.Locale != "en" && l.Locale != "zh") || seen[l.Locale] ||
			!validText(l.Name, 1, 160, false) || !validText(l.Summary, 0, 2000, true) {
			return nil, ErrInvalid
		}
		seen[l.Locale] = true
		localizations[i] = l
	}
	return localizations, nil
}

func normalizeEditorial(in Editorial, previousSlug string) (Editorial, error) {
	var err error
	in.Localizations, err = normalizeLocalizations(in.Localizations)
	if err != nil {
		return Editorial{}, err
	}

	slug := strings.TrimSpace(in.Slug)
	if slug == "" {
		slug = previousSlug
	}
	if slug == "" {
		for _, locale := range []string{"en", "zh"} {
			for _, text := range in.Localizations {
				if text.Locale != locale || !latinLabel.MatchString(text.Name) {
					continue
				}
				words := strings.FieldsFunc(text.Name, func(r rune) bool { return r == ' ' || r == '-' || r == '_' })
				candidate := strings.ToLower(strings.Join(words, "-"))
				if len(candidate) <= 80 && slugPattern.MatchString(candidate) {
					in.Slug = candidate
					return in, nil
				}
			}
		}
	}
	if !latinLabel.MatchString(slug) {
		return Editorial{}, ErrInvalid
	}
	in.Slug = strings.ToLower(slug)
	if len(in.Slug) > 80 || !slugPattern.MatchString(in.Slug) {
		return Editorial{}, ErrInvalid
	}
	return in, nil
}

func validText(s string, min, max int, multiline bool) bool {
	if !utf8.ValidString(s) {
		return false
	}
	if count := utf8.RuneCountInString(s); count < min || count > max {
		return false
	}
	for _, r := range s {
		if unicode.IsControl(r) && !(multiline && r == '\n') {
			return false
		}
	}
	return true
}

// NormalizeSiteAddresses validates proposed addresses without writing them.
func NormalizeSiteAddresses(in []Address) ([]Address, error) { return normalizeAddresses(in) }

func normalizeAddresses(in []Address) ([]Address, error) {
	if len(in) > 16 {
		return nil, ErrInvalid
	}
	out := make([]Address, 0, len(in))
	seen := map[string]bool{}
	primary := false
	for _, a := range in {
		address, err := normalizeURL(a.URL)
		if err != nil || seen[address] || (a.Kind != "primary" && a.Kind != "alternate") || (a.Kind == "primary" && primary) {
			return nil, ErrInvalid
		}
		primary = primary || a.Kind == "primary"
		seen[address] = true
		out = append(out, Address{Kind: a.Kind, URL: address})
	}
	return out, nil
}

func normalizeSources(in []Source) ([]Source, error) {
	if len(in) > 16 {
		return nil, ErrInvalid
	}
	out := make([]Source, 0, len(in))
	seen := map[[2]string]bool{}
	for _, s := range in {
		s.PlatformCode = strings.ToLower(strings.TrimSpace(s.PlatformCode))
		s.ExternalKey = strings.TrimSpace(s.ExternalKey)
		s.SourceURL = strings.TrimSpace(s.SourceURL)
		s.ChannelName = strings.TrimSpace(s.ChannelName)
		if !slices.Contains(gameDistributionPlatforms, s.PlatformCode) || !validText(s.ExternalKey, 0, 160, false) || !validText(s.ChannelName, 0, 100, false) {
			return nil, ErrInvalid
		}
		if s.SourceURL != "" {
			var err error
			s.SourceURL = PublicVisitURL(s.SourceURL)
			if s.SourceURL == "" {
				return nil, ErrInvalid
			}
			s.SourceURL, err = normalizeURL(s.SourceURL)
			if err != nil {
				return nil, err
			}
		}
		if s.PlatformCode == "steam" {
			if s.FreeDistribution {
				return nil, ErrInvalid
			}
			if s.SourceURL != "" {
				u, _ := url.Parse(s.SourceURL)
				parts := strings.Split(strings.Trim(u.Path, "/"), "/")
				if u.Host != "store.steampowered.com" || len(parts) < 2 || parts[0] != "app" || s.ExternalKey != "" && s.ExternalKey != parts[1] {
					return nil, ErrInvalid
				}
				s.ExternalKey = parts[1]
			}
			appID, err := strconv.ParseUint(s.ExternalKey, 10, 32)
			if err != nil || appID == 0 || !decimal.MatchString(s.ExternalKey) {
				return nil, ErrInvalid
			}
			s.ExternalKey = strconv.FormatUint(appID, 10)
			steamURL := "https://store.steampowered.com/app/" + s.ExternalKey

			s.SourceURL = steamURL + "/"
		}
		if s.PlatformCode != "steam" && s.SourceURL == "" && s.ExternalKey == "" {
			return nil, ErrInvalid
		}
		if s.PlatformCode != "other" {
			s.ChannelName = ""
		}
		identity := s.ExternalKey
		if s.PlatformCode != "steam" && s.SourceURL != "" {
			identity = s.SourceURL
			s.ExternalKey = ""
		}
		key := [2]string{s.PlatformCode, identity}
		if seen[key] {
			return nil, ErrInvalid
		}
		seen[key] = true
		out = append(out, s)
	}
	slices.SortFunc(out, func(a, b Source) int {
		if byPlatform := strings.Compare(a.PlatformCode, b.PlatformCode); byPlatform != 0 {
			return byPlatform
		}
		if key := strings.Compare(a.ExternalKey, b.ExternalKey); key != 0 {
			return key
		}
		return strings.Compare(a.SourceURL, b.SourceURL)
	})
	return out, nil
}

// Editorial links retain the exact client-side anchor. Source identities and
// acquisition targets always use the fragment-free validator below.
func normalizeEditorialURL(raw string) (string, error) {
	base, fragment, hasFragment := strings.Cut(raw, "#")
	address, err := normalizeURL(base)
	if err != nil || !validText(raw, 1, 2048, false) || strings.ContainsFunc(fragment, unicode.IsSpace) {
		return "", ErrInvalid
	}
	if hasFragment {
		decoded, err := url.PathUnescape(fragment)
		if err != nil || !validText(decoded, 0, 2048, false) || strings.Contains(decoded, "\\") || strings.ContainsFunc(decoded, func(r rune) bool { return unicode.Is(unicode.Cf, r) }) {
			return "", ErrInvalid
		}
		// OAuth callbacks can carry credentials in the fragment or in a hash route.
		for pair := range strings.FieldsFuncSeq(decoded, func(r rune) bool { return r == '?' || r == '&' || r == ';' || r == '#' }) {
			key, _, hasValue := strings.Cut(pair, "=")
			if hasValue && credentialKey(key) {
				return "", ErrInvalid
			}
		}
		address += "#" + fragment
	}
	if len(address) > 2048 {
		return "", ErrInvalid
	}
	return address, nil
}

func normalizeURL(raw string) (string, error) {
	if !validText(raw, 1, 2048, false) || strings.ContainsAny(raw, "#\\") || strings.ContainsFunc(raw, unicode.IsSpace) {
		return "", ErrInvalid
	}
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") ||
		!validText(u.Path, 0, 2048, false) || strings.Contains(u.Path, "\\") {
		return "", ErrInvalid
	}
	// Validate decoded query components without re-encoding them or changing
	// their order, duplicate keys, escaping or use of empty values.
	for pair := range strings.FieldsFuncSeq(u.RawQuery, func(r rune) bool { return r == '&' || r == ';' }) {
		rawName, rawValue, _ := strings.Cut(pair, "=")
		name, nameErr := url.QueryUnescape(rawName)
		value, valueErr := url.QueryUnescape(rawValue)
		if nameErr != nil || valueErr != nil || !validText(name, 0, 2048, false) ||
			!validText(value, 0, 2048, false) || credentialKey(name) {
			return "", ErrInvalid
		}
	}

	host := strings.TrimSuffix(strings.ToLower(u.Hostname()), ".")
	port := u.Port()
	if strings.HasSuffix(u.Host, ":") {
		return "", ErrInvalid
	}
	if port != "" {
		n, err := strconv.ParseUint(port, 10, 16)
		if err != nil || n == 0 {
			return "", ErrInvalid
		}
		port = strconv.FormatUint(n, 10)
		if (u.Scheme == "https" && n == 443) || (u.Scheme == "http" && n == 80) {
			port = ""
		}
	}
	if addr, err := netip.ParseAddr(host); err == nil && addr.Zone() == "" {
		host = addr.String()
		if port == "" && addr.Is6() {
			host = "[" + host + "]"
		}
	} else {
		if strings.ContainsAny(u.Host, "[]") {
			return "", ErrInvalid
		}
		host, err = idna.Lookup.ToASCII(host)
		if err != nil || len(host) > 253 {
			return "", ErrInvalid
		}
		host = strings.ToLower(host)
		for label := range strings.SplitSeq(host, ".") {
			if !dnsLabel.MatchString(label) {
				return "", ErrInvalid
			}
		}
	}
	u.Host = host
	if port != "" {
		u.Host = net.JoinHostPort(host, port)
	}
	canonical := u.String()
	if len(canonical) > 2048 {
		return "", ErrInvalid
	}
	return canonical, nil
}

func credentialKey(key string) bool {
	key = strings.Map(func(r rune) rune {
		if r == '-' || r == '_' || unicode.IsSpace(r) {
			return -1
		}
		return unicode.ToLower(r)
	}, key)
	if strings.HasPrefix(key, "xamz") || strings.HasPrefix(key, "xgoog") {
		return true
	}
	switch key {
	case "password", "passwd", "pwd", "secret", "clientsecret", "authorization", "auth", "credential", "credentials",
		"token", "accesstoken", "idtoken", "refreshtoken", "authtoken", "apikey", "signature", "sig", "sessionid":
		return true
	default:
		return false
	}
}
