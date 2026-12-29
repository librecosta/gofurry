package storage

import (
	"context"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"net"
	"regexp"
	"strings"
	"uuid"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
	"github.com/aws/smithy-go"
)

type Observation struct {
	Status       string
	Bytes        int64
	MIME, SHA256 string
}

type Listing struct {
	Status string
	Keys   []string
	Next   string
}

func probeError(err error) string {
	var api smithy.APIError
	var network net.Error
	switch {
	case errors.Is(err, context.Canceled):
		return "cancelled"
	case errors.As(err, &network) && network.Timeout():
		return "timeout"
	case errors.As(err, &api):
		switch api.ErrorCode() {
		case "NotFound", "NoSuchKey":
			return "not_found"
		case "AccessDenied", "Forbidden":
			return "denied"
		case "NoSuchBucket", "InvalidAccessKeyId", "InvalidRequest", "SignatureDoesNotMatch", "InvalidArgument", "AuthorizationHeaderMalformed":
			return "configuration"
		}
	}
	return "unavailable"
}

// Each reported request corresponds to one SDK attempt. Never return raw
// transport errors, signed URLs or ETags as evidence of content integrity.
func oneAttempt(o *s3.Options) { o.RetryMaxAttempts = 1 }

var galleryScope = regexp.MustCompile("^gallery/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/([0-9a-f-]{36}/(original|thumbnail|preview)[.][a-z]+)?$")

func (s *Store) validGalleryScope(key string) bool {
	return s.privateBucket() && galleryScope.MatchString(key)
}

func (s *Store) CheckGallery(ctx context.Context, key string) Observation {
	if !s.validGalleryScope(key) || strings.HasSuffix(key, "/") {
		return Observation{Status: "configuration"}
	}
	return s.observe(ctx, key)
}

// Recovery inventory is an explicit operator action, never a guest or user probe.
func (s *Store) ListRecovery(ctx context.Context, prefix, cursor string, limit int32) Listing {
	if (prefix != "support/" && prefix != "gallery/") || !s.privateBucket() || limit < 1 || limit > 500 {
		return Listing{Status: "configuration"}
	}
	return s.listPrefix(ctx, prefix, cursor, limit)
}
func (s *Store) privateBucket() bool {
	return s.bucket == "gofurry-user-private-dev" || s.bucket == "gofurry-user-private"
}
func (s *Store) CheckRecovery(ctx context.Context, key string) Observation {
	if id, ok := strings.CutPrefix(key, "support/"); ok {
		uid, e := uuid.Parse(id)
		if e != nil || uid.String() != id || uid == uuid.Nil() || !s.privateBucket() {
			return Observation{Status: "configuration"}
		}
		return s.observe(ctx, key)
	}
	if strings.Contains(key, "..") {
		return Observation{Status: "configuration"}
	}
	return s.CheckGallery(ctx, key)
}
func (s *Store) observe(ctx context.Context, key string) Observation {
	res, err := s.client.HeadObject(ctx, &s3.HeadObjectInput{Bucket: &s.bucket, Key: &key, ChecksumMode: types.ChecksumModeEnabled}, oneAttempt)
	if err != nil {
		return Observation{Status: probeError(err)}
	}
	if res.ContentLength == nil {
		return Observation{Status: "unavailable"}
	}
	v := Observation{Status: "present", Bytes: *res.ContentLength, MIME: aws.ToString(res.ContentType)}
	if res.ChecksumSHA256 != nil && res.ChecksumType != types.ChecksumTypeComposite {
		hash, err := base64.StdEncoding.DecodeString(*res.ChecksumSHA256)
		if err != nil || len(hash) != 32 {
			return Observation{Status: "metadata_mismatch"}
		}
		v.SHA256 = hex.EncodeToString(hash)
	}
	return v
}

func (s *Store) ListGallery(ctx context.Context, prefix, cursor string, limit int32) Listing {
	if !s.validGalleryScope(prefix) || limit < 1 || limit > 500 {
		return Listing{Status: "configuration"}
	}
	return s.listPrefix(ctx, prefix, cursor, limit)
}
func (s *Store) listPrefix(ctx context.Context, prefix, cursor string, limit int32) Listing {
	input := &s3.ListObjectsV2Input{Bucket: &s.bucket, Prefix: &prefix, MaxKeys: &limit}
	if cursor != "" {
		input.ContinuationToken = &cursor
	}
	res, err := s.client.ListObjectsV2(ctx, input, oneAttempt)
	if err != nil {
		return Listing{Status: probeError(err)}
	}
	var out Listing
	for _, obj := range res.Contents {
		key := aws.ToString(obj.Key)
		if !strings.HasPrefix(key, prefix) || len(out.Keys) >= int(limit) {
			return Listing{Status: "configuration"}
		}
		out.Keys = append(out.Keys, key)
	}
	if aws.ToBool(res.IsTruncated) {
		out.Next = aws.ToString(res.NextContinuationToken)
		if out.Next == "" || out.Next == cursor || strings.Contains(out.Next, "gallery/") {
			return Listing{Status: "configuration"}
		}
	}
	return out
}
