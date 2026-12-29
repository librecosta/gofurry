package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	json "encoding/json/v2"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"time"
	"uuid"
)

const (
	archive  = "database.dump"
	objects  = "objects.jsonl"
	metadata = "manifest.json"
	seal     = "manifest.sha256"
)

type fileInfo struct {
	Bytes int64  `json:"bytes"`
	SHA   string `json:"sha256"`
}

type totals struct {
	Count int64 `json:"count"`
	Bytes int64 `json:"known_bytes"`
}

type manifest struct {
	Format      int               `json:"format"`
	ID          string            `json:"id"`
	Database    string            `json:"database"`
	Environment string            `json:"environment"`
	Started     time.Time         `json:"started"`
	Snapshot    time.Time         `json:"snapshot"`
	Finished    time.Time         `json:"finished"`
	Server      string            `json:"server"`
	Tool        string            `json:"tool"`
	Revision    string            `json:"revision,omitempty"`
	Migration   int64             `json:"migration"`
	Dump        fileInfo          `json:"custom_dump"`
	Inventory   fileInfo          `json:"inventory"`
	Roles       map[string]totals `json:"by_role"`
	Total       totals            `json:"total"`
	DumpMS      int64             `json:"dump_ms"`
	InventoryMS int64             `json:"inventory_ms"`
	Complete    bool              `json:"complete"`
}

type result struct {
	State string    `json:"state"`
	At    time.Time `json:"at"`
}

func private(i os.FileInfo) bool { return runtime.GOOS == "windows" || i.Mode().Perm()&0077 == 0 }
func validID(id string) bool {
	u, e := uuid.Parse(id)
	return e == nil && u.String() == id && u != uuid.Nil()
}

func writeFile(path string, write func(io.Writer) error) error {
	f, e := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return errors.New("cannot create private output")
	}
	defer func() { _ = f.Close() }()
	if e = write(f); e != nil {
		return e
	}
	if f.Sync() != nil || f.Close() != nil {
		return errors.New("cannot persist output")
	}
	return nil
}

func attempt(root, state string) error {
	tmp := filepath.Join(root, ".attempt-"+uuid.NewV7().String())
	if err := writeFile(tmp, func(w io.Writer) error { return json.MarshalWrite(w, result{state, time.Now().UTC()}) }); err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(root, "last.json"))
}

type cancellable struct {
	ctx context.Context
	r   io.Reader
}

func (c cancellable) Read(buf []byte) (int, error) {
	if err := c.ctx.Err(); err != nil {
		return 0, err
	}
	return c.r.Read(buf)
}

func digest(ctx context.Context, path string) (fileInfo, error) {
	i, e := os.Lstat(path)
	if e != nil || !i.Mode().IsRegular() || !private(i) {
		return fileInfo{}, errInvalid
	}
	f, e := os.Open(path)
	if e != nil {
		return fileInfo{}, errInvalid
	}
	defer func() { _ = f.Close() }()
	h := sha256.New()
	n, e := io.Copy(h, cancellable{ctx, f})
	if e != nil || n != i.Size() {
		return fileInfo{}, errInvalid
	}
	return fileInfo{n, hex.EncodeToString(h.Sum(nil))}, nil
}

