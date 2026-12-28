package storage

import (
	"context"
	"errors"
	"uuid"

	"github.com/aws/aws-sdk-go-v2/service/s3"
)

func (s *Store) DeleteGallery(ctx context.Context, user, content uuid.UUID, mime string) error {
	ext := map[string]string{"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif", "image/heic": "heic", "image/bmp": "bmp"}[mime]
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
