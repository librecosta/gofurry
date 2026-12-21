package platform

import (
	"encoding/base64"
	"testing"
)

func TestAvatarEnvironments(t *testing.T) {
	a := AvatarConfig{
		EdgeBaseURL: "https://edge-dev.gofurry.com",
		SigningKey:  base64.RawURLEncoding.EncodeToString(make([]byte, 32)),
		Storage: StorageConfig{
			Endpoint: "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com", Region: "auto",
			Bucket: "gofurry-user-public-dev", PublicBaseURL: "https://usercontent-dev.gofurry.com",
			AccessKeyID: "fixture", SecretAccessKey: "fixture",
		},
	}
	local, secure := &IdentityConfig{LoopbackHTTP: true}, &IdentityConfig{}
	if !a.valid(local) || a.valid(nil) {
		t.Fatal("account configuration")
	}
	a.Storage.Bucket = "gofurry-user-public"
	if a.valid(secure) {
		t.Fatal("mixed buckets")
	}
	a.EdgeBaseURL = "https://edge.gofurry.com"
	a.Storage.PublicBaseURL = "https://usercontent.gofurry.com"
	if a.valid(local) || !a.valid(secure) {
		t.Fatal("production origin")
	}
	a.Storage = StorageConfig{Bucket: "gofurry-user-public-dev", Endpoint: "http://127.0.0.1:8787", Region: "auto", AccessKeyID: "local", SecretAccessKey: "local"}
	a.Storage.PublicBaseURL = a.Storage.Endpoint + "/" + a.Storage.Bucket
	a.EdgeBaseURL = a.Storage.Endpoint
	if !a.valid(local) || a.valid(secure) {
		t.Fatal("loopback required")
	}
	a.SigningKey = "short"
	if a.valid(local) {
		t.Fatal("invalid signing key")
	}
}
