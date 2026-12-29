package platform

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestGallerySigningConfig(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.yaml")
	key := base64.RawURLEncoding.EncodeToString([]byte(strings.Repeat("k", 32)))
	vault := strings.Repeat("A", 43)
	config := validYAML + "identity:\n  vault_key: " + vault + "\n  loopback_http: true\ngallery:\n  environment: development\n  upload_signing_key: " + key + "\n"
	read := func(data string) error {
		if err := os.WriteFile(path, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
		_, err := LoadConfig(path)
		return err
	}
	if err := read(config); err != nil {
		t.Fatal(err)
	}
	private := config + `  storage:
    endpoint: https://00000000000000000000000000000000.r2.cloudflarestorage.com
    region: auto
    bucket: gofurry-user-private-dev
    access_key_id: example
    secret_access_key: example
`
	if err := read(private); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{
		strings.Replace(private, "private-dev", "private", 1),
		strings.Replace(private, "private-dev", "public-dev", 1),
		strings.Replace(private, "region: auto", "region: invalid", 1),
		private + "    public_base_url: https://example.org\n",
		strings.Replace(config, "development", "production", 1),
		strings.Replace(config, "development", "unknown", 1),
		strings.Replace(config, key, vault, 1),
		strings.Replace(config, key, "invalid", 1),
	} {
		if read(bad) == nil {
			t.Fatal("invalid gallery configuration accepted")
		}
	}
	g := GalleryConfig{SigningKey: key, Environment: "development"}
	a := AvatarConfig{SigningKey: key, Storage: StorageConfig{Bucket: "gofurry-user-public-dev"}}
	if g.valid(&IdentityConfig{VaultKey: vault}, &a) || g.valid(nil, nil) {
		t.Fatal("shared avatar key or missing identity accepted")
	}
}
