package collection

import (
	"context"
	"crypto/sha256"
	json "encoding/json/v2"
	"errors"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

const maxDiscoveryPending = 512

type Discovery struct {
	pool   *pgxpool.Pool
	http   *http.Client
	base   string
	token  string
	intake *Intake
	config platform.DiscoveryConfig
}

func NewDiscovery(pool *pgxpool.Pool, cfg *platform.HarvestConfig, intake *Intake) *Discovery {
	if cfg == nil || cfg.Discovery == nil {
		return nil
	}
	d := *cfg.Discovery
	return &Discovery{pool: pool, http: newHarvestHTTP(cfg.URL), base: strings.TrimSuffix(cfg.URL, "/"), token: cfg.ResultsToken, intake: intake, config: d}
}

func (d *Discovery) Close() { d.http.CloseIdleConnections() }

func (d *Discovery) Run(ctx context.Context, report func()) {
	timer := time.NewTimer(0)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
		if err := d.Tick(ctx); err != nil && ctx.Err() == nil {
			report()
		}
		timer.Reset(d.config.PollInterval)
	}
}

type DiscoveryStatus struct {
	Paused        bool   `json:"paused"`
	Backfill      bool   `json:"backfill"`
	Watermark     int64  `json:"watermark"`
	WindowStarted int64  `json:"window_started"`
	AppID         int64  `json:"last_appid"`
	Pending       int    `json:"pending"`
	Pages         int64  `json:"pages"`
	Rows          int64  `json:"rows_seen"`
	Windows       int64  `json:"completed_windows"`
	Admitted      int64  `json:"submitted"`
	SelectedToday int32  `json:"selected_today"`
	ExploredToday int32  `json:"explored_today"`
	LastCode      string `json:"last_code"`
}

func (d *Discovery) Status(ctx context.Context) (DiscoveryStatus, error) {
	q := dbgen.New(d.pool)
	s, err := q.GetSteamDiscovery(ctx, d.config.Namespace)
	if errors.Is(err, pgx.ErrNoRows) {
		return DiscoveryStatus{}, nil
	}
	if err != nil {
		return DiscoveryStatus{}, err
	}
	pending, err := discoveryPending(s)
	return DiscoveryStatus{s.Paused, s.Backfill, s.Watermark, s.WindowStarted, s.LastAppid, len(pending),
		s.Pages, s.RowsSeen, s.Windows, s.Admitted, s.SelectedToday, s.ExploredToday, s.LastCode}, err
}

func (d *Discovery) locked(ctx context.Context, f func(*pgxpool.Conn, *dbgen.Queries, dbgen.SteamDiscoveryState) error) error {
	conn, err := d.pool.Acquire(ctx)
	if err != nil {
		return err
	}
	defer conn.Release()
	q := dbgen.New(conn)
	locked, err := q.LockSteamDiscovery(ctx)
	if err != nil {
		return err
	}
	if !locked {
		return errBusy
	}
	defer func() {
		unlock, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Second)
		defer cancel()
		if q.UnlockSteamDiscovery(unlock) != nil {
			_ = conn.Conn().Close(unlock)
		}
	}()
	if err = q.InitSteamDiscovery(ctx, d.config.Namespace); err != nil {
		return err
	}
	state, err := q.GetSteamDiscovery(ctx, d.config.Namespace)
	if err != nil {
		return err
	}
	return f(conn, q, state)
}

func (d *Discovery) Configure(ctx context.Context, paused, backfill bool) error {
	return d.locked(ctx, func(_ *pgxpool.Conn, q *dbgen.Queries, s dbgen.SteamDiscoveryState) error {
		if backfill && s.WindowStarted != 0 {
			return errors.New("finish the current scan window before starting a backfill")
		}
		return q.ConfigureSteamDiscovery(ctx, dbgen.ConfigureSteamDiscoveryParams{Namespace: s.Namespace, Paused: paused, StartBackfill: backfill})
	})
}

type catalogRow struct {
	ID          uint32 `json:"appid"`
	Name        string `json:"name"`
	Modified    int64  `json:"last_modified"`
	PriceChange uint64 `json:"price_change_number"`
}
type catalogEntry struct {
	AppID        int64     `json:"app_id"`
	Name         string    `json:"name"`
	LastModified int64     `json:"last_modified"`
	PriceChange  string    `json:"price_change_number"`
	ObservedAt   time.Time `json:"observed_at"`
}
type discoveryPage struct {
	Apps []catalogRow
	More bool
	Last uint32
}
type discoveryPick struct {
	AppID    uint32 `json:"app_id"`
	Modified int64  `json:"last_modified"`
	Priority int    `json:"priority"`
}

