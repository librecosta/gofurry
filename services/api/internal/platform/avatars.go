package platform

import (
	"encoding/base64"
	"net"
	"net/url"
	"regexp"
)

// Public user media has separate authority from editorial assets.
type AvatarConfig struct {
	Storage     StorageConfig `mapstructure:"storage"`
	EdgeBaseURL string        `mapstructure:"edge_base_url"`
	SigningKey  string        `mapstructure:"upload_signing_key" json:"-"`
}

func (a AvatarConfig) Environment() string {
	if a.Storage.Bucket == "gofurry-user-public-dev" {
		return "development"
	}
	return "production"
}

func localOrigin(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == "http" && raw == "http://"+u.Host && u.Port() != "" && net.ParseIP(u.Hostname()).IsLoopback()
}

func (a AvatarConfig) valid(identity *IdentityConfig) bool {
	key, err := base64.RawURLEncoding.Strict().DecodeString(a.SigningKey)
	s := a.Storage
	if identity == nil || err != nil || len(key) != 32 || len(a.SigningKey) != 43 || a.SigningKey == identity.VaultKey ||
		s.Region != "auto" || s.AccessKeyID == "" || s.SecretAccessKey == "" || s.CAFile != "" {
		return false
	}
	if identity.LoopbackHTTP && localOrigin(s.Endpoint) {
		return s.Bucket == "gofurry-user-public-dev" && localOrigin(a.EdgeBaseURL) &&
			s.PublicBaseURL == s.Endpoint+"/"+s.Bucket && s.AccessKeyID == "local" && s.SecretAccessKey == "local"
	}
	if !regexp.MustCompile(`^https://[a-f0-9]{32}\.r2\.cloudflarestorage\.com$`).MatchString(s.Endpoint) {
		return false
	}
	switch s.Bucket {
	case "gofurry-user-public-dev":
		return a.EdgeBaseURL == "https://edge-dev.gofurry.com" && s.PublicBaseURL == "https://usercontent-dev.gofurry.com"
	case "gofurry-user-public":
		return !identity.LoopbackHTTP && a.EdgeBaseURL == "https://edge.gofurry.com" && s.PublicBaseURL == "https://usercontent.gofurry.com"
	}
	return false
}
