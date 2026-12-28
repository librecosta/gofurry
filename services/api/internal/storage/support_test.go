package storage

import (
	"bytes"
	"image"
	"image/jpeg"
	"image/png"
	"testing"
)

func TestTicketImage(t *testing.T) {
	pic := image.NewRGBA(image.Rect(0, 0, 12, 8))
	var b bytes.Buffer
	if err := png.Encode(&b, pic); err != nil {
		t.Fatal(err)
	}
	if mime, err := TicketImage(b.Bytes()); mime != "image/png" || err != nil {
		t.Fatal(err)
	}
	animated := append([]byte(nil), b.Bytes()...)
	copy(animated[37:41], "acTL")
	for _, bad := range [][]byte{nil, []byte("<svg/>"), animated, b.Bytes()[:26], make([]byte, TicketFileLimit+1)} {
		if _, err := TicketImage(bad); err == nil {
			t.Fatal("unsafe file")
		}
	}
	b.Reset()
	if err := jpeg.Encode(&b, pic, nil); err != nil {
		t.Fatal(err)
	}
	if mime, err := TicketImage(b.Bytes()); mime != "image/jpeg" || err != nil {
		t.Fatal(err)
	}
}
