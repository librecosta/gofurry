package catalog

import (
	"net/netip"
	"net/url"
	"strings"
	"unicode"
)

// ProfileWebsite checks a user-supplied destination without resolving or fetching it.
// Keep the same IDNA, port and credential restrictions as other published links.
func ProfileWebsite(input string) (string, error) {
	if strings.ContainsFunc(input, func(r rune) bool { return unicode.IsControl(r) || unicode.Is(unicode.Cf, r) }) {
		return "", ErrInvalid
	}
	raw := strings.TrimSpace(input)
	if raw == "" {
		return "", nil
	}
	if len(raw) > 2048 || strings.HasPrefix(raw, "/") || strings.Contains(raw, "\\") {
		return "", ErrInvalid
	}
	if !strings.HasPrefix(strings.ToLower(raw), "https://") && !strings.HasPrefix(strings.ToLower(raw), "http://") {
		raw = "https://" + raw
	}
	address, e := normalizeEditorialURL(raw)
	if e != nil {
		return "", e
	}
	u, e := url.Parse(address)
	if e != nil || u.User != nil {
		return "", ErrInvalid
	}
	host := u.Hostname()
	if _, e = netip.ParseAddr(host); e != nil {
		last := host[strings.LastIndexByte(host, '.')+1:]
		if !strings.Contains(host, ".") || strings.Trim(last, "0123456789") == "" || strings.HasPrefix(last, "0x") {
			return "", ErrInvalid
		}
	}
	return address, nil
}
