package platform

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const validYAML = "server:\n  address: 127.0.0.1:17321\nlogging:\n  slow_request: 1s\n"

func TestRuntimeExamples(t *testing.T) {
	if _, err := LoadConfig("../../../../config.example.yaml"); err != nil {
		t.Fatal(err)
	}
	production, err := os.ReadFile("../../../../deploy/compose/config.example.yaml")
	if err != nil {
		t.Fatal(err)
	}
	config := string(production)
	for i, placeholder := range []string{"base64url-32-byte-web-token", "base64url-32-byte-admin-token",
		"distinct-inventory-token", "distinct-product-results-token", "base64url-32-byte-interaction-key"} {
		token := base64.RawURLEncoding.EncodeToString([]byte(strings.Repeat(string(rune('a'+i)), 32)))
		config = strings.ReplaceAll(config, "<"+placeholder+">", token)
	}
	file := filepath.Join(t.TempDir(), "production.yaml")
	if err := os.WriteFile(file, []byte(config), 0600); err != nil {
		t.Fatal(err)
	}
	cfg, err := LoadConfig(file)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Server.WebReadToken == "" || cfg.Management == nil || cfg.Management.Address != "172.29.96.3:17324" || cfg.Harvest == nil {
		t.Fatal("production configuration must use authenticated Web reads and private management with Harvest")
	}
}

func TestConfigSingleSource(t *testing.T) {
	t.Setenv("API_ADDR", "bad-env-address")
	t.Setenv("APP_ENV", "bad-env-mode")
	path := filepath.Join(t.TempDir(), "explicit.yaml")
	for _, tc := range []struct {
		name, data string
		valid      bool
	}{
		{"single product", validYAML, true},
		{"missing production web token", strings.Replace(validYAML, "127.0.0.1", "0.0.0.0", 1), false},
		{"retired content preview", strings.Replace(validYAML, "server:", "server:\n  nsfw_preview: true", 1), false},
		{"retired deployment metadata", validYAML + "deployment:\n  region: INTL\n", false},
		{"invalid environment", strings.Replace(validYAML, "server:", "server:\n  environment: development", 1), false},
		{"unknown option", validYAML + "nsfw: true\n", false},
		{"test gate", validYAML + "d4: {}\n", false},
		{"development launcher", validYAML + "development: {}\n", false},
		{"empty unknown", validYAML + "fixture: {}\n", false},
		{"maintenance credential", validYAML + "database:\n  migration_url: rejected-maintenance-value\n", false},
		{"unknown nested option", strings.Replace(validYAML, "server:", "server:\n  nsfw: true", 1), false},
		{"invalid port", strings.ReplaceAll(validYAML, "17321", "70000"), false},
		{"invalid duration", strings.ReplaceAll(validYAML, "1s", "0s"), false},
		{"duplicate", validYAML + "server: {}\n", false},
		{"invalid YAML", "server: [", false},
		{"suggestions disabled", validYAML + "search_suggestions:\n  enabled: false\n", true},
		{"suggestions enabled", validYAML + "search_suggestions:\n  enabled: true\n", true},
		{"removed allowlist rejected", validYAML + "search_suggestions:\n  cn_allowlist: [golang tutorial]\n", false},
		{"invalid proxy", validYAML + "search_suggestions:\n  proxy_url: file:///private\n", false},
		{"proxy endpoint path", validYAML + "search_suggestions:\n  proxy_url: https://proxy.example/api?q=x\n", false},
		{"Valkey ACL", validYAML + "valkey:\n  state:\n    address: valkey.example:6379\n    username: dev\n    password: yaml-secret\n    db: 0\n", true},
		{"Valkey invalid address", validYAML + "valkey:\n  state:\n    address: https://valkey.example\n", false},
		{"Valkey invalid DB", validYAML + "valkey:\n  state:\n    address: valkey.example:6379\n    db: -1\n", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if err := os.WriteFile(path, []byte(tc.data), 0600); err != nil {
				t.Fatal(err)
			}
			cfg, err := LoadConfig(path)
			if (err == nil) != tc.valid {
				t.Fatalf("valid=%v, error=%v", tc.valid, err)
			}
			if tc.valid && cfg.ProbeURL() != "http://127.0.0.1:17321/readyz" {
				t.Fatal(cfg.ProbeURL())
			}
			if tc.valid && !strings.Contains(tc.data, "enabled: false") && !cfg.SearchSuggestions.Enabled {
				t.Fatal("suggestions must default on for GoFurry")
			}
			if tc.valid && cfg.Valkey != nil {
				encoded, _ := MarshalJSON(cfg.Valkey)
				if strings.Contains(string(encoded), "yaml-secret") {
					t.Fatal("Valkey password was serialized")
				}
			}
		})
	}
	if _, err := LoadConfig(""); err == nil {
		t.Fatal("missing explicit path accepted")
	}
	if _, err := LoadConfig(path + "-absent"); err == nil {
		t.Fatal("missing file accepted")
	}
}