func verify(ctx context.Context, root, id string) (m manifest, err error) {
	if !validID(id) {
		return m, errInvalid
	}
	path := filepath.Join(root, id)
	dir, e := os.Lstat(path)
	if e != nil || !dir.IsDir() || !private(dir) {
		return m, errInvalid
	}
	hash, e := digest(ctx, filepath.Join(path, metadata))
	if e != nil || hash.Bytes > 65536 {
		return m, errInvalid
	}
	check, e := os.Lstat(filepath.Join(path, seal))
	if e != nil || !check.Mode().IsRegular() || check.Size() != 64 {
		return m, errInvalid
	}
	data, e := os.ReadFile(filepath.Join(path, seal))
	if e != nil || string(data) != hash.SHA {
		return m, errInvalid
	}
	data, e = os.ReadFile(filepath.Join(path, metadata))
	if e != nil || json.Unmarshal(data, &m, json.RejectUnknownMembers(true)) != nil || m.Format != 1 || m.ID != id || !m.Complete ||
		!identifier.MatchString(m.Database) || (m.Environment != "production" && m.Environment != "development") || m.Migration <= 0 ||
		m.Started.IsZero() || m.Snapshot.IsZero() || m.Finished.IsZero() || m.Total.Bytes < 0 || m.Total.Count < 0 || m.Finished.Before(m.Started) || m.Dump.Bytes <= 0 || m.Roles == nil {
		return m, errInvalid
	}
	for name, want := range map[string]fileInfo{objects: m.Inventory, archive: m.Dump} {
		got, e := digest(ctx, filepath.Join(path, name))
		if e != nil || want != got {
			return m, errInvalid
		}
	}
	return m, nil
}

func (o options) list(ctx context.Context, prune bool) error {
	if o.days < 7 || o.days > 14 {
		return errors.New("retention must be 7 to 14 days")
	}
	var out struct {
		Last       result    `json:"last_attempt"`
		Valid      int       `json:"valid"`
		Bytes      int64     `json:"bytes"`
		Latest     time.Time `json:"last_success"`
		Snapshot   time.Time `json:"latest_snapshot"`
		Late       bool      `json:"rpo_exceeded"`
		Invalid    []string  `json:"invalid"`
		IDs        []string  `json:"points_newest_first"`
		Candidates []string  `json:"candidates"`
		Applied    bool      `json:"apply"`
	}
	last, e := os.ReadFile(filepath.Join(o.root, "last.json"))
	if e == nil {
		_ = json.Unmarshal(last, &out.Last)
	}
	entries, e := os.ReadDir(o.root)
	if e != nil {
		return e
	}
	var points []manifest
	for _, entry := range entries {
		if !validID(entry.Name()) {
			continue
		}
		m, e := verify(ctx, o.root, entry.Name())
		if e != nil {
			out.Invalid = append(out.Invalid, entry.Name())
			continue
		}
		if len(points) > 0 && (points[0].Database != m.Database || points[0].Environment != m.Environment) {
			return errors.New("mixed recovery sources")
		}
		points = append(points, m)
	}
	sort.Slice(points, func(i, j int) bool { return points[i].Snapshot.After(points[j].Snapshot) })
	for i, p := range points {
		out.Valid++
		out.IDs = append(out.IDs, p.ID)
		for _, name := range []string{metadata, seal, objects, archive} {
			info, err := os.Lstat(filepath.Join(o.root, p.ID, name))
			if err != nil {
				return errInvalid
			}
			out.Bytes += info.Size()
		}
		if i == 0 {
			out.Latest = p.Finished
			out.Snapshot = p.Snapshot
		} else if time.Since(p.Finished) > time.Duration(o.days)*24*time.Hour {
			out.Candidates = append(out.Candidates, p.ID)
		}
	}
	out.Late = out.Valid == 0 || time.Since(out.Snapshot) > 24*time.Hour || time.Until(out.Snapshot) > time.Minute
	out.Applied = o.apply
	if err := output(out); err != nil {
		return err
	}
	if out.Late || len(out.Invalid) > 0 || out.Last.State != "success" {
		return errReview
	}
	if prune && o.apply {
		for _, id := range out.Candidates {
			dir := filepath.Join(o.root, id)
			files, e := os.ReadDir(dir)
			if e != nil || len(files) != 4 {
				return errReview
			}
			if _, e = verify(ctx, o.root, id); e != nil {
				return e
			}
			expired := filepath.Join(o.root, ".expired-"+id)
			if e = os.Rename(dir, expired); e != nil {
				return e
			}
			for _, name := range []string{seal, metadata, archive, objects} {
				if e = os.Remove(filepath.Join(expired, name)); e != nil {
					return e
				}
			}
			if e = os.Remove(expired); e != nil {
				return e
			}
		}
	}
	return nil
}
