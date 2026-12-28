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

const TicketFileLimit = 10 << 20

// The original stays in the private bucket. Inspect the actual codec and
// bound the decoded canvas before accepting any image bytes.
func TicketImage(data []byte) (string, error) {
	if len(data) == 0 || len(data) > TicketFileLimit {
		return "", ErrAsset
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 16384 || cfg.Height > 16384 || cfg.Width*cfg.Height > 24000000 {
		return "", ErrAsset
	}
	switch format {
	case "jpeg":
		if !bytes.HasSuffix(data, []byte{0xff, 0xd9}) {
			return "", ErrAsset
		}
	case "png", "webp":
		start := 8
		if format == "webp" {
			start = 12
			if len(data) < start || int(binary.LittleEndian.Uint32(data[4:]))+8 != len(data) {
				return "", ErrAsset
			}
		}
		for i := start; i < len(data); {
			if len(data)-i < 8 {
				return "", ErrAsset
			}
			if format == "png" {
				if string(data[i+4:i+8]) == "acTL" || string(data[i+4:i+8]) == "fcTL" || string(data[i+4:i+8]) == "fdAT" {
					return "", ErrAsset
				}
				i += 12 + int(binary.BigEndian.Uint32(data[i:]))
			} else {
				switch string(data[i : i+4]) {
				case "ANIM", "ANMF":
					return "", ErrAsset
				}
				n := int(binary.LittleEndian.Uint32(data[i+4:]))
				i += 8 + n + n%2
			}
			if i > len(data) {
				return "", ErrAsset
			}
		}
	default:
		return "", ErrAsset
	}
	if _, _, err := image.Decode(bytes.NewReader(data)); err != nil {
		return "", ErrAsset
	}
	return "image/" + format, nil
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
