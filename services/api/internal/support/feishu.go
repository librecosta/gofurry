package support

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	json "encoding/json/v2"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

// No user text, staff identity, attachment or contact data enters this projection.
type alert struct {
	Lease    uuid.UUID `json:"lease"`
	Kind     string    `json:"kind"`
	Count    int       `json:"count"`
	Idle     int       `json:"idle"`
	Number   int64     `json:"number"`
	Priority int       `json:"priority"`
	Ticket   string    `json:"ticket"`
	Category string    `json:"category"`
	Created  string    `json:"created"`
}

func (s *Service) dispatch(ctx context.Context) (bool, error) {
	raw, err := s.q.SupportClaimAlert(ctx)
	if err != nil || len(raw) == 0 {
		return false, err
	}
	var a alert
	if err = json.Unmarshal(raw, &a); err != nil {
		return false, err
	}
	failure := submit(ctx, s.Config, a)
	return true, s.q.SupportFinishAlert(ctx, dbgen.SupportFinishAlertParams{Lease: a.Lease, Failure: failure})
}

func (a alert) card(base string) map[string]any {
	title, color, link := "GoFurry · 工单提醒联调", "blue", "/gofurry/tickets"
	body := "这是一条运营群机器人测试消息，无需处理。"
	switch a.Kind {
	case "digest":
		title = "GoFurry · 待处理事项"
		body = fmt.Sprintf("新增用户反馈  %d\n超过 48 小时未处理  %d", a.Count-a.Idle, a.Idle)
	case "p0", "p1", "reply", "report", "appeal":
		title = "GoFurry · 重要工单"
		if a.Kind == "report" {
			title = "GoFurry · 资源举报"
		}
		if a.Kind == "appeal" {
			title = "GoFurry · 处置申诉"
		}
		if a.Kind == "reply" {
			title = "GoFurry · 用户已补充信息"
		}
		color = "orange"
		if a.Priority == 0 {
			color = "red"
		}
		category := map[string]string{"rating": "分级争议", "rights": "权利投诉", "spam": "垃圾信息", "appeal": "处置申诉", "child_safety": "紧急安全举报", "intimate": "严重隐私举报", "danger": "危险内容举报", "bug": "遇到问题", "experience": "使用体验", "suggestion": "功能建议", "correction": "内容错误", "other": "其他反馈"}[a.Category]
		body = fmt.Sprintf("工单编号  #%d\n类型  %s\n优先级  P%d\n提交时间  %s UTC", a.Number, category, a.Priority, a.Created)
		if a.Count > 1 {
			body += fmt.Sprintf("\n相关动态  %d", a.Count)
		}
		link += "/" + a.Ticket
	}
	plain := func(content string) map[string]string {
		return map[string]string{"tag": "plain_text", "content": content}
	}
	elements := []any{map[string]any{"tag": "div", "text": plain(body)}}
	if base != "" {
		elements = append(elements, map[string]any{"tag": "action", "actions": []any{map[string]any{"tag": "button", "text": plain("前往 Admin 处理"), "url": base + link, "type": "primary"}}})
	}
	return map[string]any{"header": map[string]any{"template": color, "title": plain(title)}, "elements": elements}
}

func submit(ctx context.Context, cfg platform.FeishuConfig, a alert) string {
	stamp := strconv.FormatInt(time.Now().Unix(), 10)
	mac := hmac.New(sha256.New, []byte(stamp+"\n"+cfg.Secret))
	raw, err := json.Marshal(map[string]any{"timestamp": stamp, "sign": base64.StdEncoding.EncodeToString(mac.Sum(nil)), "msg_type": "interactive", "card": a.card(cfg.Admin)})
	if err != nil {
		return "invalid"
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, cfg.Webhook, bytes.NewReader(raw))
	if err != nil {
		return "configuration"
	}
	req.Header.Set("Content-Type", "application/json; charset=utf-8")
	client := http.Client{Timeout: 6 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return "transport"
	}
	defer res.Body.Close()
	if res.StatusCode == 429 {
		return "limited"
	}
	if res.StatusCode != 200 {
		return "upstream"
	}
	var status struct {
		Code *int `json:"code"`
	}
	if json.UnmarshalRead(io.LimitReader(res.Body, 8192), &status) != nil || status.Code == nil {
		return "protocol"
	}
	switch *status.Code {
	case 0:
		return ""
	case 11232:
		return "limited"
	default:
		return "rejected"
	}
}
