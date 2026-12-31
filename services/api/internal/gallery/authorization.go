package gallery

import (
	"crypto/cipher"
	"encoding/base64"
	"fmt"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/platform"
)

const (
	uploadWindow       = 15 * time.Minute
	confirmationWindow = 30 * time.Minute
)

type Uploader struct {
	edgeBase    string
	stats       *shareStats
	box         cipher.AEAD
	dev         *storage.Store
	environment string
	key         []byte
}

func NewUploader(cfg *platform.GalleryConfig) *Uploader {
	key := cfg.UploadKey()
	if key == nil {
		return nil
	}
	return &Uploader{edgeBase: cfg.EdgeBaseURL, environment: cfg.Environment, key: key}
}

type grant struct {
	UploadID, ContentID, Owner uuid.UUID
	Issued                     time.Time
}

func (u *Uploader) sign(g grant, variant string, r resource) string {
	return u.token(g, variant, r, "gallery-upload", uploadWindow)
}

func (u *Uploader) token(g grant, variant string, r resource, purpose string, window time.Duration) string {
	payload := fmt.Sprintf("v1.%s.%s.%s.%s.%s.%s.%s.%s.%d.%d.%d.%s.%d.%d",
		purpose, u.environment, g.UploadID, g.ContentID, g.Owner, variant, base64.RawURLEncoding.EncodeToString([]byte(r.Key)),
		r.MIME, r.Bytes, r.Width, r.Height, r.SHA256, g.Issued.Unix(), g.Issued.Add(window).Unix())
	if a := r.Animation; a != nil {
		payload += fmt.Sprintf(".%d,%d,%d", a.Frames, a.Duration, a.Loops)
	}
	return platform.SignUpload(u.key, payload)
}
