package database

import (
	"testing"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/platform"
)

func TestDatabaseTransport(t *testing.T) {
	for _, mode := range []string{"disable", "verify-full"} {
		t.Run(mode, func(t *testing.T) {
			db := platform.DatabaseConfig{Host: "librecosta-postgres", Port: 5432, Name: "gofurry",
				User: "gofurry_runtime", Password: "synthetic", SSLMode: mode, ConnectTimeout: 3 * time.Second,
				MaxConnections: 8}
			pool, err := PoolConfig(db)
			if err != nil {
				t.Fatal(err)
			}
			conn := pool.ConnConfig
			if conn.Host != "librecosta-postgres" || conn.Port != 5432 ||
				conn.User != "gofurry_runtime" || conn.Password != db.Password ||
				conn.ConnectTimeout != db.ConnectTimeout || pool.MaxConns != db.MaxConnections || len(conn.Fallbacks) != 0 {
				t.Fatal("connection endpoint, credentials, bounds or fallback changed")
			}
			if mode == "disable" && conn.TLSConfig != nil ||
				mode == "verify-full" && (conn.TLSConfig == nil || conn.TLSConfig.ServerName != conn.Host || conn.TLSConfig.InsecureSkipVerify) {
				t.Fatal("configured PostgreSQL transport changed")
			}
		})
	}
}
