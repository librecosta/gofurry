package collection

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json/jsontext"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var (
	errProtocol = errors.New("Harvest response failed protocol validation")
	errNetwork  = errors.New("Harvest connection or response unavailable")
	errBusy     = errors.New("collection operation already active")
	scopePart   = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,34}$`)
)

type remoteStatus int

func (s remoteStatus) Error() string { return fmt.Sprintf("Harvest HTTP %d", int(s)) }

func newHarvestHTTP(base string) *http.Client {
	transport := &http.Transport{
		DialContext:     platform.ServiceDialer(base, 3*time.Second, 30*time.Second).DialContext,
		TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12}, ForceAttemptHTTP2: true,
		TLSHandshakeTimeout: 3 * time.Second, ResponseHeaderTimeout: 8 * time.Second,
		MaxIdleConns: 2, MaxIdleConnsPerHost: 2, MaxConnsPerHost: 2, IdleConnTimeout: 30 * time.Second,
	}
	return &http.Client{Transport: transport, Timeout: 12 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}

func Diagnostic(err error) string {
	switch {
	case errors.Is(err, errBusy):
		return "collection_already_active"
	case errors.Is(err, errNetwork):
		return "harvest_connection"
	case errors.Is(err, errProtocol):
		return "harvest_protocol"
	case errors.Is(err, errMediaIdentity):
		return "harvest_source_identity"
	default:
		var status remoteStatus
		if errors.As(err, &status) {
			return status.Error()
		}
		return "collection_database_or_state"
	}
}

type scope struct {
	Locale       string `json:"locale,omitempty"`
	Region       string `json:"region,omitempty"`
	EgressRegion string `json:"egress_region,omitempty"`
}

type segmentScope struct {
	Namespace string `json:"namespace"`
	scope
	Dimensions map[string]string `json:"dimensions,omitempty"`
}

type identity struct {
	Capability string `json:"capability"`
	Schema     int32  `json:"output_schema"`
}

// observation is the input to the regional fact normalizers.
type observation struct {
	identity
	ExecutionEgressRegion string
	ID                    uuid.UUID
	Scope                 segmentScope
	State                 string
	ObservedAt            time.Time
	Data                  jsontext.Value
	Hash                  string
	Evidence              string
	Sample                bool
}

const intakeCapability = "steam.details"

type intakeObservation struct {
	observation
	detail steamDetail
}

func timestamp(value time.Time) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: value.UTC(), Valid: !value.IsZero()}
}

func write(ctx context.Context, conn *pgx.Conn, run func(*dbgen.Queries) error) error {
	return pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error { return run(dbgen.New(tx)) })
}

func v7(id uuid.UUID) bool { return id[6]>>4 == 7 && id[8]>>6 == 2 }

func sameParams(a, b jsontext.Value) bool {
	a, b = a.Clone(), b.Clone()
	return a.Canonicalize() == nil && b.Canonicalize() == nil && bytes.Equal(a, b)
}

func steamID(s string) bool {
	n, err := strconv.ParseUint(s, 10, 32)
	return err == nil && n > 0 && strconv.FormatUint(n, 10) == s
}
