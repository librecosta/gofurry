// Package storage provides S3-compatible operations for content-addressed assets.
package storage

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/smithy-go"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var (
	ErrNotFound   = errors.New("object not found")
	ErrExists     = errors.New("object already exists; refusing overwrite")
	backgroundKey = regexp.MustCompile(`^start/backgrounds/[a-f0-9]{64}\.(avif|webp)$`)
)

type Object struct {
	Key         string     `json:"key"`
	URL         string     `json:"url"`
	Bytes       int64      `json:"bytes"`
	ContentType string     `json:"content_type"`
	ETag        string     `json:"etag"`
	SHA256      string     `json:"sha256"`
	ModifiedAt  *time.Time `json:"modified_at,omitempty"`
	Width       int        `json:"width,omitempty"`
	Height      int        `json:"height,omitempty"`
	Owner       string     `json:"-"`
}

type Store struct {
	client             *s3.Client
	bucket, publicBase string
	transport          *http.Transport
}

func (s *Store) Close() { s.transport.CloseIdleConnections() }

func (s *Store) URL(key string) string {
	if !backgroundKey.MatchString(key) {
		return ""
	}
	u, _ := url.JoinPath(s.publicBase, key)
	return u
}

func New(cfg platform.StorageConfig) *Store {
	if roots := cfg.RootCAs(); roots != nil {
		return NewWithRootCAs(cfg, roots)
	}
	return newStore(cfg, nil)
}

// NewWithRootCAs allows an explicitly trusted private test CA. Hostname and
// certificate verification still apply to the endpoint and public delivery.
func NewWithRootCAs(cfg platform.StorageConfig, roots *x509.CertPool) *Store {
	return newStore(cfg, &tls.Config{RootCAs: roots, MinVersion: tls.VersionTLS12})
}

func newStore(cfg platform.StorageConfig, tlsConfig *tls.Config) *Store {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	if tlsConfig != nil {
		transport.TLSClientConfig = tlsConfig
	}
	return &Store{transport: transport, bucket: cfg.Bucket, publicBase: cfg.PublicBaseURL, client: s3.New(s3.Options{
		Region: cfg.Region, BaseEndpoint: aws.String(cfg.Endpoint), UsePathStyle: true,
		Credentials: credentials.NewStaticCredentialsProvider(cfg.AccessKeyID, cfg.SecretAccessKey, ""),
		HTTPClient:  &http.Client{Timeout: 30 * time.Second, Transport: transport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}, RetryMaxAttempts: 2,
		RequestChecksumCalculation: aws.RequestChecksumCalculationWhenRequired,
		ResponseChecksumValidation: aws.ResponseChecksumValidationWhenRequired,
	})}
}

func (s *Store) object(key, contentType, etag, hash string, size int64) Object {
	u, _ := url.JoinPath(s.publicBase, key)
	return Object{Key: key, URL: u, Bytes: size, ContentType: contentType, ETag: etag, SHA256: hash}
}

func (s *Store) Head(ctx context.Context, key string) (Object, error) {
	res, err := s.client.HeadObject(ctx, &s3.HeadObjectInput{Bucket: &s.bucket, Key: &key})
	if err != nil {
		return Object{}, safeError("head", err)
	}
	object := s.object(key, aws.ToString(res.ContentType), aws.ToString(res.ETag), res.Metadata["sha256"], aws.ToInt64(res.ContentLength))
	object.ModifiedAt = res.LastModified
	object.Width, _ = strconv.Atoi(res.Metadata["width"])
	object.Height, _ = strconv.Atoi(res.Metadata["height"])
	object.Owner = res.Metadata["owner"]
	return object, nil
}

func (s *Store) Get(ctx context.Context, key string) (io.ReadCloser, Object, error) {
	res, err := s.client.GetObject(ctx, &s3.GetObjectInput{Bucket: &s.bucket, Key: &key})
	if err != nil {
		return nil, Object{}, safeError("get", err)
	}
	return res.Body, s.object(key, aws.ToString(res.ContentType), aws.ToString(res.ETag), res.Metadata["sha256"], aws.ToInt64(res.ContentLength)), nil
}

// PutNew is deliberately limited to content-addressed background imports. HEAD
// checks first; the conditional PUT also prevents overwrites in a concurrent race.
func (s *Store) PutNew(ctx context.Context, key, contentType, hash string, body io.ReadSeeker) error {
	if !backgroundKey.MatchString(key) || (contentType != "image/avif" && contentType != "image/webp") {
		return errors.New("writes require a hashed AVIF/WebP key under start/backgrounds/")
	}
	if key != "start/backgrounds/"+hash+"."+contentType[len("image/"):] {
		return errors.New("background key, hash and media type must agree")
	}
	if _, err := s.Head(ctx, key); err == nil {
		return ErrExists
	} else if !errors.Is(err, ErrNotFound) {
		return err
	}
	return s.putImmutable(ctx, Object{Key: key, ContentType: contentType, SHA256: hash}, body)
}

func safeError(operation string, err error) error {
	if errors.Is(err, context.Canceled) {
		return context.Canceled
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return context.DeadlineExceeded
	}
	var api smithy.APIError
	if errors.As(err, &api) {
		switch api.ErrorCode() {
		case "NotFound", "NoSuchKey":
			return ErrNotFound
		case "PreconditionFailed", "ConditionalRequestConflict":
			return ErrExists
		}
	}
	// SDK errors can contain signed request details. Expose only the operation.
	return fmt.Errorf("object storage %s failed", operation)
}
