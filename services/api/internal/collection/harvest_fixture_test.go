//go:build integration

package collection

import (
	"crypto/rand"
	"errors"
	"fmt"
	"net"
	"os/exec"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/platform"
)

const postgresImage = "postgres:18.6@sha256:5a5a84b19854a9ffaa54082c166ff4ec27473a361e496e5ea167f298f2da9722"
const fixtureStream = "gofurry_local_evidence_fixture"

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
func run(t *testing.T, dir string, env []string, command string, args ...string) string {
	t.Helper()
	cmd := exec.CommandContext(t.Context(), command, args...)
	cmd.Dir, cmd.Env = dir, env
	output, err := cmd.Output()
	if err != nil {
		var exit *exec.ExitError
		if errors.As(err, &exit) {
			t.Fatalf("%s %s: %v %s %s", command, args[0], err, output, exit.Stderr)
		}
		t.Fatalf("%s %s: %v", command, args[0], err)
	}
	return strings.TrimSpace(string(output))
}
func expectEventually(t *testing.T, timeout time.Duration, reason string, check func() bool) {
	t.Helper()
	for until := time.Now().Add(timeout); time.Now().Before(until); {
		if check() {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
	t.Fatal(reason)
}
func fixtureDB(t *testing.T, kind string) (platform.DatabaseConfig, string) {
	t.Helper()
	id := "gofurry-b1-" + kind + "-" + uuid.NewV7().String()
	user := "fixture_" + kind
	db := "b1_" + kind + "_test"
	container := run(t, "", nil, "docker", "run", "--detach", "--name", id, "--label", "gofurry-test=d1-b1",
		"--env", "POSTGRES_HOST_AUTH_METHOD=trust", "--env", "POSTGRES_USER="+user, "--env", "POSTGRES_DB="+db,
		"--publish", "127.0.0.1::5432", postgresImage)
	t.Cleanup(func() {
		cmd := exec.Command("docker", "rm", "--force", "--volumes", container)
		if cmd.Run() != nil {
			t.Error("disposable PostgreSQL cleanup failed")
		}
	})
	endpoint := run(t, "", nil, "docker", "port", container, "5432/tcp")
	host, port, err := net.SplitHostPort(endpoint)
	must(t, err)
	if host != "127.0.0.1" {
		t.Fatal("fixture database not confined to loopback")
	}
	expectEventually(t, 25*time.Second, "PostgreSQL fixture not ready", func() bool {
		return exec.Command("docker", "exec", container, "pg_isready", "-h", "127.0.0.1", "-U", user, "-d", db).Run() == nil
	})
	var n uint16
	_, err = fmt.Sscan(port, &n)
	must(t, err)
	return platform.DatabaseConfig{Host: host, Port: n, Name: db, User: user, Password: rand.Text(), SSLMode: "disable", ConnectTimeout: time.Second,
		MaxConnections: 8, MaxConnectionLifetime: time.Hour, MaxConnectionIdleTime: time.Minute}, container
}
