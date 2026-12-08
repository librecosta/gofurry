package storage

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"mime"
	"path"
	"regexp"
	"strconv"
	"strings"

	"github.com/HugoSmits86/nativewebp"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"golang.org/x/image/draw"
)

const GameImagePrefix = "games/images/"
const GameImageInputLimit = 24 << 20

var ErrAsset = errors.New("invalid asset")
var gameImageKey = regexp.MustCompile("^games/images/[a-f0-9]{64}[.]webp$")
var namespaces = [...]string{"start/backgrounds/", "sites/logos/", "sites/covers/", GameImagePrefix, PromotionImagePrefix}

func ValidNamespace(prefix string) bool {
	for _, value := range namespaces {
		if prefix == value {
			return true
		}
	}
	return false
}

func ValidGameImageKey(key string) bool { return gameImageKey.MatchString(key) }

func ValidObjectKey(key string) bool {
	return key != "" && key != ".." && len(key) <= 1024 && key == path.Clean(key) &&
		!strings.HasPrefix(key, "/") && !strings.HasPrefix(key, "../") && !strings.ContainsAny(key, "\\?#%")
}

func (s *Store) GameImageURL(key string) string {
	if s == nil || !ValidGameImageKey(key) {
		return ""
	}
	return s.object(key, "", "", "", 0).URL
}

func (s *Store) GameImageKey(raw string) string {
	if ValidGameImageKey(raw) {
		return raw
	}
	i := strings.LastIndex(raw, "/"+GameImagePrefix)
	if i < 0 {
		return ""
	}
	key := raw[i+1:]
	if s.GameImageURL(key) == raw {
		return key
	}
	return ""
}

type ObjectPage struct {
	Items []Object `json:"items"`
	Next  string   `json:"next,omitempty"`
}

func (s *Store) Browse(ctx context.Context, namespace, query, cursor string) (ObjectPage, error) {
	if namespace != "" && !ValidNamespace(namespace) || len(query) > 1024 || len(cursor) > 2048 {
		return ObjectPage{}, ErrAsset
	}
	prefix := namespace
	if query != "" {
		if strings.HasPrefix(query, namespace) {
			prefix = query
		} else {
			prefix += query
		}
	}
	input := &s3.ListObjectsV2Input{Bucket: &s.bucket, Prefix: &prefix, MaxKeys: aws.Int32(32)}
	if cursor != "" {
		input.ContinuationToken = &cursor
	}
	result, err := s.client.ListObjectsV2(ctx, input)
	if err != nil {
		return ObjectPage{}, safeError("list", err)
	}
	out := ObjectPage{Items: make([]Object, 0, len(result.Contents)), Next: aws.ToString(result.NextContinuationToken)}
	for _, item := range result.Contents {
		key := aws.ToString(item.Key)
		if !ValidObjectKey(key) {
			continue
		}
		format := mime.TypeByExtension(path.Ext(key))
		object := s.object(key, format, aws.ToString(item.ETag), "", aws.ToInt64(item.Size))
		object.ModifiedAt = item.LastModified
		out.Items = append(out.Items, object)
	}
	return out, nil
}

func (s *Store) putImmutable(ctx context.Context, object Object, body io.ReadSeeker) error {
	metadata := map[string]string{"sha256": object.SHA256}
	if object.Width > 0 {
		metadata["width"], metadata["height"] = strconv.Itoa(object.Width), strconv.Itoa(object.Height)
	}
	if object.Owner != "" {
		metadata["owner"] = object.Owner
	}
	_, err := s.client.PutObject(ctx, &s3.PutObjectInput{
		Bucket: &s.bucket, Key: &object.Key, Body: body, ContentType: &object.ContentType,
		IfNoneMatch: aws.String("*"), CacheControl: aws.String("public, max-age=31536000, immutable"), Metadata: metadata,
	})
	if err != nil {
		return safeError("put", err)
	}
	return nil
}

type PreparedImage struct {
	Object
	data []byte
}

func PrepareGameImage(input io.Reader) (PreparedImage, error) {
	raw, err := io.ReadAll(io.LimitReader(input, GameImageInputLimit+1))
	if err != nil || len(raw) == 0 || len(raw) > GameImageInputLimit {
		return PreparedImage{}, ErrAsset
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil || (format != "webp" && format != "jpeg" && format != "png") ||
		cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 16000 || cfg.Height > 16000 || int64(cfg.Width)*int64(cfg.Height) > 36000000 {
		return PreparedImage{}, ErrAsset
	}
	src, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil || src.Bounds().Size() != image.Pt(cfg.Width, cfg.Height) {
		return PreparedImage{}, ErrAsset
	}
	width, height := cfg.Width, cfg.Height
	if largest := max(width, height); largest > 1920 {
		width, height = max(1, width*1920/largest), max(1, height*1920/largest)
		resized := image.NewNRGBA(image.Rect(0, 0, width, height))
		draw.CatmullRom.Scale(resized, resized.Bounds(), src, src.Bounds(), draw.Src, nil)
		src = resized
	}
	var data bytes.Buffer
	if err := nativewebp.Encode(&data, src, nil); err != nil {
		return PreparedImage{}, ErrAsset
	}
	hash := fmt.Sprintf("%x", sha256.Sum256(data.Bytes()))
	return PreparedImage{Object: Object{Key: GameImagePrefix + hash + ".webp", SHA256: hash, ContentType: "image/webp", Width: width, Height: height, Bytes: int64(data.Len())}, data: data.Bytes()}, nil
}

func (s *Store) PutGameImage(ctx context.Context, image PreparedImage, owner string) (Object, error) {
	return s.putManagedImage(ctx, image, owner)
}

func (s *Store) putManagedImage(ctx context.Context, image PreparedImage, owner string) (Object, error) {
	object := image.Object
	object.Owner = owner
	if err := s.putImmutable(ctx, object, bytes.NewReader(image.data)); err != nil && !errors.Is(err, ErrExists) {
		return Object{}, err
	}
	found, err := s.Head(ctx, object.Key)
	if err != nil {
		return Object{}, err
	}
	if found.SHA256 != object.SHA256 || found.Bytes != object.Bytes || found.ContentType != object.ContentType || found.Owner != owner {
		return Object{}, ErrExists
	}
	return found, nil
}

func (s *Store) DeleteManagedImage(ctx context.Context, key, etag string) error {
	if !(ValidGameImageKey(key) || ValidPromotionImageKey(key)) || etag == "" {
		return ErrAsset
	}
	_, err := s.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: &s.bucket, Key: &key, IfMatch: &etag})
	if err != nil {
		return safeError("delete", err)
	}
	return nil
}

func (s *Store) PublicBase() string {
	if s == nil {
		return ""
	}
	return s.publicBase
}
