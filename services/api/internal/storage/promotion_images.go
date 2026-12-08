package storage

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"fmt"
	"image"
	"image/draw"
	"image/gif"
	"io"
	"regexp"

	"github.com/HugoSmits86/nativewebp"
	"github.com/gen2brain/gav1d/avif"
	"golang.org/x/image/webp"
)

const PromotionImagePrefix = "promotions/images/"
const PromotionImageInputLimit = 8 << 20
const animationPixels = 100_000_000

var promotionImageKey = regexp.MustCompile("^promotions/images/[a-f0-9]{64}[.](webp|png|jpg|avif|gif)$")

func ValidPromotionImageKey(key string) bool { return promotionImageKey.MatchString(key) }

func (s *Store) PromotionImageURL(key string) string {
	if s == nil || !ValidPromotionImageKey(key) {
		return ""
	}
	return s.object(key, "", "", "", 0).URL
}

func (s *Store) PutPromotionImage(ctx context.Context, image PreparedImage, owner string) (Object, error) {
	return s.putManagedImage(ctx, image, owner)
}

var imageExtensions = map[string]string{"jpeg": "jpg", "png": "png", "gif": "gif", "webp": "webp", "avif": "avif"}

func promotionImage(raw []byte, format string, width, height int) PreparedImage {
	hash := fmt.Sprintf("%x", sha256.Sum256(raw))
	return PreparedImage{Object: Object{Key: PromotionImagePrefix + hash + "." + imageExtensions[format],
		SHA256: hash, Bytes: int64(len(raw)), ContentType: "image/" + format, Width: width, Height: height}, data: raw}
}

func promotionSize(width, height int) bool {
	return width > 0 && height > 0 && width <= 2400 && height <= 2400 && width*height <= 3_000_000
}

// PreparePromotionImage keeps the validated source bytes and produces a still
// image only when the creative has more than one frame.
func PreparePromotionImage(input io.Reader) (PreparedImage, *PreparedImage, error) {
	raw, err := io.ReadAll(io.LimitReader(input, PromotionImageInputLimit+1))
	if err != nil || len(raw) < 13 || len(raw) > PromotionImageInputLimit {
		return PreparedImage{}, nil, ErrAsset
	}
	var cfg image.Config
	var format string
	var still image.Image
	switch {
	case string(raw[:4]) == "RIFF" && string(raw[8:12]) == "WEBP" && len(raw) >= 30 && string(raw[12:16]) == "VP8X" && raw[20]&2 != 0:
		format = "webp"
		cfg, still, err = animationWebP(raw)
	case string(raw[4:8]) == "ftyp":
		format = "avif"
		if !siteAVIFEnvelope(raw) {
			return PreparedImage{}, nil, ErrAsset
		}
		cfg, err = avif.DecodeConfig(bytes.NewReader(raw))
		if err == nil && promotionSize(cfg.Width, cfg.Height) {
			_, err = avif.Decode(bytes.NewReader(raw), avif.Options{FrameSizeLimit: 3_000_000, MaxFrames: 1})
		}
	default:
		cfg, format, err = image.DecodeConfig(bytes.NewReader(raw))
		if err == nil && promotionSize(cfg.Width, cfg.Height) {
			switch format {
			case "gif":
				if !validGIFBudget(raw, cfg.Width, cfg.Height) {
					return PreparedImage{}, nil, ErrAsset
				}
				var animation *gif.GIF
				animation, err = gif.DecodeAll(bytes.NewReader(raw))
				if err == nil && len(animation.Image) > 1 {
					canvas := image.NewNRGBA(image.Rect(0, 0, cfg.Width, cfg.Height))
					frame := animation.Image[0]
					draw.Draw(canvas, frame.Bounds(), frame, frame.Bounds().Min, draw.Over)
					still = canvas
				}
			case "jpeg", "png", "webp":
				_, _, err = image.Decode(bytes.NewReader(raw))
			default:
				err = ErrAsset
			}
		}
	}
	if err != nil || !promotionSize(cfg.Width, cfg.Height) {
		return PreparedImage{}, nil, ErrAsset
	}
	out := promotionImage(raw, format, cfg.Width, cfg.Height)
	if still == nil {
		return out, nil, nil
	}
	var encoded bytes.Buffer
	if err = nativewebp.Encode(&encoded, still, nil); err != nil {
		return PreparedImage{}, nil, ErrAsset
	}
	preview := promotionImage(encoded.Bytes(), "webp", cfg.Width, cfg.Height)
	return out, &preview, nil
}

