package account

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"strconv"
	"strings"
	"time"
	"uuid"
)

type avatarSigner struct {
	environment string
	key         []byte
}

func (s avatarSigner) upload(id uuid.UUID, uid int32, now time.Time) (string, time.Time, time.Time) {
	// A warm connection can reach Edge while its clock is still behind the API.
	// Budget two seconds inside both signed lifetimes. Neither verifier needs leeway.
	start := now.UTC().Truncate(time.Second).Add(-2 * time.Second)
	expires := start.Add(5 * time.Minute)
	token := s.sign("avatar-upload", id, uid, start.Unix(), expires.Unix())
	return token, expires, start.Add(15 * time.Minute)
}

func (s avatarSigner) sign(purpose string, id uuid.UUID, uid int32, issued, expires int64) string {
	payload := fmt.Sprintf("v1.%s.%s.%s.%d.%d.%d", purpose, s.environment, id, uid, issued, expires)
	mac := hmac.New(sha256.New, s.key)
	mac.Write([]byte(payload))
	return payload + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

// Reconstruct the complete canonical proof using the locked user's UID.
// No client-provided storage location is parsed or trusted.
func (s avatarSigner) receipt(raw string, id uuid.UUID, uid int32, now time.Time) (time.Time, bool) {
	if len(raw) > 180 || id[6]>>4 != 7 || id[8]>>6 != 2 || (uid != 1 && (uid < 10000000 || uid > 99999999)) {
		return time.Time{}, false
	}
	parts := strings.Split(raw, ".")
	if len(parts) != 8 || len(parts[5]) != 10 || parts[5][0] == '0' {
		return time.Time{}, false
	}
	issued, err := strconv.ParseInt(parts[5], 10, 64)
	if err != nil || issued > now.Unix() || now.Unix() >= issued+900 {
		return time.Time{}, false
	}
	expected := s.sign("avatar-complete", id, uid, issued, issued+900)
	return time.Unix(issued+900, 0).UTC(), hmac.Equal([]byte(raw), []byte(expected))
}
