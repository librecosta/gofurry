package catalog

import (
	"net/url"
	"strings"
)

// SubmissionIdentifier only normalizes input. It must never contact the host.
func SubmissionIdentifier(kind, raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if kind == "site" {
		return normalizeURL(raw)
	}
	id := raw
	if !validAppID(id) {
		u, err := url.Parse(raw)
		if err != nil || u.User != nil || (u.Scheme != "https" && u.Scheme != "http") || !strings.EqualFold(u.Host, "store.steampowered.com") || u.RawPath != "" && strings.Contains(strings.ToLower(u.RawPath), "%2f") {
			return "", ErrInvalid
		}
		parts := strings.Split(strings.TrimSuffix(u.Path, "/"), "/")
		if len(parts) < 3 || len(parts) > 4 || parts[1] != "app" || !validAppID(parts[2]) {
			return "", ErrInvalid
		}
		id = parts[2]
	}
	return id, nil
}
