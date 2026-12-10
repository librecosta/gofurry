package collection

import (
	"context"
	"crypto/tls"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

type V2ConsumerConfig struct {
	URL          string
	ResultsToken string
	PollInterval time.Duration
	PageSize     int
}

type V2Consumer struct {
	pool      *pgxpool.Pool
	http      *http.Client
	base      string
	token     string
	poll      time.Duration
	limit     int
	wake      chan struct{}
	firstWake chan struct{}
}

func NewV2Consumer(pool *pgxpool.Pool, cfg V2ConsumerConfig) *V2Consumer {
	transport := &http.Transport{
		DialContext:     platform.ServiceDialer(cfg.URL, 3*time.Second, 30*time.Second).DialContext,
		TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12}, ForceAttemptHTTP2: true,
		TLSHandshakeTimeout: 3 * time.Second, ResponseHeaderTimeout: 8 * time.Second,
		MaxIdleConns: 2, MaxIdleConnsPerHost: 2, MaxConnsPerHost: 2, IdleConnTimeout: 30 * time.Second,
	}
	return &V2Consumer{pool: pool, base: strings.TrimSuffix(cfg.URL, "/"), token: cfg.ResultsToken,
		wake: make(chan struct{}, 1), firstWake: make(chan struct{}, 1), poll: cfg.PollInterval, limit: min(50, max(1, cfg.PageSize)),
		http: &http.Client{Transport: transport, Timeout: 12 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

func (s *V2Consumer) Close() { s.http.CloseIdleConnections() }

type v2Result struct {
	SourceKey    string         `json:"source_key"`
	Section      string         `json:"section"`
	ConditionKey string         `json:"condition_key"`
	ContentHash  string         `json:"content_hash"`
	ObservedAt   time.Time      `json:"observed_at"`
	ReceivedAt   time.Time      `json:"received_at"`
	EgressRegion string         `json:"egress_region"`
	Position     int64          `json:"position"`
	Operation    string         `json:"operation"`
	Partial      bool           `json:"partial,omitempty"`
	Data         jsontext.Value `json:"data,omitempty"`
}

func (r v2Result) incomplete() bool {
	return r.Partial || r.Operation == "partial"
}

type v2ResultPage struct {
	Entries       []v2Result `json:"entries"`
	MemberVersion int64      `json:"member_version"`
	Position      int64      `json:"position"`
	Cursor        string     `json:"cursor"`
	NextPage      string     `json:"next_page,omitempty"`
}

type v2SnapshotRequired struct {
	Reason          string `json:"reason"`
	RetainedThrough int64  `json:"retained_through"`
	CurrentPosition int64  `json:"current_position"`
}

func (e *v2SnapshotRequired) Error() string { return "Harvest snapshot required" }

func (s *V2Consumer) get(ctx context.Context, provider, path string, values url.Values, output any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.base+"/internal/v2/results/"+provider+path+"?"+values.Encode(), nil)
	if err != nil {
		return errProtocol
	}
	req.Header.Set("Authorization", "Bearer "+s.token)
	req.Header.Set("Accept", "application/json")
	res, err := s.http.Do(req)
	if err != nil {
		return errNetwork
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusGone {
		var reset v2SnapshotRequired
		body, err := io.ReadAll(io.LimitReader(res.Body, 4097))
		if err != nil || len(body) > 4096 || json.Unmarshal(body, &reset) != nil || reset.RetainedThrough < 0 || reset.CurrentPosition < 0 {
			return errProtocol
		}
		return &reset
	}
	if res.StatusCode != http.StatusOK {
		_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
		return remoteStatus(res.StatusCode)
	}
	const maxResults = 64 << 20
	data, err := io.ReadAll(io.LimitReader(res.Body, maxResults+1))
	if err != nil {
		return errNetwork
	}
	if len(data) > maxResults || json.Unmarshal(data, output) != nil {
		return errProtocol
	}
	return nil
}

func (s *V2Consumer) Run(ctx context.Context, report func(*ResultFailure)) {
	poll := max(time.Second, s.poll)
	type stream struct {
		provider string
		next     time.Time
		backoff  time.Duration
	}
	streams := []stream{{provider: "steam"}, {provider: "web"}}
	var nextPrune time.Time
	for {
		timer := time.NewTimer(time.Until(minTime(streams[0].next, streams[1].next)))
		woken := false
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-s.wake:
			timer.Stop()
			woken = true
		case <-timer.C:
		}
		if now := time.Now().UTC(); !now.Before(nextPrune) {
			maintenance, cancel := context.WithTimeout(ctx, 2*time.Second)
			count, err := dbgen.New(s.pool).PruneHarvestV2WebHistory(maintenance, timestamp(now.AddDate(0, 0, -30)))
			cancel()
			nextPrune = now.Add(time.Hour)
			if err != nil && ctx.Err() == nil {
				report(syncFailure(dbgen.HarvestV2ResultSync{Provider: "web"}, "maintenance", "prune_history", err))
			}
			if count == 2000 {
				nextPrune = now.Add(time.Minute)
			}
		}
		for i := range streams {
			stream := &streams[i]
			if !woken && time.Now().Before(stream.next) {
				continue
			}
			more, err := s.withProvider(ctx, stream.provider)
			if ctx.Err() != nil {
				return
			}
			delay := poll
			if err != nil && !errors.Is(err, errBusy) {
				var failure *ResultFailure
				if errors.As(err, &failure) {
					report(failure)
				}
				stream.backoff = min(max(poll, 2*stream.backoff), max(poll, time.Minute))
				delay = stream.backoff
			} else {
				stream.backoff = 0
				if more {
					delay = 0
				}
			}
			stream.next = time.Now().Add(delay)
		}
	}
}

func minTime(a, b time.Time) time.Time {
	if a.Before(b) {
		return a
	}
	return b
}

func (s *V2Consumer) Tick(ctx context.Context) error {
	var failures []error
	for _, provider := range []string{"steam", "web"} {
		if _, err := s.withProvider(ctx, provider); err != nil && !errors.Is(err, errBusy) {
			failures = append(failures, err)
		}
	}
	return errors.Join(failures...)
}

func (s *V2Consumer) withProvider(ctx context.Context, provider string) (bool, error) {
	state := dbgen.HarvestV2ResultSync{Provider: provider}
	lease, err := s.pool.Acquire(ctx)
	if err != nil {
		return false, syncFailure(state, "sync", "acquire", err)
	}
	defer lease.Release()
	conn := lease.Conn()
	q := dbgen.New(conn)
	key := "harvest-v2-results-" + provider
	locked, err := q.TryCollectionLock(ctx, key)
	if err != nil {
		closeConn(ctx, lease)
		return false, syncFailure(state, "sync", "lock", err)
	}
	if !locked {
		return false, errBusy
	}
	defer func() {
		release, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
		defer cancel()
		ok, err := q.ReleaseCollectionLock(release, key)
		if err != nil || !ok {
			closeConn(ctx, lease)
		}
	}()
	for range 4 {
		next, err := q.GetHarvestV2ResultSync(ctx, provider)
		if errors.Is(err, pgx.ErrNoRows) {
			if err := q.InitHarvestV2ResultSync(ctx, provider); err != nil {
				return false, syncFailure(state, "sync", "initialize", err)
			}
			next, err = q.GetHarvestV2ResultSync(ctx, provider)
		}
		if err != nil {
			return false, syncFailure(state, "sync", "read_checkpoint", err)
		}
		state = next
		path := ""
		phase := "incremental"
		args := url.Values{"limit": {strconv.Itoa(s.limit)}}
		snapshot := state.Cursor == ""
		if snapshot {
			phase = "snapshot"
			path = "/snapshot"
			if state.SnapshotPage != "" {
				args.Set("page", state.SnapshotPage)
			}
		} else {
			args.Set("after", state.Cursor)
		}
		var page v2ResultPage
		err = s.get(ctx, provider, path, args, &page)
		var reset *v2SnapshotRequired
		if errors.As(err, &reset) {
			if err = restartV2Snapshot(ctx, conn, state, reset); err != nil {
				return false, syncFailure(state, phase, "restart_snapshot", err)
			}
			continue
		}
		if err != nil {
			return false, syncFailure(state, phase, "fetch_page", err)
		}
		if err := validateV2Page(state, page, s.limit, snapshot); err != nil {
			return false, syncFailure(state, phase, "validate_page", err)
		}
		if snapshot {
			if err := saveV2Snapshot(ctx, conn, state, page); err != nil {
				return false, syncFailure(state, phase, "commit_snapshot", err)
			}
			if page.NextPage != "" {
				continue
			}
			return true, nil
		}
		if err := s.loadV2ConfirmedBodies(ctx, q, provider, page.Entries); err != nil {
			if errors.Is(err, errV2ContentMissing) {
				reset := &v2SnapshotRequired{Reason: "confirmed_content_missing"}
				if restartErr := restartV2Snapshot(ctx, conn, state, reset); restartErr != nil {
					return false, syncFailure(state, phase, "restart_snapshot", restartErr)
				}
			}
			return false, syncFailure(state, phase, "recover_content", err)
		}
		if err := saveV2Delta(ctx, conn, state, page); err != nil {
			return false, syncFailure(state, phase, "commit_page", err)
		}
		if len(page.Entries) < s.limit {
			return false, nil
		}
	}
	return true, nil
}

func closeConn(ctx context.Context, lease *pgxpool.Conn) {
	closeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	_ = lease.Hijack().Close(closeCtx)
}

func validateV2Page(state dbgen.HarvestV2ResultSync, page v2ResultPage, limit int, snapshot bool) error {
	if page.Cursor == "" || len(page.Cursor) > 500 || page.Entries == nil || len(page.Entries) > limit ||
		page.Position < 0 || page.MemberVersion < 0 || len(page.NextPage) > 5000 ||
		page.NextPage != "" && (len(page.Entries) == 0 || page.NextPage == state.SnapshotPage) {
		return errProtocol
	}
	if snapshot {
		if state.SnapshotPage != "" && (page.Cursor != state.SnapshotCursor || page.Position != state.SnapshotPosition || page.MemberVersion != state.SnapshotMembers) {
			return errProtocol
		}
	} else if page.NextPage != "" || page.Position < state.Position || page.MemberVersion != state.MemberVersion ||
		page.Cursor == state.Cursor && (page.Position != state.Position || len(page.Entries) != 0) {
		return errProtocol
	}
	last := state.Position
	for _, entry := range page.Entries {
		if !validV2Result(entry, snapshot) || !snapshot && (entry.Position <= last || entry.Position > page.Position) {
			return entryFailure("validate_result", entry, errProtocol)
		}
		last = entry.Position
	}
	return nil
}

func validV2Result(r v2Result, snapshot bool) bool {
	switch r.Operation {
	case "current", "updated", "sample", "partial", "confirmed":
	default:
		return false
	}
	return snapshot == (r.Operation == "current") && (snapshot || !r.Partial) && r.Position > 0 && r.SourceKey != "" && len(r.SourceKey) <= 1024 &&
		evidenceCode.MatchString(r.Section) && len(r.ConditionKey) >= 2 && len(r.ConditionKey) <= 2048 &&
		r.ConditionKey[0] == '{' && jsontext.Value(r.ConditionKey).IsValid() && digest.MatchString(r.ContentHash) &&
		!r.ObservedAt.IsZero() && !r.ReceivedAt.IsZero() && !r.ObservedAt.After(r.ReceivedAt.Add(2*time.Minute)) &&
		len(r.EgressRegion) <= 35 && (r.Data.Kind() == '{' || r.Data.Kind() == '[' || r.Operation == "confirmed" && len(r.Data) == 0)
}

func restartV2Snapshot(ctx context.Context, conn *pgx.Conn, state dbgen.HarvestV2ResultSync, reset *v2SnapshotRequired) error {
	switch reset.Reason {
	case "history_expired", "registration_changed", "position_invalid", "confirmed_content_missing", "membership_changed":
	default:
		return errProtocol
	}
	return write(ctx, conn, func(q *dbgen.Queries) error {
		if state.Cursor != "" {
			switch reset.Reason {
			case "history_expired", "registration_changed", "position_invalid", "confirmed_content_missing":
				if err := q.AddHarvestV2ResultGap(ctx, dbgen.AddHarvestV2ResultGapParams{Provider: state.Provider, Cursor: state.Cursor,
					PreviousPosition: state.Position, RetainedThrough: reset.RetainedThrough, Reason: reset.Reason}); err != nil {
					return err
				}
			}
		}
		if err := q.ClearHarvestV2StagedResults(ctx, state.Provider); err != nil {
			return err
		}
		return q.RestartHarvestV2Snapshot(ctx, state.Provider)
	})
}

func (s *V2Consumer) loadV2ConfirmedBodies(ctx context.Context, q *dbgen.Queries, provider string, entries []v2Result) error {
	type contentKey struct{ source, section, condition, hash string }
	seen := make(map[contentKey]jsontext.Value)
	for i := range entries {
		e := &entries[i]
		key := contentKey{e.SourceKey, e.Section, e.ConditionKey, e.ContentHash}
		if e.Operation != "confirmed" || len(e.Data) != 0 {
			if !e.incomplete() {
				seen[key] = e.Data
			}
			continue
		}
		if body, ok := seen[key]; ok {
			e.Data = body
			continue
		}
		body, err := q.GetHarvestV2ResultBody(ctx, dbgen.GetHarvestV2ResultBodyParams{Provider: provider, SourceKey: e.SourceKey,
			Section: e.Section, ConditionKey: e.ConditionKey, ContentHash: e.ContentHash})
		if errors.Is(err, pgx.ErrNoRows) {
			var response struct {
				ContentHash string         `json:"content_hash"`
				Data        jsontext.Value `json:"data"`
			}
			err = s.get(ctx, provider, "/content", url.Values{"source_key": {e.SourceKey}, "section": {e.Section},
				"condition_key": {e.ConditionKey}, "content_hash": {e.ContentHash}}, &response)
			var status remoteStatus
			if provider == "web" && errors.As(err, &status) && status == http.StatusNotFound {
				err = errV2ContentMissing
			}
			if err == nil && response.ContentHash != e.ContentHash {
				return entryFailure("recover_content", *e, errProtocol)
			}
			body = response.Data
		}
		if err != nil {
			return entryFailure("recover_content", *e, err)
		}
		e.Data = body
		if e.Data.Kind() != '{' && e.Data.Kind() != '[' {
			return entryFailure("recover_content", *e, errProtocol)
		}
		seen[key] = e.Data
	}
	return nil
}

func saveV2Snapshot(ctx context.Context, conn *pgx.Conn, state dbgen.HarvestV2ResultSync, page v2ResultPage) error {
	return write(ctx, conn, func(q *dbgen.Queries) error {
		for _, e := range page.Entries {
			if err := q.StageHarvestV2Result(ctx, dbgen.StageHarvestV2ResultParams{ID: uuid.NewV7(), Provider: state.Provider,
				SourceKey: e.SourceKey, Section: e.Section, ConditionKey: e.ConditionKey, ContentHash: e.ContentHash, Position: e.Position,
				ObservedAt: timestamp(e.ObservedAt), ReceivedAt: timestamp(e.ReceivedAt), EgressRegion: e.EgressRegion, Data: e.Data, Partial: e.incomplete()}); err != nil {
				return entryFailure("stage_result", e, err)
			}
		}
		if page.NextPage != "" {
			return q.StageHarvestV2SnapshotPage(ctx, dbgen.StageHarvestV2SnapshotPageParams{Provider: state.Provider, NextPage: page.NextPage,
				BaseCursor: page.Cursor, BasePosition: page.Position, MemberVersion: page.MemberVersion})
		}
		if err := q.PublishHarvestV2Snapshot(ctx, state.Provider); err != nil {
			return err
		}
		if err := q.RemoveHarvestV2UnlistedResults(ctx, state.Provider); err != nil {
			return err
		}
		if err := projectV2Snapshot(ctx, q, state.Provider); err != nil {
			return err
		}
		if err := q.ClearHarvestV2StagedResults(ctx, state.Provider); err != nil {
			return err
		}
		return saveV2Cursor(ctx, q, state.Provider, page)
	})
}

func saveV2Delta(ctx context.Context, conn *pgx.Conn, state dbgen.HarvestV2ResultSync, page v2ResultPage) error {
	if page.Cursor == state.Cursor {
		if time.Since(state.LastSuccessAt.Time) >= 2*time.Minute {
			return dbgen.New(conn).ConfirmHarvestV2Sync(ctx, state.Provider)
		}
		return nil
	}
	return write(ctx, conn, func(q *dbgen.Queries) error {
		for _, e := range page.Entries {
			id := uuid.NewV7()
			current, err := q.PutHarvestV2Current(ctx, dbgen.PutHarvestV2CurrentParams{ID: id, Provider: state.Provider, SourceKey: e.SourceKey,
				Section: e.Section, ConditionKey: e.ConditionKey, ContentHash: e.ContentHash, Position: e.Position, ObservedAt: timestamp(e.ObservedAt),
				ReceivedAt: timestamp(e.ReceivedAt), EgressRegion: e.EgressRegion, Data: e.Data, Partial: e.incomplete()})
			if err != nil {
				return entryFailure("save_current", e, err)
			}
			if data := v2HistoryData(state.Provider, e); data != nil {
				if _, err := q.AddHarvestV2ResultHistory(ctx, dbgen.AddHarvestV2ResultHistoryParams{ID: id, Provider: state.Provider,
					SourceKey: e.SourceKey, Section: e.Section, ConditionKey: e.ConditionKey, ContentHash: e.ContentHash, Operation: e.Operation,
					Position: e.Position, ObservedAt: timestamp(e.ObservedAt), ReceivedAt: timestamp(e.ReceivedAt), EgressRegion: e.EgressRegion, Data: data}); err != nil {
					return entryFailure("save_history", e, err)
				}
			}
			if err := projectV2Result(ctx, q, state.Provider, id, e, current > 0); err != nil {
				return entryFailure("project_result", e, err)
			}
		}
		return saveV2Cursor(ctx, q, state.Provider, page)
	})
}

func saveV2Cursor(ctx context.Context, q *dbgen.Queries, provider string, page v2ResultPage) error {
	return q.SaveHarvestV2ResultCursor(ctx, dbgen.SaveHarvestV2ResultCursorParams{
		Provider: provider, Cursor: page.Cursor, Position: page.Position, MemberVersion: page.MemberVersion})
}

func v2HistoryData(provider string, result v2Result) []byte {
	if provider == "steam" {
		switch result.Section {
		case "price", "players":
			return result.Data
		case "rich_details":
			var source map[string]jsontext.Value
			if json.Unmarshal(result.Data, &source) != nil {
				return nil
			}
			daily := make(map[string]jsontext.Value)
			for _, key := range []string{"release", "platforms", "is_free", "supported_languages", "languages", "truncated", "invalid"} {
				if v, ok := source[key]; ok {
					daily[key] = v
				}
			}
			body, _ := json.Marshal(daily)
			return body
		}
	} else if provider == "web" && result.Operation != "confirmed" &&
		(result.Section == "http" || result.Section == "dns" || result.Section == "tls") {
		return result.Data
	}
	return nil
}
