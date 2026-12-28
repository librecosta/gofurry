package storage

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/jpeg"
	"image/png"
	"testing"
)

func TestTicketImage(t *testing.T) {
	frame, _ := base64.StdEncoding.DecodeString("UklGRjAAAABXRUJQVlA4ICQAAACwAgCdASoKABQAPm0skUWkIqGYBABABsS0gAA9kAAA/vucwAA=")
	if mime, err := TicketImage(frame); mime != "image/webp" || err != nil {
		t.Fatal(err)
	}
	for _, tag := range []string{"ANIM", "ANMF", "EXIF", "ICCP", "XMP "} {
		copy(frame[12:], tag)
		if _, err := TicketImage(frame); err == nil {
			t.Fatal(tag)
		}
	}
	pic := image.NewRGBA(image.Rect(0, 0, 12, 8))
	var b bytes.Buffer
	if err := png.Encode(&b, pic); err != nil {
		t.Fatal(err)
	}
	if _, err := TicketImage(b.Bytes()); err == nil {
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
	if _, err := TicketImage(b.Bytes()); err == nil {
		t.Fatal(err)
	}
}
