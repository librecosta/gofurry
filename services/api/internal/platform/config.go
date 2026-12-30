package platform

import (
	"bytes"
	"crypto/x509"
	"encoding/base64"
	"fmt"
	"net"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/spf13/viper"
)

type IdentityConfig struct {
	Issuer        string `mapstructure:"issuer"`
	APIBaseURL    string `mapstructure:"api_base_url" json:"-"`
	Origin        string `mapstructure:"origin"`
	ApplicationID string `mapstructure:"application_id"`
	Secret        string `mapstructure:"application_secret" json:"-"`
	VaultKey      string `mapstructure:"vault_key" json:"-"`
	LoopbackHTTP  bool   `mapstructure:"loopback_http"`
}

type Config struct {
	Feishu   FeishuConfig    `mapstructure:"feishu" json:"-"`
	Gallery  *GalleryConfig  `mapstructure:"gallery" json:"-"`
	Avatars  *AvatarConfig   `mapstructure:"avatars" json:"-"`
	Identity *IdentityConfig `mapstructure:"identity" json:"-"`
	Server   struct {
		Address        string   `mapstructure:"address"`
		TrustedProxies []string `mapstructure:"trusted_proxies"`
		WebReadToken   string   `mapstructure:"web_read_token" json:"-"`
	} `mapstructure:"server"`
	Logging struct {
		SlowRequest time.Duration `mapstructure:"slow_request"`
	} `mapstructure:"logging"`
	Storage           *StorageConfig           `mapstructure:"storage"`
	SearchSuggestions *SearchSuggestionsConfig `mapstructure:"search_suggestions"`
	GeoIP             *GeoIPConfig             `mapstructure:"geoip"`
	QWeather          *QWeatherConfig          `mapstructure:"qweather"`
	Cities            *CitiesConfig            `mapstructure:"cities"`
	Valkey            *ValkeyEndpoints         `mapstructure:"valkey"`
	Database          *DatabaseConfig          `mapstructure:"database"`
	Management        *ManagementConfig        `mapstructure:"management"`
	Harvest           *HarvestConfig           `mapstructure:"harvest" json:"-"`
	Yearbook          *YearbookConfig          `mapstructure:"yearbook"`
	Navigation        *NavigationConfig        `mapstructure:"navigation" json:"-"`
}

type YearbookConfig struct {
	Enabled bool `mapstructure:"enabled"`
}

type ValkeyEndpoints struct {
	Cache *ValkeyConfig `mapstructure:"cache"`
	State *ValkeyConfig `mapstructure:"state"`
}

type ValkeyConfig struct {
	KeyPrefix string `mapstructure:"key_prefix"`
	URL       string `mapstructure:"url" json:"-"`
	Address   string `mapstructure:"address" json:"-"`
	Username  string `mapstructure:"username" json:"-"`
	Password  string `mapstructure:"password" json:"-"`
	DB        int    `mapstructure:"db"`
}

type CitiesConfig struct {
	IndexPath string `mapstructure:"index_path" json:"-"`
}

type GeoIPConfig struct {
	DatabasePath string `mapstructure:"database_path" json:"-"`
}

// Autocomplete has one policy in both deployments. Enabled defaults to true when
// omitted from YAML; an explicit false disables it for that deployment.
type SearchSuggestionsConfig struct {
	Enabled  bool   `mapstructure:"enabled"`
	ProxyURL string `mapstructure:"proxy_url" json:"-"`
}

// S3-compatible configuration, initially used with R2. Credentials have no
// environment/instance-profile fallback and must never be serialized to clients.
type StorageConfig struct {
	Endpoint        string `mapstructure:"endpoint"`
	Region          string `mapstructure:"region"`
	Bucket          string `mapstructure:"bucket"`
	AccessKeyID     string `mapstructure:"access_key_id" json:"-"`
	SecretAccessKey string `mapstructure:"secret_access_key" json:"-"`
	PublicBaseURL   string `mapstructure:"public_base_url"`
	CAFile          string `mapstructure:"ca_file" json:"-"`
	rootCAs         *x509.CertPool
}

// RootCAs is nil unless the deployment explicitly configured a private CA.
func (s StorageConfig) RootCAs() *x509.CertPool { return s.rootCAs }

