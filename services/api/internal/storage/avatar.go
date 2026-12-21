package storage

import (
	"context"
	"errors"
	"regexp"

	"github.com/aws/aws-sdk-go-v2/service/s3"
)

var avatarPrefix = regexp.MustCompile(`^(1|[1-9][0-9]{7})/avatar/[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}/$`)

// DeleteAvatar intentionally has no list, upload or object read counterpart.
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
