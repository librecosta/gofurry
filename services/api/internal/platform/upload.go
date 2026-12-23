package platform

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"regexp"
)

type GalleryConfig struct {
	Storage     *StorageConfig `mapstructure:"storage" json:"-"`
	Environment string         `mapstructure:"environment"`
	SigningKey  string         `mapstructure:"upload_signing_key" json:"-"`
}

// UploadKey returns nil for disabled or malformed Gallery authorization.
func (g *GalleryConfig) UploadKey() []byte {
	if g == nil || (g.Environment != "development" && g.Environment != "production") || len(g.SigningKey) != 43 {
		return nil
	}
	key, err := base64.RawURLEncoding.Strict().DecodeString(g.SigningKey)
	if err != nil || len(key) != 32 {
		return nil
	}
	return key
}

func (g GalleryConfig) valid(identity *IdentityConfig, avatar *AvatarConfig) bool {
	if s := g.Storage; s != nil {
		bucket := "gofurry-user-private"
		if g.Environment == "development" {
			bucket += "-dev"
		}
		if s.Bucket != bucket || s.PublicBaseURL != "" || s.CAFile != "" || s.Region != "auto" || s.AccessKeyID == "" || s.SecretAccessKey == "" ||
			!regexp.MustCompile(`^https://[a-f0-9]{32}\.r2\.cloudflarestorage\.com$`).MatchString(s.Endpoint) {
			return false
		}
	}
	return identity != nil && g.UploadKey() != nil && g.SigningKey != identity.VaultKey &&
		(avatar == nil || (g.SigningKey != avatar.SigningKey && g.Environment == avatar.Environment())) &&
		(g.Environment != "production" || !identity.LoopbackHTTP)
}

// SignUpload appends the Edge protocol MAC to a purpose-specific ASCII payload.
func SignUpload(key []byte, payload string) string {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(payload))
	return payload + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}
