package storage

import (
	"context"
	"fmt"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"uuid"
)

func TestPrivateGalleryInventory(t *testing.T) {
	prefix := "gallery/" + uuid.NewV7().String() + "/"
	key := prefix + uuid.NewV7().String() + "/original.png"
	var status, calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		switch r.Method {
		case "HEAD":
			if !strings.HasSuffix(r.URL.Path, key) {
				t.Error("wrong object")
			}
			if status.Load() == 0 {
				<-r.Context().Done()
				return
			}
			w.Header().Set("Content-Type", "image/png")
			w.Header().Set("Content-Length", "34")
			w.Header().Set("ETag", "opaque")
			w.WriteHeader(int(status.Load()))
		case "GET":
			q := r.URL.Query()
			if q.Get("prefix") != prefix || q.Get("max-keys") != "1" || q.Get("list-type") != "2" {
				t.Error("unbounded LIST")
			}
			switch q.Get("continuation-token") {
			case "":
				fmt.Fprintf(w, "<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>part2</NextContinuationToken><Contents><Key>%s</Key></Contents></ListBucketResult>", key)
			case "part2":
				fmt.Fprint(w, "<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>")
			default:
				t.Error("wrong cursor")
			}
		default:
			t.Error("unexpected mutation")
		}
	}))
	defer server.Close()
	store := New(platform.StorageConfig{Bucket: "gofurry-user-private-dev", Region: "auto", Endpoint: server.URL, AccessKeyID: "fixture", SecretAccessKey: "fixture"})
	defer store.Close()
	for code, want := range map[int32]string{200: "present", 404: "not_found", 403: "denied", 503: "unavailable"} {
		status.Store(code)
		v := store.CheckGallery(t.Context(), key)
		if v.Status != want || v.SHA256 != "" || code == 200 && (v.Bytes != 34 || v.MIME != "image/png") {
			t.Fatal(code, v)
		}
	}
	if calls.Load() != 4 {
		t.Fatal("unexpected retries")
	}
	status.Store(0)
	ctx, stop := context.WithTimeout(t.Context(), 50*time.Millisecond)
	defer stop()
	if got := store.CheckGallery(ctx, key); got.Status != "timeout" {
		t.Fatal(got)
	}
	if got := store.ListGallery(t.Context(), "gallery/", "", 1); got.Status != "configuration" {
		t.Fatal(got)
	}
	page := store.ListGallery(t.Context(), prefix, "", 1)
	if len(page.Keys) != 1 || page.Keys[0] != key || page.Next != "part2" {
		t.Fatal("missing continuation")
	}
	last := store.ListGallery(t.Context(), prefix, page.Next, 1)
	if last.Status != "" || last.Next != "" || len(last.Keys) != 0 {
		t.Fatal("bad last page")
	}
}
