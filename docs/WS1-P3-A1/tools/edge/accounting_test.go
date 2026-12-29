//go:build integration

// Use the existing isolated product-account API fixture. Identity and the returned
// Worker proofs are substituted. SQL constraints, session locks and budgets are real.
package account

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"sync/atomic"
	"testing"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallery"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

type edgeCounter struct{ n atomic.Int64 }

func (a *edgeCounter) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
	return ctx
}
func (a *edgeCounter) TraceQueryEnd(_ context.Context, _ *pgx.Conn, _ pgx.TraceQueryEndData) {
	a.n.Add(1)
}

func TestA1EdgeBook(t *testing.T) {
	data, e := os.ReadFile(os.Getenv("AUDIT_MANIFESTS"))
	if e != nil {
		t.Fatal(e)
	}
	var entries []json.RawMessage
	if err := json.Unmarshal(data, &entries); err != nil || len(entries) < 120 || len(entries) > 150 {
		t.Fatal("unexpected corpus", err)
	}
	user := newStorageTest(t)
	conf := user.pool.Config()
	trace := new(edgeCounter)
	conf.ConnConfig.Tracer = trace
	pool, err := pgxpool.NewWithConfig(t.Context(), conf)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	user.pool = pool
	var starts, confirms, repeats int64
	var sampleIDs []string
	var sum, subtotal, files int64
	for i, raw := range entries {
		if i > 0 && i%50 == 0 {
			user.id = uuid.NewV7()
			user.handle = galleryLogin(t, user.Service, user.id)
			subtotal, files = 0, 0
		}
		var row struct {
			Name     string `json:"original_filename"`
			Original struct {
				Bytes int64 `json:"bytes"`
			} `json:"original"`
		}
		if err := json.Unmarshal(raw, &row); err != nil || row.Name == "" {
			t.Fatal("invalid manifest")
		}
		trace.n.Store(0)
		intent := user.call(t, "POST", "/uploads", string(raw), 200, "")
		if i < 100 {
			starts += trace.n.Load()
		}
		if i >= 100 && i < 125 {
			sampleIDs = append(sampleIDs, intent.Image)
		}
		if intent.State != "pending" {
			t.Fatal("unexpected state", intent.State)
		}
		pending := user.call(t, "GET", "/storage", "", 200, "")
		if pending.Used != subtotal || pending.PendingBytes != row.Original.Bytes || pending.Reserved != row.Original.Bytes || pending.PendingFiles != 1 {
			t.Fatal("reservation", i)
		}
		path := "/uploads/" + intent.Upload + "/complete"
		receipt := receiptBody(intent, nil)
		trace.n.Store(0)
		user.call(t, "POST", path, receipt, 200, "")
		if i < 100 {
			confirms += trace.n.Load()
		}
		trace.n.Store(0)
		user.call(t, "POST", path, receipt, 200, "")
		if i < 100 {
			repeats += trace.n.Load()
		}
		published := user.call(t, "GET", "/storage", "", 200, "")
		charge := published.Used - subtotal
		weekly := published.UploadedBytes - subtotal
		subtotal += row.Original.Bytes
		sum += charge
		files++
		if charge != row.Original.Bytes || weekly != row.Original.Bytes || published.UploadedFiles != files || published.PendingBytes != 0 || published.PendingFiles != 0 || published.Reserved != 0 {
			t.Fatal("accounting", i)
		}
		fmt.Printf("accounting %d %s %d %d %d %d\n", i, row.Name, pending.Reserved, charge, weekly, published.Reserved)
	}
	fmt.Printf("sql upload100_start=%d upload100_confirm=%d upload100_repeat=%d\n", starts, confirms, repeats)
	album := user.call(t, "POST", "/albums", `{"action":"create","name":"Sample"}`, 200, "").ID
	user.call(t, "POST", "/albums", payload(map[string]any{"action": "add", "id": album, "images": sampleIDs}), 200, "")
	trace.n.Store(0)
	share := user.call(t, "POST", "/shares", fmt.Sprintf(`{"action":"create","kind":"album","sync":true,"target":%q,"options":{"nsfw":false,"strip":true,"download":"preview"}}`, album), 200, "")
	create := trace.n.Load()
	key := make([]byte, 32)
	rand.Read(key)
	u := gallery.NewUploader(&platform.GalleryConfig{Environment: "development", SigningKey: base64.RawURLEncoding.EncodeToString(key)})
	u.ShareDelivery(nil, "local")
	trace.n.Store(0)
	reply, err := u.Guest(t.Context(), dbgen.New(pool), gallery.GuestRequest{Action: "visit", Slug: share.Slug}, false)
	if err != nil || reply.(fiber.Map)["total"] != len(sampleIDs) {
		t.Fatal("visit", err)
	}
	read := trace.n.Load()
	trace.n.Store(0)
	for _, id := range sampleIDs {
		user.call(t, "GET", "/images/"+id+"/access?variant=original&disposition=download", "", 200, "")
	}
	access := trace.n.Load()
	trace.n.Store(0)
	moved := user.call(t, "POST", lifecycle, payload(map[string]any{"action": "trash", "image_ids": sampleIDs}), 200, "")
	if moved.Trash == "" {
		t.Fatal("trash")
	}
	trash := trace.n.Load()
	user.call(t, "POST", lifecycle, payload(map[string]any{"action": "restore", "image_ids": sampleIDs, "trash_id": moved.Trash}), 200, "")
	fmt.Printf("sql create_album_link=%d visit_album_link=%d original_access25=%d trash25=%d\n", create, read, access, trash)
	fmt.Printf("settled files=%d original_bytes=%d\n", len(entries), sum)
}
