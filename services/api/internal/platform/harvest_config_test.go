package platform

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestHarvestExplicitYAML(t *testing.T) {
	const db = `database:
  host: 127.0.0.1
  port: 5432
  name: fixture
  user: fixture
  ssl_mode: disable
  connect_timeout: 1s
  max_connections: 2
  min_connections: 0
  max_connection_lifetime: 30m
  max_connection_idle_time: 5m
`
	const h = `harvest:
  url: https://harvest.example
  results_token: fixture_reader_012345678901234567890
`
	tests := []struct {
		name, yaml string
		valid      bool
		enabled    bool
	}{
		{"default disabled", validYAML + db, true, false},
		{"explicit reader", validYAML + db + h, true, true},
		{"explicit loopback", validYAML + db + strings.Replace(h, "https://harvest.example", "http://127.0.0.1:3210", 1), true, true},
		{"Docker DNS", validYAML + db + strings.Replace(h, "https://harvest.example", "http://harvest:8080", 1), true, true},
		{"remote HTTP", validYAML + db + strings.Replace(h, "https://", "http://", 1), false, false},
		{"URL credentials", validYAML + db + strings.Replace(h, "https://", "https://user:password@", 1), false, false},
		{"obsolete writer role", validYAML + db + h + "  writer_token: fixture_reader_012345678901234567890\n", false, false},
		{"obsolete operator role", validYAML + db + h + "  operator_token: ignored\n", false, false},
		{"V2 page limit", validYAML + db + h + "  page_size: 51\n", false, false},
		{"wrong credential type", validYAML + db + strings.Replace(h, "fixture_reader_012345678901234567890", "42", 1), false, false},
		{"INTL regional deployment", strings.Replace(validYAML, "region: CN", "region: INTL", 1) + db + h, true, true},
		{"no regional DB", validYAML + h, false, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "api.yaml")
			if err := os.WriteFile(path, []byte(tc.yaml), 0600); err != nil {
				t.Fatal(err)
			}
			cfg, err := LoadConfig(path)
			if (err == nil) != tc.valid {
				t.Fatal("unexpected validity")
			}
			if !tc.valid {
				return
			}
			if (cfg.Harvest != nil) != tc.enabled {
				t.Fatal("unexpected enabled state")
			}
			if cfg.Harvest == nil {
				return
			}
			if cfg.Harvest.PollInterval != 5*time.Second || cfg.Harvest.PageSize != 32 {
				t.Fatal("unexpected poll bounds")
			}
			raw, err := MarshalJSON(cfg.Harvest)
			if err != nil || strings.Contains(string(raw), cfg.Harvest.ResultsToken) {
				t.Fatal("reader credential must stay private")
			}
		})
	}
}
