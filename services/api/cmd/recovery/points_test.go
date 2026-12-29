package main

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"uuid"
)

func mark(t *testing.T, root string, age time.Duration) string {
	t.Helper()
	id := uuid.NewV7().String()
	dir := filepath.Join(root, id)
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	must(os.Mkdir(dir, 0700))
	now := time.Now().UTC().Add(-age)
	m := manifest{ID: id, Format: 1, Migration: 1, Started: now, Finished: now, Snapshot: now, Database: "fixture", Environment: "development", Complete: true, Roles: map[string]totals{}}
	save := func(name string, b []byte) fileInfo {
		path := filepath.Join(dir, name)
		must(os.WriteFile(path, b, 0600))
		h, e := digest(t.Context(), path)
		must(e)
		return h
	}
	m.Dump = save(archive, []byte("PGDMP"))
	m.Inventory = save(objects, nil)
	b, e := json.Marshal(m)
	must(e)
	save(seal, []byte(save(metadata, b).SHA))
	return id
}

func TestPoints(t *testing.T) {
	root := t.TempDir()
	if e := os.Chmod(root, 0700); e != nil {
		t.Fatal(e)
	}
	a := mark(t, root, 16*24*time.Hour)
	if e := attempt(root, "success"); e != nil {
		t.Fatal(e)
	}
	o := options{root: root, days: 14, apply: true}
	ctx := t.Context()
	if !errors.Is(o.run(ctx, "prune"), errReview) {
		t.Fatal("expired last point")
	}
	if _, e := verify(ctx, root, a); e != nil {
		t.Fatal("lost last copy")
	}
	b := mark(t, root, time.Hour)
	partial := filepath.Join(root, ".partial-"+uuid.NewV7().String())
	if e := os.Mkdir(partial, 0700); e != nil {
		t.Fatal(e)
	}
	if e := attempt(root, "started"); e != nil {
		t.Fatal(e)
	}
	if o.run(ctx, "prune") == nil {
		t.Fatal("incomplete backup allowed expiry")
	}
	if e := attempt(root, "success"); e != nil {
		t.Fatal(e)
	}
	dry := options{root: root, days: 14}
	if dry.run(ctx, "prune") != nil {
		t.Fatal("dry run")
	}
	if _, e := verify(ctx, root, a); e != nil {
		t.Fatal("dry run deleted point")
	}
	if e := o.run(ctx, "prune"); e != nil {
		t.Fatal(e)
	}
	if _, e := os.Stat(partial); e != nil {
		t.Fatal("deleted unrelated directory")
	}
	if _, e := verify(ctx, root, a); e == nil {
		t.Fatal("expired point")
	}
	if _, e := verify(ctx, root, b); e != nil {
		t.Fatal(e)
	}
	if err := os.WriteFile(filepath.Join(root, b, archive), []byte("PGDMX"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, e := verify(ctx, root, b); e == nil {
		t.Fatal("accepted corruption")
	}
	if _, e := verify(ctx, root, "../"+b); e == nil {
		t.Fatal("accepted path")
	}
	if e := os.Remove(filepath.Join(root, b, objects)); e != nil {
		t.Fatal(e)
	}
	if o.run(ctx, "status") == nil {
		t.Fatal("lost inventory")
	}
}

func TestTarget(t *testing.T) {
	db := platform.DatabaseConfig{Host: "127.0.0.1", Port: 5432, Name: "gofurry"}
	if validTarget(db, "127.0.0.1:5432/gofurry") {
		t.Fatal("live name")
	}
	db.Name = "gofurry_restore_spare"
	if validTarget(db, "localhost:5432/"+db.Name) || !validTarget(db, "127.0.0.1:5432/"+db.Name) {
		t.Fatal("confirmation")
	}
}

func TestEvidence(t *testing.T) {
	r := object{Role: "original", SHA: strings.Repeat("a", 64), Bytes: 1, State: "active"}
	if classify(&r, nil, false) != "unchecked" || classify(&r, nil, true) != "missing_original" {
		t.Fatal("partial inventory")
	}
	for state, want := range map[string]string{"present": "matched", "denied": "inconclusive", "timeout": "inconclusive", "unavailable": "inconclusive", "throttled": "inconclusive", "deleted": "deletion_hold"} {
		s := r
		s.State = state
		if got := classify(&r, &s, true); got != want {
			t.Errorf("%s: %s", state, got)
		}
	}
	s := r
	s.State = "present"
	s.SHA = strings.Repeat("b", 64)
	if classify(&r, &s, true) != "proof_mismatch" || classify(nil, &s, true) != "unreferenced_review" {
		t.Fatal("proof")
	}
	r.Role = "thumbnail"
	if classify(&r, nil, true) != "missing_thumbnail" {
		t.Fatal("variant")
	}
	r.State = "cleanup"
	if classify(&r, nil, true) != "cleanup_recheck" {
		t.Fatal("false ACK")
	}
	r.State = "pending"
	if classify(&r, &s, true) != "staging_review" {
		t.Fatal("unconfirmed")
	}
	const row = "{\"bucket\":\"private\",\"key\":\"k\",\"environment\":\"development\",\"state\":\"present\",\"point\":\"a\"}\n"
	m := manifest{ID: "a", Environment: "development"}
	for _, bad := range []string{row + row, strings.Replace(row, "development", "production", 1), strings.Replace(row, "\"a\"", "\"b\"", 1), row[:26]} {
		if !errors.Is(merge(t.Context(), m, strings.NewReader(""), strings.NewReader(bad), false, func(any) error { return nil }), errInvalid) {
			t.Fatal("malformed inventory accepted")
		}
	}
}

type inventoryStore struct{}

func (inventoryStore) ListRecovery(context.Context, string, string, int32) storage.Listing {
	return storage.Listing{Keys: []string{"support/item"}}
}

func (inventoryStore) CheckRecovery(context.Context, string) storage.Observation {
	return storage.Observation{Status: "not_found"}
}

func TestConflictingListing(t *testing.T) {
	o := options{rate: 50, pages: 1, prefix: "support/", limit: 10}
	var items []object
	emit := func(v any) error { items = append(items, v.(object)); return nil }
	if o.observe(t.Context(), manifest{}, inventoryStore{}, emit) != nil || len(items) != 1 || items[0].State != "unknown" {
		t.Fatal("conflicting LIST and HEAD")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if o.observe(ctx, manifest{}, inventoryStore{}, emit) == nil || len(items) != 1 {
		t.Fatal("ignored cancellation")
	}
}
