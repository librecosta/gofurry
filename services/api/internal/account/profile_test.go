package account

import (
	"math"
	"strings"
	"testing"
	"time"
	"uuid"
)

func TestProfileBio(t *testing.T) {
	for _, v := range []struct {
		raw, want string
		ok        bool
	}{
		{" \r\n狼🐺\r👩‍🎨\r\n", "狼🐺\n👩‍🎨", true}, {"   ", "", true},
		{strings.Repeat("🐺", 200), strings.Repeat("🐺", 200), true}, {strings.Repeat("🐺", 201), "", false},
		{"1\n2\n3\n4\n5", "1\n2\n3\n4\n5", true}, {"1\n2\n3\n4\n5\n6", "", false},
		{"a\u200bb", "", false}, {"a\u202eb", "", false}, {"a\u0000b", "", false}, {"\u200d", "", false},
	} {
		if got, ok := normalizeBio(v.raw); ok != v.ok || ok && got != v.want {
			t.Fatal("bio normalization", v.raw)
		}
	}
}
func TestCoverBoundary(t *testing.T) {
	x, y, z := 0., 1., 4.
	p := &placement{&x, &y, &z}
	f := framing{1, p, p}
	if !f.valid() {
		t.Fatal("valid edge")
	}
	for _, bad := range []float64{math.NaN(), math.Inf(1), -.01, 1.1} {
		x = bad
		if f.valid() {
			t.Fatal("invalid position")
		}
	}
	x = 0
	z = 4.1
	if f.valid() {
		t.Fatal("invalid zoom")
	}
	now := time.Now()
	id := uuid.NewV7()
	signer := avatarSigner{"development", make([]byte, 32)}
	r := coverRequest{Width: 1280, Height: 720, Receipt: signer.sign("cover-complete-1280x720", id, 12345678, now.Unix(), now.Unix()+900)}
	if _, ok := signer.coverReceipt(r, id, 12345678, now); !ok {
		t.Fatal("missing receipt")
	}
	if _, ok := signer.coverReceipt(r, id, 87654321, now); ok {
		t.Fatal("foreign receipt")
	}
	if _, ok := signer.receipt(r.Receipt, id, 12345678, now); ok {
		t.Fatal("cover confirmed as avatar")
	}
	r.Height++
	if _, ok := signer.coverReceipt(r, id, 12345678, now); ok {
		t.Fatal("wrong dimensions")
	}
}