// LoadConfig reads one explicit YAML file. No search paths, environment bindings,
// business flags or secondary files are merged into it. The documented enabled
// default below applies only when that feature flag is absent from this YAML.
func LoadConfig(path string) (Config, error) {
	var cfg Config
	if path == "" {
		return cfg, fmt.Errorf("--config must name a YAML file")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return cfg, fmt.Errorf("cannot read explicit YAML configuration")
	}
	if err := validateConfigKeys(raw); err != nil {
		return cfg, err
	}
	v := viper.New()
	v.SetConfigType("yaml")
	if err := v.ReadConfig(bytes.NewReader(raw)); err != nil {
		return cfg, fmt.Errorf("cannot read explicit YAML configuration")
	}
	if err := validateWallpaperSource(v); err != nil {
		return cfg, err
	}
	for _, key := range []string{"feishu.enabled", "yearbook.enabled", "navigation.heat_enabled", "identity.loopback_http"} {
		if v.IsSet(key) {
			if _, ok := v.Get(key).(bool); !ok {
				return cfg, fmt.Errorf("%s must be a YAML boolean", key)
			}
		}
	}
	if err := v.UnmarshalExact(&cfg); err != nil {
		return cfg, fmt.Errorf("invalid YAML configuration fields or types")
	}
	if err := cfg.ValidateWallpaperRuntime(); err != nil {
		return cfg, err
	}
	if cfg.SearchSuggestions == nil {
		cfg.SearchSuggestions = &SearchSuggestionsConfig{}
	}
	if !v.IsSet("search_suggestions.enabled") {
		cfg.SearchSuggestions.Enabled = true
	}
	if cfg.Valkey != nil {
		for _, c := range []*ValkeyConfig{cfg.Valkey.Cache, cfg.Valkey.State} {
			if _, err := valkeyOptions(c); err != nil {
				return cfg, err
			}
		}
		if cfg.Valkey.State == nil || cfg.Valkey.State.Address == "" && cfg.Valkey.State.URL == "" {
			return cfg, fmt.Errorf("valkey.state is required when Valkey is configured")
		}
	}
	host, port, err := net.SplitHostPort(cfg.Server.Address)
	if err != nil || net.ParseIP(host) == nil {
		return cfg, fmt.Errorf("server.address must be an IP:port listener")
	}
	number, err := strconv.Atoi(port)
	if err != nil || number < 1 || number > 65535 {
		return cfg, fmt.Errorf("server.address port must be 1..65535")
	}
	if cfg.Identity != nil && cfg.Identity.LoopbackHTTP && !net.ParseIP(host).IsLoopback() {
		return cfg, fmt.Errorf("identity.loopback_http requires a loopback API listener")
	}
	if err := cfg.Feishu.validate(); err != nil {
		return cfg, err
	}
	if err := cfg.validateHarvest(); err != nil {
		return cfg, err
	}
	if err := cfg.validateNavigation(); err != nil {
		return cfg, err
	}
	if cfg.Yearbook != nil && cfg.Yearbook.Enabled && cfg.Database == nil {
		return cfg, fmt.Errorf("yearbook.enabled requires a regional database")
	}
	if cfg.Logging.SlowRequest <= 0 {
		return cfg, fmt.Errorf("logging.slow_request must be a positive duration")
	}
	if token := cfg.Server.WebReadToken; token != "" {
		raw, err := base64.RawURLEncoding.Strict().DecodeString(token)
		if err != nil || len(raw) != 32 || len(token) != 43 {
			return cfg, fmt.Errorf("server.web_read_token must contain exactly 32 unpadded base64url bytes")
		}
	}
	if !net.ParseIP(host).IsLoopback() && cfg.Server.WebReadToken == "" {
		return cfg, fmt.Errorf("server.web_read_token is required for non-loopback listeners")
	}
	for i, value := range cfg.Server.TrustedProxies {
		if ip, err := netip.ParseAddr(value); err == nil && ip.Zone() == "" && !ip.IsUnspecified() && !ip.IsMulticast() {
			cfg.Server.TrustedProxies[i] = ip.Unmap().String()
			continue
		}
		prefix, err := netip.ParsePrefix(value)
		if err != nil || prefix.Bits() == 0 || prefix.Addr().Is4In6() || prefix.Addr().IsMulticast() {
			return cfg, fmt.Errorf("server.trusted_proxies must contain explicit IPs or non-/0 CIDRs")
		}
		cfg.Server.TrustedProxies[i] = prefix.Masked().String()
	}
	if cfg.GeoIP != nil && cfg.GeoIP.DatabasePath != "" {
		// Relative paths belong to the one YAML file, not the shell's working directory.
		if !filepath.IsAbs(cfg.GeoIP.DatabasePath) {
			cfg.GeoIP.DatabasePath = filepath.Join(filepath.Dir(path), cfg.GeoIP.DatabasePath)
		}
		cfg.GeoIP.DatabasePath, err = filepath.Abs(cfg.GeoIP.DatabasePath)
		if err != nil {
			return cfg, fmt.Errorf("resolve geoip.database_path")
		}
	}
	if q := cfg.QWeather; q != nil {
		if err := q.Validate(); err != nil {
			return cfg, err
		}
		if q.PrivateKeyPath != "" {
			if !filepath.IsAbs(q.PrivateKeyPath) {
				q.PrivateKeyPath = filepath.Join(filepath.Dir(path), q.PrivateKeyPath)
			}
			q.PrivateKeyPath, err = filepath.Abs(q.PrivateKeyPath)
			if err != nil {
				return cfg, fmt.Errorf("resolve qweather.private_key_path")
			}
		}
	}
	if c := cfg.Cities; c != nil && c.IndexPath != "" {
		if !filepath.IsAbs(c.IndexPath) {
			c.IndexPath = filepath.Join(filepath.Dir(path), c.IndexPath)
		}
		c.IndexPath, err = filepath.Abs(c.IndexPath)
		if err != nil {
			return cfg, fmt.Errorf("resolve cities.index_path")
		}
	}
	if cfg.Gallery != nil && !cfg.Gallery.valid(cfg.Identity, cfg.Avatars) {
		return cfg, fmt.Errorf("invalid gallery upload signing configuration")
	}
	if cfg.Avatars != nil && !cfg.Avatars.valid(cfg.Identity) {
		return cfg, fmt.Errorf("invalid avatar storage or signing configuration")
	}
	if s := cfg.Storage; s != nil {
		for _, address := range []string{s.Endpoint, s.PublicBaseURL} {
			u, err := url.Parse(address)
			if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
				return cfg, fmt.Errorf("storage endpoint/public_base_url must be public HTTPS URLs without credentials, query or fragment")
			}
		}
		if s.Region == "" || s.Bucket == "" || s.AccessKeyID == "" || s.SecretAccessKey == "" {
			return cfg, fmt.Errorf("storage requires region, bucket and explicit credentials")
		}
		if s.CAFile != "" {
			caFile := s.CAFile
			if !filepath.IsAbs(caFile) {
				caFile = filepath.Join(filepath.Dir(path), caFile)
			}
			pem, err := os.ReadFile(caFile)
			if err != nil {
				return cfg, fmt.Errorf("cannot read storage.ca_file")
			}
			s.rootCAs = x509.NewCertPool()
			if !s.rootCAs.AppendCertsFromPEM(pem) {
				return cfg, fmt.Errorf("storage.ca_file must contain a PEM certificate")
			}
		}
	}
	if s := cfg.SearchSuggestions; s != nil {
		if s.ProxyURL != "" {
			u, err := url.Parse(s.ProxyURL)
			if err != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https" && u.Scheme != "socks5" && u.Scheme != "socks5h") || (u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" {
				return cfg, fmt.Errorf("search_suggestions.proxy_url must be an explicit HTTP(S)/SOCKS proxy URL")
			}
		}
	}
	return cfg, nil
}

func (c Config) ProbeURL() string {
	host, port, _ := net.SplitHostPort(c.Server.Address)
	if net.ParseIP(host).IsUnspecified() {
		if net.ParseIP(host).To4() != nil {
			host = "127.0.0.1"
		} else {
			host = "::1"
		}
	}
	return "http://" + net.JoinHostPort(host, port) + "/readyz"
}
