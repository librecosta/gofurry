package gallerycheck

import (
	"context"
	"crypto/sha256"
	json "encoding/json/v2"
	"fmt"
	"strings"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

type Store interface {
	CheckGallery(context.Context, string) storage.Observation
	ListGallery(context.Context, string, string, int32) storage.Listing
}

type Finding struct {
	Image     *uuid.UUID `json:"image,omitempty"`
	Content   *uuid.UUID `json:"content,omitempty"`
	Variant   string     `json:"variant,omitempty"`
	Reference string     `json:"reference,omitempty"`
	Status    string     `json:"status"`
	Checksum  bool       `json:"checksum,omitempty"`
}
type Objects struct {
	Store        Store
	Queries      *dbgen.Queries
	Env          string
	Rate         int
	next         time.Time
	Heads, Lists int
}
type resource struct {
	Key    string `json:"key"`
	Bytes  int64  `json:"bytes"`
	MIME   string `json:"mime"`
	SHA256 string `json:"sha256"`
}

func (o *Objects) pace(ctx context.Context) bool {
	if ctx.Err() != nil {
		return false
	}
	if delay := time.Until(o.next); delay > 0 {
		select {
		case <-ctx.Done():
			return false
		case <-time.After(delay):
		}
	}
	o.next = time.Now().Add(time.Second / time.Duration(max(1, o.Rate)))
	return true
}
func (o *Objects) list(ctx context.Context, prefix, cursor string, n int32) storage.Listing {
	if !o.pace(ctx) {
		return storage.Listing{Status: "cancelled"}
	}
	call, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	o.Lists++
	return o.Store.ListGallery(call, prefix, cursor, n)
}
func (o *Objects) head(ctx context.Context, key string) storage.Observation {
	if !o.pace(ctx) {
		return storage.Observation{Status: "cancelled"}
	}
	call, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	o.Heads++
	return o.Store.CheckGallery(call, key)
}

func (o *Objects) inspect(ctx context.Context, r resource) (string, bool) {
	v := o.head(ctx, r.Key)
	if v.Status == "not_found" {
		// HEAD alone can also mean a wrong bucket. Confirm absence separately
		// with an exact, bounded prefix read. A contradictory read is inconclusive.
		check := o.list(ctx, r.Key, "", 1)
		if check.Status == "configuration" || check.Status == "denied" {
			return check.Status, false
		}
		if check.Status != "" || len(check.Keys) > 0 {
			return "possible_missing", false
		}
		return "missing", false
	}
	if v.Status != "present" {
		return v.Status, false
	}
	if v.Bytes != r.Bytes || v.MIME != r.MIME || (v.SHA256 != "" && v.SHA256 != r.SHA256) {
		return "metadata_mismatch", false
	}
	return "present", v.SHA256 != ""
}

func prefix(id uuid.UUID) string { return "gallery/" + id.String() + "/" }

var variants = []string{"original", "thumbnail", "preview"}

func (o *Objects) inspectImage(ctx context.Context, owner uuid.UUID, row dbgen.AuditObjectsRow) []Finding {
	f := Finding{Image: &row.ID, Content: &row.ContentID, Status: "configuration"}
	if row.Environment != o.Env {
		return []Finding{f}
	}
	var resources map[string]resource
	f.Status = "invalid_manifest"
	if !row.Proven || json.Unmarshal(row.Resources, &resources) != nil || len(resources) != len(variants) {
		return []Finding{f}
	}
	var out []Finding
	for _, v := range variants {
		r := resources[v]
		ext := storage.GalleryExtension(r.MIME)
		f.Variant = v
		if ext == "" || v != "original" && ext != "webp" || r.Bytes < 1 || len(r.SHA256) != 64 || r.Key != prefix(owner)+row.ContentID.String()+"/"+v+"."+ext {
			f.Status, f.Checksum = "invalid_manifest", false
		} else {
			f.Status, f.Checksum = o.inspect(ctx, r)
		}
		out = append(out, f)
	}
	return out
}

// Forward re-reads the same bounded page after I/O. Replacement, trash,
// deletion and account retirement cannot turn stale HEADs into findings.
func (o *Objects) Forward(ctx context.Context, p dbgen.AuditObjectsParams) ([]Finding, string) {
	if p.Amount < 1 || p.Amount > 500 {
		return []Finding{{Status: "configuration"}}, ""
	}
	// Publish a checkpoint only after a second database read. Cancellation
	// can require rechecking at most ten images, never the entire scan.
	var out []Finding
	var next string
	for remaining := p.Amount; remaining > 0; remaining -= p.Amount {
		p.Amount = min(remaining, 10)
		rows, after := o.forwardPage(ctx, p)
		out = append(out, rows...)
		if after == "" {
			if len(rows) == 1 && rows[0].Image == nil {
				return out, next
			}
			return out, ""
		}
		next = after
		p.Marker = uuid.MustParse(after)
	}
	return out, next
}

func (o *Objects) forwardPage(ctx context.Context, p dbgen.AuditObjectsParams) ([]Finding, string) {
	before, err := o.Queries.AuditBalance(ctx, p.Owner)
	if err != nil {
		return []Finding{{Status: "failed"}}, ""
	}
	rows, err := o.Queries.AuditObjects(ctx, p)
	if err != nil {
		return []Finding{{Status: "failed"}}, ""
	}
	if len(rows) == 0 && (p.Image != nil || p.Content != nil) {
		return []Finding{{Status: "no_match"}}, ""
	}
	var out []Finding
	var next string
	for _, row := range rows {
		fs := o.inspectImage(ctx, p.Owner, row)
		if ctx.Err() != nil {
			return []Finding{{Status: "cancelled"}}, ""
		}
		out = append(out, fs...)
		next = row.ID.String()
	}
	check, err := o.Queries.AuditObjects(ctx, p)
	after, e := o.Queries.AuditBalance(ctx, p.Owner)
	if err != nil || e != nil {
		return []Finding{{Status: "failed"}}, ""
	}
	if before.State != after.State || before.Closing != after.Closing || before.Revision != after.Revision || len(check) != len(rows) {
		return []Finding{{Status: "changed"}}, ""
	}
	for i, row := range rows {
		if row.ID != check[i].ID || row.Stamp != check[i].Stamp || row.ContentID != check[i].ContentID || row.Proven != check[i].Proven || row.Environment != check[i].Environment {
			for j := range out {
				if *out[j].Image == row.ID {
					out[j].Status = "changed"
					out[j].Checksum = false
				}
			}
		}
	}
	if len(rows) < int(p.Amount) || p.Image != nil || p.Content != nil {
		next = ""
	}
	return out, next
}

func (o *Objects) Reverse(ctx context.Context, owner uuid.UUID, cursor string, n int32) ([]Finding, string) {
	root := prefix(owner)
	page := o.list(ctx, root, cursor, n)
	if page.Status != "" {
		return []Finding{{Status: page.Status}}, ""
	}
	targets := dbgen.AuditReferencesParams{Owner: owner, Env: o.Env}
	var out []Finding
	for _, key := range page.Keys {
		digest := sha256.Sum256([]byte(key))
		f := Finding{Status: "unrecognized", Reference: fmt.Sprintf("%x", digest[:12])}
		raw, name, ok := strings.Cut(strings.TrimPrefix(key, root), "/")
		id, err := uuid.Parse(raw)
		if ok && err == nil && id.String() == raw && key == root+raw+"/"+name {
			v, _, _ := strings.Cut(name, ".")
			for _, variant := range variants {
				if variant == v {
					f.Content = &id
					f.Variant = v
					targets.Contents = append(targets.Contents, id)
					break
				}
			}
		}
		out = append(out, f)
	}
	refs, err := o.Queries.AuditReferences(ctx, targets)
	if err != nil {
		return []Finding{{Status: "failed"}}, ""
	}
	byID := make(map[uuid.UUID]dbgen.AuditReferencesRow)
	for _, r := range refs {
		byID[r.Content] = r
	}
	for i, f := range out {
		if f.Content == nil {
			continue
		}
		r, ok := byID[*f.Content]
		if !ok {
			continue
		}
		out[i].Status = r.Status
		if r.Status == "confirmed" || r.Status == "reserved" {
			var resources map[string]resource
			if json.Unmarshal(r.Resources, &resources) != nil || resources[f.Variant].Key != page.Keys[i] {
				out[i].Status = "unexpected_variant"
			}
		}
	}
	return out, page.Next
}