func discoveryPending(s dbgen.SteamDiscoveryState) ([]discoveryPick, error) {
	var out []discoveryPick
	if json.Unmarshal(s.Pending, &out) != nil || out == nil || len(out) > maxDiscoveryPending {
		return nil, errProtocol
	}
	return out, nil
}

func (d *Discovery) Tick(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	err := d.locked(ctx, func(conn *pgxpool.Conn, q *dbgen.Queries, s dbgen.SteamDiscoveryState) error {
		if s.Paused {
			return nil
		}
		pending, err := discoveryPending(s)
		if err != nil {
			return err
		}
		if len(pending) != 0 {
			pending, err = d.drain(ctx, conn, s.Namespace, pending)
			if err != nil {
				return err
			}
		}
		now := time.Now().UTC()
		if s.NextAt.Valid && now.Before(s.NextAt.Time) || len(pending)+int(d.config.PageSize) > maxDiscoveryPending {
			return nil
		}
		if s.WindowStarted == 0 {
			return q.OpenSteamDiscoveryWindow(ctx, dbgen.OpenSteamDiscoveryWindowParams{Namespace: s.Namespace,
				WindowStarted: now.Unix(), PageLimit: d.config.PageSize})
		}
		page, err := d.fetchCatalogPage(ctx, s.LastAppid, d.config.PageSize)
		if err != nil {
			code := "catalog_unavailable"
			if errors.Is(err, errProtocol) {
				code = "invalid_catalog_page"
			}
			saveErr := q.RetrySteamDiscoveryPage(ctx, dbgen.RetrySteamDiscoveryPageParams{Namespace: s.Namespace, Code: code, Delay: 30})
			return errors.Join(err, saveErr)
		}
		return d.commitPage(ctx, conn, s, pending, page, now.Unix()/86400)
	})
	if errors.Is(err, errBusy) {
		return nil
	}
	return err
}

func (d *Discovery) fetchCatalogPage(ctx context.Context, after int64, limit int32) (discoveryPage, error) {
	path := "/internal/v2/discovery/steam/catalog?after=" + strconv.FormatInt(after, 10) + "&limit=" + strconv.Itoa(int(limit))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, d.base+path, nil)
	if err != nil {
		return discoveryPage{}, errProtocol
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "Bearer "+d.token)
	res, err := d.http.Do(req)
	if err != nil {
		return discoveryPage{}, errNetwork
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return discoveryPage{}, remoteStatus(res.StatusCode)
	}
	const bodyLimit = 256 << 10
	raw, err := io.ReadAll(io.LimitReader(res.Body, bodyLimit+1))
	if err != nil {
		return discoveryPage{}, errNetwork
	}
	var entries []catalogEntry
	if len(raw) > bodyLimit || json.Unmarshal(raw, &entries, json.RejectUnknownMembers(true)) != nil || entries == nil || len(entries) > int(limit) {
		return discoveryPage{}, errProtocol
	}
	out := discoveryPage{Apps: make([]catalogRow, 0, len(entries)), Last: uint32(after), More: len(entries) == int(limit)}
	for _, entry := range entries {
		price, err := strconv.ParseUint(entry.PriceChange, 10, 64)
		if err != nil || entry.AppID <= int64(out.Last) || entry.AppID > 1<<32-1 || entry.LastModified <= 0 ||
			len(entry.Name) > 192 || entry.Name == "" || steamPlainText(entry.Name, 192) != entry.Name || entry.ObservedAt.IsZero() {
			return discoveryPage{}, errProtocol
		}
		out.Last = uint32(entry.AppID)
		out.Apps = append(out.Apps, catalogRow{ID: out.Last, Name: entry.Name, Modified: entry.LastModified, PriceChange: price})
	}
	return out, nil
}

var discoveryTitle = regexp.MustCompile(`(?i)\b(?:furry|fox(?:es)?|wolf|wolves|anthropomorphic|badgers?|otters?|furries)\b|兽人|狐狸|尾巴`)

func (d *Discovery) picks(rows []catalogRow, known []dbgen.SteamDiscoveryKnownRow, day int64) []discoveryPick {
	byKey := make(map[string]dbgen.SteamDiscoveryKnownRow, len(known))
	for _, k := range known {
		byKey[k.ExternalKey] = k
	}
	picked := make([]discoveryPick, 0, len(rows))
	for _, row := range rows {
		status := byKey[strconv.FormatUint(uint64(row.ID), 10)]
		if status.Bound || status.Modified >= row.Modified || status.Reason == "operator_dismissed" {
			continue
		}
		priority := 0
		switch {
		case slices.Contains(d.config.Seeds, row.ID), status.Known:
			priority = 3
		case discoveryTitle.MatchString(row.Name):
			priority = 2
		case d.config.ExplorePerDay > 0:
			input := strconv.AppendUint(nil, uint64(row.ID), 10)
			digest := sha256.Sum256(strconv.AppendInt(append(input, '/'), day, 36))
			if digest[0] < 4 {
				priority = 1
			}
		}
		if priority > 0 {
			picked = append(picked, discoveryPick{row.ID, row.Modified, priority})
		}
	}
	slices.SortStableFunc(picked, func(a, b discoveryPick) int { return b.Priority - a.Priority })
	return picked
}

