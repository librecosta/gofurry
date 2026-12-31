package platform

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"regexp"
)

type GalleryConfig struct {
	EdgeBaseURL    string         `mapstructure:"edge_base_url"`
	CleanupWorkers int            `mapstructure:"cleanup_workers"`
	CleanupBatches int            `mapstructure:"cleanup_batches"`
	Storage        *StorageConfig `mapstructure:"storage" json:"-"`
	Environment    string         `mapstructure:"environment"`
	SigningKey     string         `mapstructure:"upload_signing_key" json:"-"`
}

// CleanupLimits bounds work across the shared environment lease.
func (g *GalleryConfig) CleanupLimits() (workers, batches int) {
	workers, batches = 6, 4
	if g != nil {
		if g.CleanupWorkers > 0 {
			workers = g.CleanupWorkers
		}
		if g.CleanupBatches > 0 {
			batches = g.CleanupBatches
		}
	}
	return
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
	if g.EdgeBaseURL != "" && (identity == nil || !identity.LoopbackHTTP || g.Environment != "development" || avatar == nil || avatar.EdgeBaseURL != g.EdgeBaseURL || !localOrigin(g.EdgeBaseURL)) {
		return false
	}
	if g.CleanupWorkers < 0 || g.CleanupWorkers > 8 || g.CleanupBatches < 0 || g.CleanupBatches > 8 {
		return false
	}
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