func gifBlocks(raw []byte) []byte {
	for len(raw) > 0 {
		size := int(raw[0])
		if len(raw) < size+1 {
			return nil
		}
		raw = raw[size+1:]
		if size == 0 {
			return raw
		}
	}
	return nil
}

func gifColorTable(raw []byte, flags byte) []byte {
	if flags&128 == 0 {
		return raw
	}
	size := 3 << (1 + (flags & 7))
	if len(raw) < size {
		return nil
	}
	return raw[size:]
}

func validGIFBudget(raw []byte, width, height int) bool {
	remain := gifColorTable(raw[13:], raw[10])
	frames, pixels := 0, 0
	for len(remain) > 0 {
		switch remain[0] {
		case 0x3b:
			return len(remain) == 1 && frames > 0
		case 0x21:
			if len(remain) < 2 {
				return false
			}
			remain = gifBlocks(remain[2:])
		case 0x2c:
			if len(remain) < 10 {
				return false
			}
			x, y := int(binary.LittleEndian.Uint16(remain[1:])), int(binary.LittleEndian.Uint16(remain[3:]))
			w, h := int(binary.LittleEndian.Uint16(remain[5:])), int(binary.LittleEndian.Uint16(remain[7:]))
			if w == 0 || h == 0 || x+w > width || y+h > height {
				return false
			}
			frames++
			pixels += w * h
			if frames > 200 || pixels > animationPixels {
				return false
			}
			data := gifColorTable(remain[10:], remain[9])
			if len(data) < 1 {
				return false
			}
			remain = gifBlocks(data[1:])
		default:
			return false
		}
	}
	return false
}

func webP24(raw []byte) int { return int(raw[0]) | int(raw[1])<<8 | int(raw[2])<<16 }

func animationWebP(raw []byte) (image.Config, image.Image, error) {
	cfg := image.Config{Width: webP24(raw[24:27]) + 1, Height: webP24(raw[27:30]) + 1}
	if !promotionSize(cfg.Width, cfg.Height) || int(binary.LittleEndian.Uint32(raw[4:8])) != len(raw)-8 ||
		binary.LittleEndian.Uint32(raw[16:20]) != 10 {
		return cfg, nil, ErrAsset
	}
	var still image.Image
	frames, pixels := 0, 0
	animation := false
	for rest := raw[30:]; len(rest) > 0; {
		if len(rest) < 8 {
			return cfg, nil, ErrAsset
		}
		size := int(binary.LittleEndian.Uint32(rest[4:8]))
		end := 8 + size + (size & 1)
		if end > len(rest) {
			return cfg, nil, ErrAsset
		}
		switch string(rest[:4]) {
		case "ANIM":
			if size != 6 || animation {
				return cfg, nil, ErrAsset
			}
			animation = true
		case "ANMF":
			if !animation || size < 24 {
				return cfg, nil, ErrAsset
			}
			frame := rest[8 : 8+size]
			x, y, w, h := 2*webP24(frame), 2*webP24(frame[3:]), webP24(frame[6:])+1, webP24(frame[9:])+1
			pixels += w * h
			frames++
			if frames > 200 || w > cfg.Width || h > cfg.Height || x+w > cfg.Width || y+h > cfg.Height || pixels > animationPixels {
				return cfg, nil, ErrAsset
			}
			// An animation frame contains the ordinary WebP image chunks. The
			// extended header carries the frame dimensions for lossy alpha.
			container := make([]byte, 30, 30+len(frame)-16)
			copy(container, "RIFF")
			copy(container[8:], "WEBPVP8X")
			container[16] = 10
			if string(frame[16:20]) == "ALPH" {
				container[20] = 16
			}
			copy(container[24:27], frame[6:9])
			copy(container[27:30], frame[9:12])
			container = append(container, frame[16:]...)
			binary.LittleEndian.PutUint32(container[4:8], uint32(len(container)-8))
			if !siteWebPEnvelope(container) {
				return cfg, nil, ErrAsset
			}
			img, err := webp.Decode(bytes.NewReader(container))
			if err != nil || img.Bounds().Size() != image.Pt(w, h) {
				return cfg, nil, ErrAsset
			}
			if frames == 1 {
				canvas := image.NewNRGBA(image.Rect(0, 0, cfg.Width, cfg.Height))
				draw.Draw(canvas, image.Rect(x, y, x+w, y+h), img, img.Bounds().Min, draw.Over)
				still = canvas
			}
		case "ICCP", "EXIF", "XMP ":
		default:
			return cfg, nil, ErrAsset
		}
		rest = rest[end:]
	}
	if frames == 0 {
		return cfg, nil, ErrAsset
	}
	if frames == 1 {
		still = nil
	}
	return cfg, still, nil
}
