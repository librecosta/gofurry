package gallerycheck

import (
	"context"
	json "encoding/json/v2"
	"strings"
	"testing"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

type inventory struct {
	missing  string
	observed storage.Observation
	list     string
}

func (i inventory) CheckGallery(_ context.Context, key string) storage.Observation {
	if strings.Contains(key, i.missing) {
		return i.observed
	}
	return storage.Observation{Status: "present", Bytes: 4, MIME: "image/webp", SHA256: strings.Repeat("b", 64)}
}
func (i inventory) ListGallery(context.Context, string, string, int32) storage.Listing {
	return storage.Listing{Status: i.list}
}

func TestVariantFindings(t *testing.T) {
	owner, cid := uuid.NewV7(), uuid.NewV7()
	resources := make(map[string]resource)
	for _, v := range variants {
		resources[v] = resource{Key: prefix(owner) + cid.String() + "/" + v + ".webp", MIME: "image/webp", Bytes: 4, SHA256: strings.Repeat("b", 64)}
	}
	buf, err := json.Marshal(resources)
	if err != nil {
		t.Fatal(err)
	}
	row := dbgen.AuditObjectsRow{ID: uuid.NewV7(), ContentID: cid, Resources: buf, Environment: "development", Proven: true}
	for _, v := range variants {
		for _, test := range []struct {
			head       storage.Observation
			list, want string
		}{
			{storage.Observation{Status: "present", Bytes: 4, MIME: "image/webp"}, "", "present"},
			{storage.Observation{Status: "present", Bytes: 5, MIME: "image/webp"}, "", "metadata_mismatch"},
			{storage.Observation{Status: "present", Bytes: 4, MIME: "image/webp", SHA256: strings.Repeat("a", 64)}, "", "metadata_mismatch"},
			{storage.Observation{Status: "not_found"}, "", "missing"},
			{storage.Observation{Status: "not_found"}, "timeout", "possible_missing"},
			{storage.Observation{Status: "not_found"}, "configuration", "configuration"},
			{storage.Observation{Status: "denied"}, "", "denied"},
			{storage.Observation{Status: "timeout"}, "", "timeout"},
			{storage.Observation{Status: "unavailable"}, "", "unavailable"},
		} {
			o := Objects{Rate: 1000, Env: "development", Store: inventory{v, test.head, test.list}}
			results := o.inspectImage(t.Context(), owner, row)
			if o.Heads != 3 || len(results) != 3 {
				t.Fatal("incomplete check")
			}
			for _, f := range results {
				if f.Variant == v && f.Status != test.want || f.Variant != v && (f.Status != "present" || !f.Checksum) {
					t.Fatal(v, test.want, f)
				}
			}
		}
	}
	o := Objects{Env: "production"}
	if f := o.inspectImage(t.Context(), owner, row); f[0].Status != "configuration" || o.Heads != 0 {
		t.Fatal(f)
	}
}
