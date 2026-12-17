package collection

import (
	"errors"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

var errV2ContentMissing = errors.New("Harvest confirmed content missing")

type ResultFailure struct {
	Provider, Phase, Stage, Reason string
	Source, Section                string
	Position                       int64
	LastSuccess                    time.Time
	cause                          error
}

func (f *ResultFailure) Error() string {
	return f.Provider + " " + f.Phase + " " + f.Stage + ": " + f.Reason
}
func (f *ResultFailure) Unwrap() error { return f.cause }

type resultFailure struct {
	stage, source, section string
	position               int64
	cause                  error
}

func (f *resultFailure) Error() string { return f.stage }
func (f *resultFailure) Unwrap() error { return f.cause }

func entryFailure(stage string, entry v2Result, err error) error {
	return &resultFailure{stage: stage, source: entry.SourceKey, section: entry.Section, position: entry.Position, cause: err}
}

func syncFailure(state dbgen.HarvestV2ResultSync, phase, stage string, err error) *ResultFailure {
	failure := &ResultFailure{Provider: state.Provider, Phase: phase, Stage: stage, Reason: Diagnostic(err),
		Position: state.Position, LastSuccess: state.LastSuccessAt.Time, cause: err}
	var item *resultFailure
	if errors.As(err, &item) {
		failure.Stage = item.stage
		failure.Source = diagnosticSource(state.Provider, item.source)
		if len(item.section) <= 96 && evidenceCode.MatchString(item.section) {
			failure.Section = item.section
		}
		failure.Position = item.position
	}
	if errors.Is(err, errV2ContentMissing) {
		failure.Reason = "confirmed_content_missing"
	}
	return failure
}

func diagnosticSource(provider, source string) string {
	if provider == "steam" {
		if steamID(source) {
			return source
		}
		return ""
	}
	if strings.Contains(source, "://") {
		u, err := url.Parse(source)
		if err == nil && u.User == nil && u.Host != "" && (u.Scheme == "http" || u.Scheme == "https") {
			return u.Scheme + "://" + u.Host
		}
	} else if len(source) <= 253 && evidenceCode.MatchString(source) {
		return source
	}
	return ""
}

// Live timings are local to this consumer. Only the database checkpoint
// represents committed coverage, even while publication is in progress.
type ResultProgress struct {
	Phase        string    `json:"phase"`
	LastContact  time.Time `json:"last_contact_at,omitzero"`
	LastProgress time.Time `json:"last_progress_at,omitzero"`
	Head         int64     `json:"head"`
	Scanned      int64     `json:"scanned"`
	FetchMS      int64     `json:"fetch_ms"`
	WriteMS      int64     `json:"write_ms"`
	ProjectionMS int64     `json:"projection_ms"`
	Failures     int       `json:"failures"`
	Error        string    `json:"error,omitempty"`
	Rebuilds     int       `json:"rebuilds"`
}

type resultMonitor struct {
	mu       sync.Mutex
	progress ResultProgress
}

func (s *V2Consumer) monitor(provider string) *resultMonitor {
	if provider == "steam" {
		return &s.steam
	}
	return &s.web
}

func (m *resultMonitor) update(f func(*ResultProgress)) {
	m.mu.Lock()
	defer m.mu.Unlock()
	f(&m.progress)
}

func (m *resultMonitor) committed(start time.Time, advanced bool) {
	m.update(func(p *ResultProgress) {
		p.WriteMS = time.Since(start).Milliseconds()
		if advanced {
			p.LastProgress = time.Now().UTC()
		}
		p.Failures, p.Error = 0, ""
		if p.Phase == "projection" {
			p.Phase = "incremental"
			p.Scanned = 0
		}
	})
}

func (s *V2Consumer) ResultProgress(provider string) ResultProgress {
	m := s.monitor(provider)
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.progress
}
