package account

import (
	"encoding/base64"
	json "encoding/json/v2"
	"os"
	"testing"
	"time"
	"uuid"
)

func TestAvatarVector(t *testing.T) {
	var v struct {
		Key     string `json:"key"`
		ID      string `json:"id"`
		UID     int32  `json:"uid"`
		Issued  int64  `json:"issued"`
		Upload  string `json:"upload"`
		Receipt string `json:"receipt"`
	}
	b, err := os.ReadFile("../../../edge/tests/vector.json")
	if err != nil || json.Unmarshal(b, &v) != nil {
		t.Fatal("read shared test vector", err)
	}
	key, err := base64.RawURLEncoding.DecodeString(v.Key)
	if err != nil {
		t.Fatal(err)
	}
	signer := avatarSigner{"development", key}
	id := uuid.MustParse(v.ID)
	if signer.sign("avatar-upload", id, v.UID, v.Issued, v.Issued+300) != v.Upload {
		t.Fatal("upload encoding")
	}
	now := time.Unix(v.Issued, 0)
	// The Worker fixture accepts the shared vector at its exact starting second.
	apiNow := now.Add(2*time.Second + 450*time.Millisecond)
	token, expires, before := signer.upload(id, v.UID, apiNow)
	if token != v.Upload || !expires.Equal(now.Add(300*time.Second)) || !before.Equal(now.Add(900*time.Second)) {
		t.Fatal("clock offset changed the signed grant or either deadline")
	}
	if _, ok := signer.receipt(v.Receipt, id, v.UID, apiNow); !ok {
		t.Fatal("immediate completion with a slower Edge clock")
	}
	if until, ok := signer.receipt(v.Receipt, id, v.UID, now); !ok || !until.Equal(now.Add(15*time.Minute)) {
		t.Fatal("receipt mismatch")
	}
	for _, tc := range []struct {
		proof string
		id    uuid.UUID
		uid   int32
		at    time.Time
	}{
		{v.Upload, id, v.UID, now}, {v.Receipt + "a", id, v.UID, now}, {v.Receipt, id, 1, now}, {v.Receipt, uuid.NewV7(), v.UID, now},
		{v.Receipt, id, v.UID, now.Add(-time.Second)}, {v.Receipt, id, v.UID, now.Add(900 * time.Second)},
	} {
		if _, ok := signer.receipt(tc.proof, tc.id, tc.uid, tc.at); ok {
			t.Error("accepted invalid receipt")
		}
	}
	signer.environment = "production"
	if _, ok := signer.receipt(v.Receipt, id, v.UID, now); ok {
		t.Fatal("foreign environment")
	}
}
