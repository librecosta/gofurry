package storage

import (
	"context"
	"errors"
	"io"
	"regexp"

	"github.com/aws/aws-sdk-go-v2/service/s3"
)

var avatarPrefix = regexp.MustCompile(`^(1|[1-9][0-9]{7})/avatar/[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}/$`)

// Only allow the three immutable renditions, for authorized evidence and legacy fingerprint reads.
func (s *Store) ReadAvatar(ctx context.Context, prefix, file string) ([]byte, error) {
	if !avatarPrefix.MatchString(prefix) || (file != "64.webp" && file != "256.webp" && file != "512.webp") {
		return nil, ErrAsset
	}
	body, obj, err := s.Get(ctx, prefix+file)
	if err != nil {
		return nil, err
	}
	defer body.Close()
	if obj.ContentType != "image/webp" {
		return nil, ErrAsset
	}
	const max = 512 << 10
	b, err := io.ReadAll(io.LimitReader(body, max+1))
	if err != nil || len(b) > max || len(b) < 26 {
		return nil, ErrAsset
	}
	return b, nil
}

func (s *Store) DeleteAvatar(ctx context.Context, prefix string) error {
	if !avatarPrefix.MatchString(prefix) {
		return ErrAsset
	}
	for _, file := range []string{"64.webp", "256.webp", "512.webp"} {
		key := prefix + file
		_, err := s.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: &s.bucket, Key: &key})
		if err != nil {
			err = safeError("delete avatar", err)
			if !errors.Is(err, ErrNotFound) {
				return err
			}
		}
	}
	return nil
}
