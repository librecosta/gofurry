package storage

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"image"
	"time"
	"uuid"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	_ "golang.org/x/image/webp"
)

const TicketFileLimit = 1 << 20

// Only accept one bare WebP frame. Reject metadata, extra frames and trailing chunks.
func TicketImage(data []byte) (string, error) {
	if len(data) < 20 || len(data) > TicketFileLimit || string(data[:4]) != "RIFF" || int(binary.LittleEndian.Uint32(data[4:]))+8 != len(data) || string(data[8:12]) != "WEBP" {
		return "", ErrAsset
	}
	frame, alpha := false, false
	for i := 12; i < len(data); {
		if frame || len(data)-i < 8 {
			return "", ErrAsset
		}
		n := int(binary.LittleEndian.Uint32(data[i+4:]))
		if n < 1 || i+8+n+n%2 > len(data) {
			return "", ErrAsset
		}
		switch string(data[i : i+4]) {
		case "VP8X":
			if i != 12 || n != 10 || data[i+8]&^byte(16) != 0 {
				return "", ErrAsset
			}
		case "ALPH":
			if alpha {
				return "", ErrAsset
			}
			alpha = true
		case "VP8 ", "VP8L":
			frame = true
		default:
			return "", ErrAsset
		}
		i += 8 + n + n%2
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if !frame || err != nil || format != "webp" || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 4096 || cfg.Height > 4096 {
		return "", ErrAsset
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil || img.Bounds().Dx() != cfg.Width || img.Bounds().Dy() != cfg.Height {
		return "", ErrAsset
	}
	return "image/webp", nil
}

func (s *Store) ticketKey(id uuid.UUID) (string, error) {
	if s == nil || (s.bucket != "gofurry-user-private-dev" && s.bucket != "gofurry-user-private") || id == uuid.Nil() {
		return "", ErrAsset
	}
	return "support/" + id.String(), nil
}
func (s *Store) PutTicket(ctx context.Context, id uuid.UUID, mime string, data []byte) error {
	key, err := s.ticketKey(id)
	if err != nil {
		return err
	}
	_, err = s.client.PutObject(ctx, &s3.PutObjectInput{Bucket: &s.bucket, Key: &key, ContentType: &mime, Body: bytes.NewReader(data), IfNoneMatch: aws.String("*"), CacheControl: aws.String("private, no-store")})
	if err != nil {
		return safeError("ticket upload", err)
	}
	return nil
}
func (s *Store) TicketURL(ctx context.Context, id uuid.UUID, mime string, download bool) (string, error) {
	key, err := s.ticketKey(id)
	if err != nil {
		return "", err
	}
	req := &s3.GetObjectInput{Bucket: &s.bucket, Key: &key}
	if download {
		ext := map[string]string{"image/webp": "webp", "image/jpeg": "jpg", "image/png": "png"}[mime]
		req.ResponseContentDisposition = aws.String("attachment; filename=" + id.String() + "." + ext)
	}
	signed, err := s3.NewPresignClient(s.client).PresignGetObject(ctx, req, func(o *s3.PresignOptions) { o.Expires = 2 * time.Minute })
	if err != nil {
		return "", ErrAsset
	}
	return signed.URL, nil
}
func (s *Store) RemoveTicket(ctx context.Context, id uuid.UUID) error {
	key, err := s.ticketKey(id)
	if err != nil {
		return err
	}
	_, err = s.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: &s.bucket, Key: &key})
	if err != nil {
		if e := safeError("ticket cleanup", err); !errors.Is(e, ErrNotFound) {
			return e
		}
	}
	return nil
}
