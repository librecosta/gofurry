package account

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"slices"
	"strconv"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func messageSource(name string) bool {
	return slices.Contains([]string{"support", "submission", "community", "official", "system"}, name)
}

// Notifications uses the same session and lifecycle checks as other
// private account operations. No client-supplied user identity is accepted.
func Notifications(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, owner uuid.UUID) (any, error) {
	invalid := fiber.NewError(400, "invalid_notification_request")
	if c.Method() == "GET" {
		before, err := strconv.ParseInt(c.Query("before", "0"), 10, 64)
		filter := c.Query("filter", "all")
		if err != nil || before < 0 || !slices.Contains([]string{"all", "system", "official", "unread"}, filter) {
			return nil, invalid
		}
		p := dbgen.InboxPageParams{Owner: owner, FilterBy: filter, BeforeNumber: before, PageSize: int32(20)}
		switch c.Query("view", "list") {
		case "summary":
			p.PageSize = int32(0)
		case "detail":
			id, err := uuid.Parse(c.Query("id"))
			if err != nil {
				return nil, invalid
			}
			p.Detail = &id
			p.PageSize = int32(1)
		case "list":
		default:
			return nil, invalid
		}
		b, err := q.InboxPage(ctx, p)
		return jsontext.Value(b), err
	}
	var req struct {
		Source  string      `json:"source"`
		Action  string      `json:"action"`
		IDs     []uuid.UUID `json:"ids"`
		Through int64       `json:"through"`
		Field   string      `json:"field"`
		Enabled *bool       `json:"enabled"`
	}
	if !c.Is("json") || len(c.Body()) > 8192 || json.Unmarshal(c.Body(), &req, json.RejectUnknownMembers(true)) != nil {
		return nil, invalid
	}
	if slices.Contains([]string{"pin", "unpin", "mute", "unmute", "hide"}, req.Action) {
		if !slices.Contains([]string{"support", "submission", "community"}, req.Source) || len(req.IDs) != 0 ||
			(req.Action == "hide" && req.Through <= 0) || (req.Action != "hide" && req.Through != 0) {
			return nil, invalid
		}
		n, err := q.SetMessageSource(ctx, dbgen.SetMessageSourceParams{Owner: owner, Source: req.Source, Command: req.Action, Through: req.Through})
		if err != nil {
			return nil, err
		}
		if n == 0 {
			return nil, invalid
		}
		if req.Action != "hide" {
			return nil, nil
		}
		// WithUser commits the hide boundary and the corresponding reads together.
		req.Action = "read_all"
	}
	if req.Source != "" && (req.Action != "read_all" || !messageSource(req.Source)) {
		return nil, invalid
	}
	if req.Action == "preferences" {
		if req.Enabled == nil || (req.Field != "announcements" && req.Field != "updates") || !singlePreference(c.Body(), false) {
			return nil, invalid
		}
		return nil, q.SetInboxPreferences(ctx, dbgen.SetInboxPreferencesParams{Owner: owner, Field: req.Field, Enabled: *req.Enabled})
	}
	switch req.Action {
	case "read", "delete":
		if len(req.IDs) < 1 || len(req.IDs) > 100 || req.Through != 0 {
			return nil, invalid
		}
	case "read_all":
		if req.Through <= 0 || len(req.IDs) != 0 {
			return nil, invalid
		}
	default:
		return nil, invalid
	}
	n, err := q.ChangeInbox(ctx, dbgen.ChangeInboxParams{Owner: owner, Remove: req.Action == "delete", Ids: req.IDs, Through: req.Through, Source: req.Source})
	if err == nil && len(req.IDs) > 0 && n != int64(len(req.IDs)) {
		return nil, fiber.NewError(404, "notification_not_found")
	}
	return nil, err
}

// Both decoders reject unknown members and duplicate keys. Exclude fields
// belonging to other commands, including legacy multi-setting snapshots.
func singlePreference(body []byte, localized bool) bool {
	var fields map[string]jsontext.Value
	if json.Unmarshal(body, &fields) != nil {
		return false
	}
	for key := range fields {
		if key != "action" && key != "field" && key != "enabled" && !(localized && key == "locale") {
			return false
		}
	}
	return true
}