func (d *Discovery) commitPage(ctx context.Context, conn *pgxpool.Conn, s dbgen.SteamDiscoveryState, pending []discoveryPick, page discoveryPage, day int64) error {
	return pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		keys := make([]string, 0, len(page.Apps))
		for _, row := range page.Apps {
			keys = append(keys, strconv.FormatUint(uint64(row.ID), 10))
		}
		known, err := q.SteamDiscoveryKnown(ctx, keys)
		if err != nil {
			return err
		}
		var explored int32
		already := s.ExploredToday
		if s.BudgetDay != day {
			already = 0
		}
		var added int32
		for _, pick := range d.picks(page.Apps, known, day) {
			if index := slices.IndexFunc(pending, func(p discoveryPick) bool { return p.AppID == pick.AppID }); index >= 0 {
				pending[index].Modified = max(pending[index].Modified, pick.Modified)
				pending[index].Priority = max(pending[index].Priority, pick.Priority)
				continue
			}
			if pick.Priority == 1 {
				if already+explored >= d.config.ExplorePerDay {
					continue
				}
				explored++
			}
			pending = append(pending, pick)
			added++
		}
		raw, err := json.Marshal(pending)
		if err != nil {
			return err
		}
		delay := int32(d.config.PollInterval.Seconds())
		if !page.More {
			delay = int32(d.config.ScanInterval.Seconds())
		}
		return q.CommitSteamDiscoveryPage(ctx, dbgen.CommitSteamDiscoveryPageParams{Namespace: s.Namespace, Pending: raw, LastAppid: int64(page.Last),
			Complete: !page.More, Delay: delay, Day: day, Selected: added, Explored: explored, RowsSeen: int32(len(page.Apps))})
	})
}

func (d *Discovery) drain(ctx context.Context, conn *pgxpool.Conn, namespace string, pending []discoveryPick) ([]discoveryPick, error) {
	slices.SortStableFunc(pending, func(a, b discoveryPick) int { return b.Priority - a.Priority })
	remaining := make([]discoveryPick, 0, len(pending))
	var admitted int32
	err := pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		if err := q.LockIntakeAdmission(ctx); err != nil {
			return err
		}
		day := time.Now().UTC().Unix() / 86400
		used, err := q.SteamDiscoveryAdmissions(ctx, dbgen.SteamDiscoveryAdmissionsParams{Namespace: namespace, Day: day})
		if err != nil {
			return err
		}
		room := min(4, int(d.config.CandidatesPerDay-used))
		for i, pick := range pending {
			if i >= 16 || room <= 0 {
				remaining = append(remaining, pending[i:]...)
				break
			}
			key := strconv.FormatUint(uint64(pick.AppID), 10)
			source, err := intakeSource("steam", key)
			if err != nil {
				return err
			}
			row, err := q.LockIntakeCandidate(ctx, dbgen.LockIntakeCandidateParams{PlatformCode: "steam", ExternalKey: key})
			fresh := errors.Is(err, pgx.ErrNoRows)
			if fresh {
				row, err = d.intake.submit(ctx, q, source, "discovery")
			}
			if errors.Is(err, ErrIntakeCapacity) {
				remaining = append(remaining, pick)
				continue
			}
			if err != nil {
				return err
			}
			if !fresh && row.DiscoveryModified > 0 && pick.Modified > row.DiscoveryModified && row.GameID == nil &&
				(row.State == "resolving" || row.NextAt.Valid && (row.State == "discovered" || row.State == "deferred")) {
				remaining = append(remaining, pick)
				continue
			}
			reopened, err := q.ReopenSteamDiscoveryCandidate(ctx, dbgen.ReopenSteamDiscoveryCandidateParams{ID: row.ID, DiscoveryModified: pick.Modified})
			if err != nil {
				return err
			}
			if err = q.NoteSteamDiscoveryCandidate(ctx, dbgen.NoteSteamDiscoveryCandidateParams{ID: row.ID, DiscoveryModified: pick.Modified}); err != nil {
				return err
			}
			if fresh || reopened == 1 {
				admitted++
				room--
			}
		}
		if len(remaining) == len(pending) {
			return nil
		}
		raw, err := json.Marshal(remaining)
		if err != nil {
			return err
		}
		return q.SaveSteamDiscoveryQueue(ctx, dbgen.SaveSteamDiscoveryQueueParams{Namespace: namespace, Pending: raw, Admitted: admitted, Day: day})
	})
	if err != nil {
		return pending, err
	}
	return remaining, nil
}
