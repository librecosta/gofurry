package gallery

import (
	"encoding/base64"
	"fmt"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/platform"
)

const (
	uploadWindow       = 15 * time.Minute
	confirmationWindow = 30 * time.Minute
)

type Uploader struct {
	environment string
	key         []byte
}

func NewUploader(cfg *platform.GalleryConfig) *Uploader {
	key := cfg.UploadKey()
	if key == nil {
		return nil
	}
	return &Uploader{environment: cfg.Environment, key: key}
}

type grant struct {
	UploadID, ImageID, Owner uuid.UUID
	Issued                   time.Time
}

func (u *Uploader) sign(g grant, variant string, r resource) string {
	payload := fmt.Sprintf("v1.gallery-upload.%s.%s.%s.%s.%s.%s.%s.%d.%d.%d.%s.%d.%d",
		u.environment, g.UploadID, g.ImageID, g.Owner, variant, base64.RawURLEncoding.EncodeToString([]byte(r.Key)),
		r.MIME, r.Bytes, r.Width, r.Height, r.SHA256, g.Issued.Unix(), g.Issued.Add(uploadWindow).Unix())
	return platform.SignUpload(u.key, payload)
}