func TestProbeUsesConfiguredPort(t *testing.T) {
	for _, address := range []string{"0.0.0.0:17321", "[::]:17321"} {
		var cfg Config
		cfg.Server.Address = address
		if !strings.HasSuffix(cfg.ProbeURL(), ":17321/readyz") || strings.Contains(cfg.ProbeURL(), "0.0.0.0") {
			t.Fatal(cfg.ProbeURL())
		}
	}
}

func TestFeishuConfig(t *testing.T) {
	file := filepath.Join(t.TempDir(), "bot.yaml")
	for _, bad := range []bool{false, true} {
		host := "open.feishu.cn"
		if bad {
			host += ".example.org"
		}
		raw := validYAML + "feishu:\n  enabled: true\n  webhook: https://" + host + "/open-apis/bot/v2/hook/" + strings.Repeat("a", 32) + "\n  signing_secret: signed-fixture-key\n  admin_base_url: https://admin.example.org\n"
		if err := os.WriteFile(file, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
		cfg, e := LoadConfig(file)
		if bad && e == nil || !bad && (e != nil || !cfg.Feishu.Enabled || !cfg.Feishu.Configured()) {
			t.Fatal("invalid bot policy", e)
		}
	}
}

func TestStorageConfigExplicitYAML(t *testing.T) {
	const storageYAML = "storage:\n  endpoint: https://storage.example\n  region: auto\n  bucket: development\n  access_key_id: yaml-key\n  secret_access_key: yaml-secret\n  public_base_url: https://public.example\n"
	t.Setenv("AWS_ACCESS_KEY_ID", "environment-key")
	path := filepath.Join(t.TempDir(), "config.yaml")
	if err := os.WriteFile(filepath.Join(filepath.Dir(path), "invalid-ca.pem"), []byte("not a certificate"), 0600); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		value string
		valid bool
	}{
		{storageYAML, true},
		{strings.Replace(storageYAML, "yaml-secret", "", 1), false},
		{strings.Replace(storageYAML, "https://public.example", "http://public.example", 1), false},
		{strings.Replace(storageYAML, "https://public.example", "https://user:password@public.example", 1), false},
		{storageYAML + "  ca_file: missing-ca.pem\n", false},
		{storageYAML + "  ca_file: invalid-ca.pem\n", false},
		{storageYAML + "  unknown: true\n", false},
	} {
		if err := os.WriteFile(path, []byte(validYAML+tc.value), 0600); err != nil {
			t.Fatal(err)
		}
		cfg, err := LoadConfig(path)
		if (err == nil) != tc.valid {
			t.Fatalf("valid=%v error=%v", tc.valid, err)
		}
		if err == nil {
			if cfg.Storage.AccessKeyID != "yaml-key" {
				t.Fatal("environment replaced YAML credentials")
			}
			encoded, _ := MarshalJSON(cfg.Storage)
			if strings.Contains(string(encoded), "yaml-key") || strings.Contains(string(encoded), "yaml-secret") {
				t.Fatal("credentials can be serialized")
			}
		}
	}
}

func TestGeoIPAndTrustedProxyConfig(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.yaml")
	for _, tc := range []struct {
		value string
		valid bool
	}{
		{"", true},
		{"geoip: null\n", true},
		{"geoip:\n  database_path: ''\n", true},
		{"geoip:\n  database_path: data/geoip/city.mmdb\n", true},
		{"geoip:\n  unknown: true\n", false},
	} {
		if err := os.WriteFile(path, []byte(validYAML+tc.value), 0600); err != nil {
			t.Fatal(err)
		}
		cfg, err := LoadConfig(path)
		if (err == nil) != tc.valid {
			t.Fatalf("geoip valid=%v err=%v", tc.valid, err)
		}
		if err == nil && cfg.GeoIP != nil && cfg.GeoIP.DatabasePath != "" && cfg.GeoIP.DatabasePath != filepath.Join(filepath.Dir(path), "data", "geoip", "city.mmdb") {
			t.Fatal("path did not resolve against YAML")
		}
	}
	for _, tc := range []struct {
		proxies string
		valid   bool
	}{
		{"[]", true}, {"[127.0.0.1, '::1', 10.1.2.0/24, '2001:db8::/64']", true},
		{"[proxy.example]", false}, {"[0.0.0.0/0]", false}, {"['::/0']", false},
		{"[0.0.0.0]", false}, {"[10.0.0.0/99]", false}, {"['fe80::1%eth0']", false},
	} {
		data := strings.Replace(validYAML, "server:", "server:\n  trusted_proxies: "+tc.proxies, 1)
		if err := os.WriteFile(path, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
		cfg, err := LoadConfig(path)
		if (err == nil) != tc.valid {
			t.Fatalf("proxies=%s valid=%v err=%v", tc.proxies, tc.valid, err)
		}
		if err == nil && tc.proxies == "[]" && len(cfg.Server.TrustedProxies) != 0 {
			t.Fatal("implicit proxy trust")
		}
	}
}
