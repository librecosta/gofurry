package gallery

import (
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode"
	"uuid"
)

const (
	originalLimit  = 95 << 20
	maxPixels      = 100_000_000
	maxSide        = 32768
	thumbnailSide  = 480
	thumbnailLimit = 1 << 20
	previewSide    = 1920
	previewLimit   = 8 << 20
)

var extensions = map[string]string{"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif", "image/heic": "heic", "image/bmp": "bmp"}
var digestPattern = regexp.MustCompile("^[0-9a-f]{64}$")

type animation struct {
	Frames   int `json:"frames"`
	Duration int `json:"duration_ms"`
	Loops    int `json:"loops"`
}

type metadata struct {
	Animation *animation `json:"animation,omitempty"`
	MIME      string     `json:"mime"`
	Bytes     int64      `json:"bytes"`
	Width     int        `json:"width"`
	Height    int        `json:"height"`
	SHA256    string     `json:"sha256"`
}

type uploadRequest struct {
	Import    string     `json:"import_receipt,omitempty"`
	Replace   *uuid.UUID `json:"replace_image_id"`
	Base      *uuid.UUID `json:"expected_content_id"`
	Taken     *time.Time `json:"taken_at"`
	Local     bool       `json:"camera_local"`
	FolderID  *uuid.UUID `json:"folder_id"`
	Filename  string     `json:"original_filename"`
	Source    *string    `json:"source_url"`
	Original  metadata   `json:"original"`
	Thumbnail metadata   `json:"thumbnail"`
	Preview   metadata   `json:"preview"`
}

type resource struct {
	metadata
	Key string `json:"key"`
}

func (m metadata) valid(limit int64) bool {
	return m.Bytes > 0 && m.Bytes <= limit && digestPattern.MatchString(m.SHA256) &&
		m.Width > 0 && m.Width <= maxSide && m.Height > 0 && m.Height <= maxSide && m.Width*m.Height <= maxPixels
}

// Accept either adjacent integer for the short edge. For a small source
// the scale is exactly one, so both dimensions must be unchanged.
func (m metadata) derived(original metadata, side int, limit int64) bool {
	if m.Animation != nil || m.MIME != "image/webp" || !m.valid(limit) {
		return false
	}
	longest := max(original.Width, original.Height)
	edge := min(side, longest)
	return max(m.Width, m.Height) == edge &&
		abs(m.Width*longest-original.Width*edge) < longest &&
		abs(m.Height*longest-original.Height*edge) < longest
}

func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}

func (r uploadRequest) valid() bool {
	if len(r.Filename) > 1024 || strings.TrimSpace(r.Filename) == "" || r.Filename == "." || r.Filename == ".." ||
		strings.ContainsAny(r.Filename, "/\\") || strings.IndexFunc(r.Filename, unicode.IsControl) >= 0 {
		return false
	}
	if r.Source != nil && !validSource(*r.Source) {
		return false
	}
	if (r.Replace == nil) != (r.Base == nil) || (r.Replace != nil && (r.Source != nil || r.FolderID != nil)) || (r.Taken == nil && r.Local) || (r.Taken != nil && (r.Taken.Year() < 1 || r.Taken.Year() > 9999)) {
		return false
	}
	m := r.Original
	if a := m.Animation; a != nil {
		if (m.MIME != "image/gif" && m.MIME != "image/png" && m.MIME != "image/webp") || !m.valid(50<<20) || max(m.Width, m.Height) > 8192 || m.Width*m.Height > 16_000_000 || a.Frames < 1 || a.Frames > 1000 || int64(m.Width*m.Height)*int64(a.Frames) > 500_000_000 || a.Duration < 0 || a.Duration > 120000 || a.Loops < 0 || a.Loops > 4294967295 {
			return false
		}
	}
	return extensions[r.Original.MIME] != "" && r.Original.valid(originalLimit) &&
		r.Thumbnail.derived(r.Original, thumbnailSide, thumbnailLimit) && r.Preview.derived(r.Original, previewSide, previewLimit)
}

func (r uploadRequest) manifest(owner, content uuid.UUID) map[string]resource {
	prefix := fmt.Sprintf("gallery/%s/%s/", owner, content)
	return map[string]resource{
		"original":  {r.Original, prefix + "original." + extensions[r.Original.MIME]},
		"thumbnail": {r.Thumbnail, prefix + "thumbnail.webp"},
		"preview":   {r.Preview, prefix + "preview.webp"},
	}
}

func validSource(source string) bool {
	u, err := url.Parse(source)
	return validText(source, 4096) && err == nil && u.User == nil && u.Hostname() != "" && (u.Scheme == "https" || u.Scheme == "http") &&
		strings.IndexFunc(source, unicode.IsSpace) < 0 && !strings.Contains(source, "\\")
}
