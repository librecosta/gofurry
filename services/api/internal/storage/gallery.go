package storage

import (
	"context"
	"errors"
	"strings"
	"time"
	"uuid"

	"github.com/aws/aws-sdk-go-v2/service/s3"
)

func (s *Store) DeleteGallery(ctx context.Context, user, content uuid.UUID, mime string) error {
	ext := GalleryExtension(mime)
	if ext == "" || (s.bucket != "gofurry-user-private-dev" && s.bucket != "gofurry-user-private") {
		return ErrAsset
	}
	prefix := "gallery/" + user.String() + "/" + content.String() + "/"
	var result error
	for _, file := range []string{"original." + ext, "thumbnail.webp", "preview.webp"} {
		key := prefix + file
		_, err := s.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: &s.bucket, Key: &key})
		if err != nil {
			if e := safeError("delete gallery", err); !errors.Is(e, ErrNotFound) {
				result = errors.Join(result, e)
			}
		}
	}
	return result
}

// LocalShare is embedded only inside an authenticated development envelope.
// The development SSR adapter reads the private object in place of an R2 binding.
func (s *Store) LocalShare(ctx context.Context, key string) (string, error) {
	if s.bucket != "gofurry-user-private-dev" || !strings.HasPrefix(key, "gallery/") {
		return "", ErrAsset
	}
	v, e := s3.NewPresignClient(s.client).PresignGetObject(ctx, &s3.GetObjectInput{Bucket: &s.bucket, Key: &key}, func(o *s3.PresignOptions) { o.Expires = 2 * time.Minute })
	if e != nil {
		return "", ErrAsset
	}
	return v.URL, nil
}

func GalleryExtension(mime string) string {
	return map[string]string{"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif", "image/heic": "heic", "image/bmp": "bmp"}[mime]
}
