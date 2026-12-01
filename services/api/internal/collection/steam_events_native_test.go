//go:build integration

package collection

import (
	"encoding/json/v2"
	"flag"
	"fmt"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var steamEventNativeConfig = flag.String("steam-events-native-config", "", "explicit isolated Store Events Consumer database YAML")

func TestSteamEventNativeVersioning(t *testing.T) {
	if *steamEventNativeConfig == "" {
		t.Skip("requires an isolated Consumer database containing one verified Steam event")
	}
	cfg, err := platform.LoadConfig(*steamEventNativeConfig)
	must(t, err)
	if cfg.Database == nil || !strings.HasSuffix(cfg.Database.Name, "_test") {
		t.Fatal("requires an isolated *_test database")
	}
	ctx := t.Context()
	pool, err := database.Open(ctx, *cfg.Database)
	must(t, err)
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	must(t, err)
	defer tx.Rollback(ctx)
	q := dbgen.New(tx)
	var row dbgen.EligibleSteamEventObservationsRow
	var id uuid.UUID
	var gid, announcement, public string
	var language int
	must(t, tx.QueryRow(ctx, `SELECT e.id,e.game_source_id,e.collection_source_id,e.binding_id,e.target_id,
		e.namespace,e.scope_key,e.requested_locale,e.egress_region,e.observation_id,e.content_hash,
		e.observed_at,e.confirmed_at,e.event_gid,e.announcement_gid,e.language,g.public_id FROM game_steam_events e
		JOIN game_sources s ON s.id=e.game_source_id JOIN games g ON g.id=s.game_id WHERE e.eligible LIMIT 1`).
		Scan(&id, &row.GameSourceID, &row.CollectionSourceID, &row.BindingID, &row.TargetID, &row.Namespace, &row.ScopeKey,
			&row.RequestedLocale, &row.EgressRegion, &row.ObservationID, &row.ContentHash, &row.ObservedAt, &row.ConfirmedAt,
			&gid, &announcement, &language, &public))
	versions := func() int {
		var count int
		must(t, tx.QueryRow(ctx, "SELECT count(*) FROM game_steam_event_versions WHERE event_id=$1", id).Scan(&count))
		return count
	}
	advance := func() {
		next := uuid.NewV7()
		row.ObservationID = &next
		row.ObservedAt.Time = row.ObservedAt.Time.Add(time.Second)
		row.ConfirmedAt.Time = row.ConfirmedAt.Time.Add(time.Second)
	}
	before := versions()
	now := time.Now().Unix()
	published := true
	votes := 20
	event := steamEvent{EventGID: gid, AnnouncementGID: announcement, Headline: "R3 version test", Body: "[h2]First[/h2]",
		Language: &language, Published: &published, Post: &now, Update: &now, VotesUp: &votes}
	advance()
	must(t, saveSteamEvent(ctx, q, row, steamEventPage{}, event))
	if versions() != before+1 {
		t.Fatal("first new body did not receive one version")
	}
	advance()
	votes = 21
	must(t, saveSteamEvent(ctx, q, row, steamEventPage{}, event))
	var got int
	must(t, tx.QueryRow(ctx, "SELECT (metrics->>'vote_up_count')::int FROM game_steam_events WHERE id=$1", id).Scan(&got))
	if versions() != before+1 || got != 21 {
		t.Fatalf("metrics-only update created a version or lost its count: versions=%d, count=%d", versions(), got)
	}
	event.VotesUp = nil
	event.Body = "[h2]Revised[/h2]"
	now++
	advance()
	must(t, saveSteamEvent(ctx, q, row, steamEventPage{}, event))
	must(t, tx.QueryRow(ctx, "SELECT (metrics->>'vote_up_count')::int FROM game_steam_events WHERE id=$1", id).Scan(&got))
	detail, err := q.SteamEventOperationsDetail(ctx, dbgen.SteamEventOperationsDetailParams{PublicID: public, ID: id})
	must(t, err)
	if versions() != before+2 || got != 21 || !strings.Contains(string(detail.Previous), "First") ||
		!strings.Contains(detail.Html, "Revised") || detail.ObservationID != *row.ObservationID {
		t.Fatalf("revised body, latest provenance, previous revision, or known counter missing")
	}
}

func TestSteamEventNativeGroupedOperations(t *testing.T) {
	if *steamEventNativeConfig == "" {
		t.Skip("requires an isolated Consumer database containing one verified Steam event")
	}
	cfg, err := platform.LoadConfig(*steamEventNativeConfig)
	must(t, err)
	if cfg.Database == nil || !strings.HasSuffix(cfg.Database.Name, "_test") {
		t.Fatal("requires an isolated *_test database")
	}
	ctx := t.Context()
	pool, err := database.Open(ctx, *cfg.Database)
	must(t, err)
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	must(t, err)
	defer tx.Rollback(ctx)
	q := dbgen.New(tx)

	var sample uuid.UUID
	var public string
	must(t, tx.QueryRow(ctx, `SELECT e.id,g.public_id FROM game_steam_events e JOIN game_sources s ON s.id=e.game_source_id
		JOIN games g ON g.id=s.game_id WHERE e.eligible LIMIT 1`).Scan(&sample, &public))
	prefix := "Grouped operations " + uuid.NewV7().String()
	insert := func(egress, gid, title string, language int, published *time.Time, hidden bool) {
		t.Helper()
		_, err := tx.Exec(ctx, `INSERT INTO game_steam_events
		 (id,game_source_id,collection_source_id,binding_id,target_id,namespace,scope_key,requested_locale,egress_region,
		  observation_id,content_hash,observed_at,confirmed_at,event_gid,announcement_gid,language,headline,
		  published_at,eligible,hidden,body_hash,metadata,metrics)
		 SELECT $1,game_source_id,collection_source_id,binding_id,target_id,namespace,scope_key,requested_locale,$2,
		  observation_id,content_hash,observed_at,confirmed_at,$3,$3,$4,$5,$6,true,$7,body_hash,metadata,metrics
		 FROM game_steam_events WHERE id=$8`, uuid.NewV7(), egress, gid, language, title, published, hidden, sample)
		must(t, err)
	}
	base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	for i := range 32 {
		day := base.AddDate(0, 0, 32-i)
		gid := fmt.Sprintf("100000000000000000%02d", i)
		insert("news-test", gid, prefix+" English", 0, &day, i == 0)
		insert("news-test", gid, prefix+" Chinese", 6, &day, false)
	}
	insert("news-test", "10000000000000000098", prefix+" Undated", 0, nil, false)
	otherScope := base.AddDate(0, 0, 1)
	insert("news-test-other", "10000000000000000000", prefix+" Other scope", 0, &otherScope, false)

	filter := dbgen.SteamEventOperationsPageParams{PublicID: public, Search: prefix}
	first, err := q.SteamEventOperationsPage(ctx, filter)
	must(t, err)
	if len(first) != 31 || !first[0].PublishedAt.Time.Equal(base.AddDate(0, 0, 32)) {
		t.Fatalf("expected 31 rows and the latest published date first, got %d groups", len(first))
	}
	filter.BeforeID = first[29].ID
	second, err := q.SteamEventOperationsPage(ctx, filter)
	must(t, err)
	if len(second) != 4 || second[0].ID != first[30].ID || second[3].PublishedAt.Valid {
		t.Fatalf("expected four groups with the next day first and undated last, got %d", len(second))
	}
	for _, group := range first[:30] {
		var variants []struct{ ID uuid.UUID }
		must(t, json.Unmarshal(group.Variants, &variants, json.MatchCaseInsensitiveNames(true)))
		if len(variants) != 2 {
			t.Fatalf("paired versions were split: %d variants", len(variants))
		}
	}

	filter.BeforeID, filter.Locale, filter.Visibility = uuid.Nil(), "en", "hidden"
	hidden, err := q.SteamEventOperationsPage(ctx, filter)
	must(t, err)
	if len(hidden) != 1 || hidden[0].ID != first[0].ID {
		t.Fatalf("expected only the group with a hidden English version, got %d", len(hidden))
	}
	var variants []struct {
		Language int
		Matches  bool
		Hidden   bool
	}
	must(t, json.Unmarshal(hidden[0].Variants, &variants, json.MatchCaseInsensitiveNames(true)))
	if len(variants) != 2 || variants[0].Language != 0 || !variants[0].Matches || !variants[0].Hidden ||
		variants[1].Language != 6 || variants[1].Matches || variants[1].Hidden {
		t.Fatal("the English visibility filter altered or excluded the Chinese version")
	}
	filter.Locale = "zh"
	hidden, err = q.SteamEventOperationsPage(ctx, filter)
	must(t, err)
	if len(hidden) != 0 {
		t.Fatal("a hidden English version incorrectly matched the Chinese filter")
	}
}
