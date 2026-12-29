package main

import (
	"bufio"
	"context"
	_ "embed"
	"encoding/hex"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

//go:embed objects.sql
var objectSQL string

type object struct {
	Bucket      string `json:"bucket"`
	Environment string `json:"environment"`
	Owner       string `json:"owner,omitempty"`
	Content     string `json:"content,omitempty"`
	Image       string `json:"image,omitempty"`
	Role        string `json:"role,omitempty"`
	State       string `json:"state"`
	Key         string `json:"key"`
	MIME        string `json:"mime,omitempty"`
	Bytes       int64  `json:"bytes,omitempty"`
	SHA         string `json:"sha256,omitempty"`
	Point       string `json:"point"`
}

func (r object) order() string { return r.Bucket + "\x00" + r.Key }
func (r object) valid() bool {
	if r.State == "invalid" || r.Bytes < 0 || r.Key == "" || strings.ContainsAny(r.Key, "?#\r\n") || strings.Contains(r.Key, "://") {
		return false
	}
	if r.Bucket != "private" || r.Role == "attachment" {
		return true
	}
	ext := storage.GalleryExtension(r.MIME)
	if ext == "" || r.Role != "original" && ext != "webp" || r.Key != "gallery/"+r.Owner+"/"+r.Content+"/"+r.Role+"."+ext {
		return false
	}
	_, e := hex.DecodeString(r.SHA)
	return r.State == "cleanup" || r.Bytes > 0 && len(r.SHA) == 64 && e == nil
}

// Stream via pgx instead of collecting a sqlc :many result for a whole database.
func enumerate(ctx context.Context, tx pgx.Tx, m *manifest, dst io.Writer) error {
	rows, e := tx.Query(ctx, objectSQL, m.Environment)
	if e != nil {
		return errors.New("inventory query failed")
	}
	defer rows.Close()
	w := bufio.NewWriterSize(dst, 128<<10)
	m.Total = totals{}
	m.Roles = map[string]totals{}
	prev := ""
	for rows.Next() {
		var v object
		v.Point = m.ID
		if e = rows.Scan(&v.Bucket, &v.Environment, &v.Owner, &v.Content, &v.Image, &v.Role, &v.State, &v.Key, &v.MIME, &v.Bytes, &v.SHA); e != nil || v.Environment != m.Environment || !v.valid() || v.order() <= prev {
			return errors.New("invalid, duplicate or cross-environment object proof")
		}
		prev = v.order()
		if e = json.MarshalWrite(w, v); e != nil {
			return errors.New("cannot write inventory")
		}
		if e = w.WriteByte('\n'); e != nil {
			return e
		}
		t := m.Roles[v.Role]
		t.Count++
		t.Bytes += v.Bytes
		m.Roles[v.Role] = t
		m.Total.Count++
		m.Total.Bytes += v.Bytes
	}
	if rows.Err() != nil {
		return errors.New("incomplete object scan")
	}
	return w.Flush()
}

type stream struct {
	scanner  *bufio.Scanner
	previous string
	row      *object
}

func (s *stream) next(m manifest) error {
	s.row = nil
	if !s.scanner.Scan() {
		return s.scanner.Err()
	}
	var v object
	if json.Unmarshal(s.scanner.Bytes(), &v, json.RejectUnknownMembers(true)) != nil || v.Point != m.ID || v.Environment != m.Environment ||
		v.Key == "" || v.order() <= s.previous || v.Bytes < 0 || (v.Bucket != "private" && v.Bucket != "avatars" && v.Bucket != "editorial") {
		return errInvalid
	}
	s.previous = v.order()
	s.row = &v
	return nil
}

func classify(expected, seen *object, complete bool) string {
	if seen != nil {
		switch seen.State {
		case "deleted":
			return "deletion_hold"
		case "present", "missing":
		case "denied", "timeout", "unavailable", "throttled", "unknown":
			return "inconclusive"
		default:
			return "invalid_observation"
		}
	}
	if expected == nil {
		return "unreferenced_review"
	}
	if seen == nil && !complete {
		return "unchecked"
	}
	absent := seen == nil || seen.State == "missing"
	switch expected.State {
	case "expired", "cancelled", "cleanup":
		if absent {
			return "cleanup_recheck"
		}
		return "pending_deletion"
	case "pending":
		return "staging_review"
	}
	if absent {
		return "missing_" + expected.Role
	}
	if expected.Bytes > 0 && seen.Bytes > 0 && expected.Bytes != seen.Bytes {
		return "size_mismatch"
	}
	if expected.MIME != "" && seen.MIME != "" && expected.MIME != seen.MIME {
		return "type_mismatch"
	}
	if expected.SHA != "" && seen.SHA != "" && seen.SHA != expected.SHA {
		return "proof_mismatch"
	}
	if expected.SHA == "" || seen.SHA == "" || seen.Bytes == 0 {
		return "present_unproven"
	}
	return "matched"
}

func (o options) compare(ctx context.Context, m manifest) error {
	a, e := os.Open(filepath.Join(o.root, m.ID, objects))
	if e != nil {
		return errInvalid
	}
	defer func() { _ = a.Close() }()
	b, e := os.Open(o.inventory)
	if e != nil {
		return errors.New("cannot read inventory")
	}
	defer func() { _ = b.Close() }()
	return merge(ctx, m, a, b, o.complete, output)
}

func merge(ctx context.Context, m manifest, a, b io.Reader, complete bool, emit func(any) error) error {
	x, y := stream{scanner: bufio.NewScanner(a)}, stream{scanner: bufio.NewScanner(b)}
	if x.next(m) != nil || y.next(m) != nil {
		return errInvalid
	}
	counts := map[string]int64{}
	var processed int64
	review := false
	for x.row != nil || y.row != nil {
		if err := ctx.Err(); err != nil {
			return err
		}
		r, s := x.row, y.row
		if r != nil && s != nil {
			switch strings.Compare(r.order(), s.order()) {
			case -1:
				s = nil
			case 1:
				r = nil
			}
		}
		status := classify(r, s, complete)
		counts[status]++
		if status != "matched" {
			review = true
			ref := r
			if ref == nil {
				ref = s
			}
			if e := emit(map[string]any{"bucket": ref.Bucket, "key": ref.Key, "role": ref.Role, "status": status}); e != nil {
				return e
			}
		}
		if r != nil {
			processed++
			if processed%10000 == 0 {
				fmt.Fprintln(os.Stderr, "expected records checked", processed)
			}
			if e := x.next(m); e != nil {
				return e
			}
		}
		if s != nil {
			if e := y.next(m); e != nil {
				return e
			}
		}
	}
	if processed != m.Total.Count {
		return errInvalid
	}
	if e := emit(map[string]any{"summary": counts, "checked": processed, "point": m.ID, "complete_inventory": complete}); e != nil {
		return e
	}
	if review {
		return errReview
	}
	return nil
}
