package storage

import (
	"bytes"
	"image"
	"image/color"
	"image/gif"
	"testing"

	"github.com/HugoSmits86/nativewebp"
)

func TestPromotionImagesPreserveAnimation(t *testing.T) {
	palette := color.Palette{color.RGBA{R: 240, A: 255}, color.RGBA{B: 240, A: 255}}
	bounds := image.Rect(0, 0, 40, 20)
	first, second := image.NewPaletted(bounds, palette), image.NewPaletted(bounds, palette)
	for i := range second.Pix {
		second.Pix[i] = 1
	}
	codecs := []struct {
		format string
		encode func(*bytes.Buffer) error
	}{
		{"gif", func(out *bytes.Buffer) error {
			return gif.EncodeAll(out, &gif.GIF{Image: []*image.Paletted{first, second}, Delay: []int{12, 12}})
		}},
		{"webp", func(out *bytes.Buffer) error {
			return nativewebp.EncodeAll(out, &nativewebp.Animation{
				Images: []image.Image{first, second}, Durations: []uint{120, 120}, Disposals: []uint{0, 0}}, nil)
		}},
	}
	for _, codec := range codecs {
		t.Run(codec.format, func(t *testing.T) {
			var raw bytes.Buffer
			if err := codec.encode(&raw); err != nil {
				t.Fatal(err)
			}
			original, still, err := PreparePromotionImage(bytes.NewReader(raw.Bytes()))
			if err != nil {
				t.Fatal(err)
			}
			if still == nil || !bytes.Equal(raw.Bytes(), original.data) || original.Width != 40 || original.Height != 20 ||
				original.ContentType != "image/"+codec.format || original.Key == still.Key {
				t.Fatalf("unexpected creative: %+v", original.Object)
			}
			img, _, err := image.Decode(bytes.NewReader(still.data))
			if err != nil {
				t.Fatal(err)
			}
			r, _, b, _ := img.At(0, 0).RGBA()
			if r <= b {
				t.Fatal("static creative should show the first frame")
			}
			if _, _, err = PreparePromotionImage(bytes.NewReader(raw.Bytes()[:raw.Len()-1])); err == nil {
				t.Fatal("truncated animation accepted")
			}
		})
	}
}
