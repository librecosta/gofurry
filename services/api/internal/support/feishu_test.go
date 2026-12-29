package support

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	json "encoding/json/v2"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/librecosta/gofurry/services/api/internal/platform"
)

func TestSignedAlerts(t *testing.T) {
	const secret = "fixture signing material"
	for _, tt := range []struct {
		kind                   string
		status                 int
		result, want, contains string
	}{
		{"test", 200, `{"code":0}`, "", "无需处理"},
		{"digest", 200, `{"code":0}`, "", "新增用户反馈  3"},
		{"p0", 200, `{"code":11232}`, "limited", "red"},
		{"p1", 429, "", "limited", "orange"},
		{"report", 200, `{"code":0}`, "", "资源举报"},
		{"appeal", 200, `{"code":0}`, "", "处置申诉"},
		{"reply", 503, "", "upstream", "用户已补充"},
		{"test", 200, "{}", "protocol", "联调"},
		{"test", 200, `{"code":19021}`, "rejected", "联调"},
	} {
		t.Run(tt.kind, func(t *testing.T) {
			bot := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				data, _ := io.ReadAll(r.Body)
				var in struct {
					Timestamp string `json:"timestamp"`
					Sign      string `json:"sign"`
					Type      string `json:"msg_type"`
				}
				if json.Unmarshal(data, &in) != nil || r.Method != "POST" || in.Type != "interactive" {
					t.Error("invalid request")
				}
				h := hmac.New(sha256.New, []byte(in.Timestamp+"\n"+secret))
				if in.Sign != base64.StdEncoding.EncodeToString(h.Sum(nil)) {
					t.Error("signature")
				}
				body := string(data)
				if !strings.Contains(body, tt.contains) || !strings.Contains(body, "https://ops.example.org/gofurry/tickets") || strings.Contains(body, secret) || strings.Contains(body, "private-note") || len(data) > 20480 {
					t.Error("card projection")
				}
				w.WriteHeader(tt.status)
				_, _ = w.Write([]byte(tt.result))
			}))
			defer bot.Close()
			cfg := platform.FeishuConfig{Webhook: bot.URL, Secret: secret, Admin: "https://ops.example.org"}
			priority := 1
			if tt.kind == "p0" {
				priority = 0
			}
			if result := submit(t.Context(), cfg, alert{Kind: tt.kind, Count: 5, Idle: 2, Category: "private-note", Priority: priority, Number: 10428, Ticket: "0123456789abcdef"}); result != tt.want {
				t.Fatal(result)
			}
		})
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if submit(ctx, platform.FeishuConfig{Webhook: "http://127.0.0.1"}, alert{}) != "transport" {
		t.Fatal("cancel")
	}
	if (platform.FeishuConfig{}).Configured() {
		t.Fatal("default enabled")
	}
}
