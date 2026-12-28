package gallery

import (
	"crypto/hmac"
	json "encoding/json/v2"
	"math"
	"os"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

type vector struct {
	Receipts    map[string]string `json:"receipts"`
	Key         string            `json:"key"`
	Environment string            `json:"environment"`
	Owner       uuid.UUID         `json:"account_id"`
	Image       uuid.UUID         `json:"image_id"`
	Upload      uuid.UUID         `json:"upload_id"`
	Issued      int64             `json:"issued"`
	Expires     int64             `json:"expires"`
	Before      int64             `json:"confirm_before"`
	Request     uploadRequest     `json:"request"`
	Tokens      map[string]string `json:"tokens"`
}

func sampleVector(t *testing.T) vector {
	t.Helper()
	var v vector
	raw, err := os.ReadFile("../../../edge/tests/gallery-vector.json")
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(raw, &v, json.RejectUnknownMembers(true)); err != nil {
		t.Fatal(err)
	}
	return v
}

func TestGalleryGrants(t *testing.T) {
	v := sampleVector(t)
	u := NewUploader(&platform.GalleryConfig{Environment: v.Environment, SigningKey: v.Key})
	g := grant{v.Upload, v.Image, v.Owner, time.Unix(v.Issued, 0)}
	manifest := v.Request.manifest(g.Owner, g.ContentID)
	if !v.Request.valid() || g.Issued.Add(confirmationWindow).Unix() != v.Before || g.Issued.Add(uploadWindow).Unix() != v.Expires {
		t.Fatal("invalid vector or window")
	}
	for variant, r := range manifest {
		token := v.Tokens[variant]
		if v.Receipts[variant] != u.token(g, variant, r, "gallery-complete", confirmationWindow) {
			t.Fatal("receipt mismatch")
		}
		if token != u.sign(g, variant, r) {
			t.Fatalf("shared %s grant mismatch", variant)
		}
		// Compare a reconstructed expected grant against the independent Worker vector.
		accepts := func(raw string, at int64) bool {
			return at >= v.Issued && at < v.Expires && hmac.Equal([]byte(raw), []byte(u.sign(g, variant, r)))
		}
		if !accepts(token, v.Issued) || !accepts(token, v.Expires-1) || accepts(token, v.Issued-1) || accepts(token, v.Expires) {
			t.Fatal("expiry")
		}
		for _, part := range []string{"avatar-upload", "avatar-complete", "gallery-complete"} {
			if accepts(strings.Replace(token, "gallery-upload", part, 1), v.Issued) {
				t.Fatal(part)
			}
		}
		for _, mutate := range []func(*resource){
			func(x *resource) { x.Bytes++ }, func(x *resource) { x.Width++ }, func(x *resource) { x.Height++ },
			func(x *resource) { x.Key += ".new" }, func(x *resource) { x.MIME = "image/png" }, func(x *resource) { x.SHA256 = strings.Repeat("b", 64) },
		} {
			changed := r
			mutate(&changed)
			if accepts(u.sign(g, variant, changed), v.Issued) {
				t.Fatal("metadata not bound")
			}
		}
		other := *u
		other.environment = "production"
		if accepts(other.sign(g, variant, r), v.Issued) || accepts(u.sign(g, "other", r), v.Issued) {
			t.Fatal("scope")
		}
		for _, field := range []*uuid.UUID{&g.UploadID, &g.ContentID, &g.Owner} {
			prev := *field
			*field = uuid.NewV7()
			if accepts(token, v.Issued) {
				t.Fatal("identifier not bound")
			}
			*field = prev
		}
	}
}

func TestMotionLimits(t *testing.T) {
	r := sampleVector(t).Request
	r.Original.MIME = "image/gif"
	r.Original.Bytes = 50 << 20
	a := &animation{Frames: 1000, Duration: 120000}
	r.Original.Animation = a
	resize := func(w, h int) {
		r.Original.Width, r.Original.Height = w, h
		for side, d := range map[int]*metadata{480: &r.Thumbnail, 1920: &r.Preview} {
			d.Width = min(side, w)
			d.Height = max(1, h*d.Width/w)
		}
	}
	resize(1000, 500)
	if !r.valid() {
		t.Fatal("valid at all limits")
	}
	for _, p := range []*int{&a.Frames, &a.Duration} {
		*p++
		if r.valid() {
			t.Fatal("animation over limit")
		}
		*p--
	}
	r.Original.Bytes++
	if r.valid() {
		t.Fatal("animation byte limit")
	}
	r.Original.Bytes--
	for _, x := range [][3]int{{1000, 501, 1000}, {8193, 1, 2}, {4001, 4000, 2}} {
		resize(x[0], x[1])
		a.Frames = x[2]
		if r.valid() {
			t.Fatal("accepted excessive animation", x)
		}
	}
	resize(8192, 1)
	if !r.valid() {
		t.Fatal("valid thin image")
	}
	r.Original.MIME = "image/avif"
	if r.valid() {
		t.Fatal("accepted animated AVIF")
	}
}

func TestGalleryMetadata(t *testing.T) {
	v := sampleVector(t)
	valid := v.Request
	for mime, ext := range map[string]string{"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif", "image/heic": "heic", "image/bmp": "bmp"} {
		r := valid
		r.Original.MIME = mime
		m := r.manifest(v.Owner, v.Image)
		prefix := "gallery/" + v.Owner.String() + "/" + v.Image.String() + "/"
		if !r.valid() || m["original"].Key != prefix+"original."+ext || m["thumbnail"].Key != prefix+"thumbnail.webp" || m["preview"].Key != prefix+"preview.webp" {
			t.Error(mime)
		}
	}
	for name, mutate := range map[string]func(*uploadRequest){
		"filename":           func(r *uploadRequest) { r.Filename = "../a.jpg" },
		"url":                func(r *uploadRequest) { s := "file:///x"; r.Source = &s },
		"unsupported format": func(r *uploadRequest) { r.Original.MIME = "image/tiff" },
		"bytes":              func(r *uploadRequest) { r.Original.Bytes = originalLimit + 1 },
		"negative":           func(r *uploadRequest) { r.Original.Bytes = -1 },
		"overflow":           func(r *uploadRequest) { r.Original.Width = math.MaxInt },
		"hash":               func(r *uploadRequest) { r.Original.SHA256 = strings.Repeat("g", 64) },
		"aspect":             func(r *uploadRequest) { r.Thumbnail.Height++ },
		"preview":            func(r *uploadRequest) { r.Preview.Width = 1921 },
		"preview size":       func(r *uploadRequest) { r.Preview.Bytes = previewLimit + 1 },
		"thumbnail size":     func(r *uploadRequest) { r.Thumbnail.Bytes = thumbnailLimit + 1 },
		"thumbnail type":     func(r *uploadRequest) { r.Thumbnail.MIME = "image/jpeg" },
		"missing":            func(r *uploadRequest) { r.Preview = metadata{} },
	} {
		r := valid
		mutate(&r)
		if r.valid() {
			t.Error(name)
		}
	}
	m := valid.Original
	m.Bytes = originalLimit
	m.Width, m.Height = 10000, 10000
	if !m.valid(originalLimit) {
		t.Fatal("exact limits")
	}
	m.Height++
	if m.valid(originalLimit) {
		t.Fatal("pixel limit")
	}
	m.Width, m.Height = 32769, 1
	if m.valid(originalLimit) {
		t.Fatal("side")
	}
	small := valid
	for _, r := range []*metadata{&small.Original, &small.Preview, &small.Thumbnail} {
		r.Width, r.Height = 30, 40
	}
	if !small.valid() {
		t.Fatal("small image")
	}
	small.Preview.Width++
	if small.valid() {
		t.Fatal("upscale")
	}
	valid.Original.Height++
	valid.Preview.Height++
	if !valid.valid() {
		t.Fatal("rounding")
	}
}

func TestQuota(t *testing.T) {
	for tier, limit := range map[string]int64{"free": 2_000_000_000, "go": 15_000_000_000, "plus": 50_000_000_000, "pro": 100_000_000_000} {
		row := dbgen.GalleryStorageRow{LimitBytes: limit, UsedBytes: limit - 1, ReservedBytes: 1}
		if q := quota(row); q.Limit != limit || q.Available != 0 {
			t.Fatal(tier, q)
		}
		row.ReservedBytes = 0
		if quota(row).Available != 1 {
			t.Fatal("remainder")
		}
		row.UsedBytes = math.MaxInt64
		if quota(row).Available != 0 {
			t.Fatal("downgrade")
		}
	}
}
