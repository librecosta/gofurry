package management

import (
	"context"
	"encoding/base64"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

func (o *Operations) communityList(c fiber.Ctx) error {
	v, err := search(c, "page", "q", "section", "status", "product", "field")
	page, e := strconv.Atoi(c.Query("page", "0"))
	if err != nil || e != nil || page < 0 || page > 100000 || len(v.Get("q")) > 2048 || !slices.Contains([]string{"reviews", "rules", "site", "game", "users", "user", "image", "evidence"}, v.Get("section")) {
		return fiber.ErrBadRequest
	}
	uid, parseErr := strconv.ParseInt(v.Get("q"), 10, 32)
	if (v.Get("section") == "user" || v.Get("section") == "image") && (parseErr != nil || uid <= 0) {
		return fiber.ErrBadRequest
	}
	if v.Get("section") == "image" || v.Get("section") == "evidence" {
		q := dbgen.New(o.Pool)
		var data []byte
		if v.Get("section") == "evidence" {
			data, err = q.ReadReportPreview(c.Context(), v.Get("q"))
		} else {
			field := v.Get("field")
			if o.Accounts == nil || (field != "cover" && field != "avatar") {
				return fiber.ErrBadRequest
			}
			img, e := q.ModerationImage(c.Context(), dbgen.ModerationImageParams{Uid: int32(uid), Subject: field})
			if e != nil {
				return fiber.ErrNotFound
			}
			data, err = o.Accounts.ProfilePreview(c.Context(), img)
		}
		if err != nil || len(data) == 0 {
			return fiber.ErrNotFound
		}
		c.Set("Cache-Control", "private, no-store")
		return c.JSON(fiber.Map{"image": "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(data)})
	}
	data, err := json.Marshal(fiber.Map{"page": page, "product": v.Get("product"), "section": v.Get("section"), "q": v.Get("q"), "status": v.Get("status")})
	if err != nil {
		return fiber.ErrBadRequest
	}
	res, err := dbgen.New(o.Pool).CommunityManageList(c.Context(), data)
	if err != nil {
		return failure(err)
	}
	if v.Get("section") == "users" {
		var list map[string]jsontext.Value
		if err = json.Unmarshal(res, &list); err != nil {
			return failure(err)
		}
		list["avatars"], err = json.Marshal(o.AvatarBase)
		if err != nil {
			return failure(err)
		}
		return c.JSON(list)
	}
	return c.JSON(jsontext.Value(res))
}
func (o *Operations) changeCommunity(c fiber.Ctx) error {
	var in struct {
		Revision int64  `json:"revision"`
		Reason   string `json:"reason"`
		Product  string `json:"product"`
		Subject  string `json:"subject"`
		State    string `json:"state"`
		Version  string `json:"version"`
		Code     string `json:"code"`
		Expires  string `json:"expires"`
		Ticket   string `json:"ticket"`
		Note     string `json:"note"`
		Effect   string `json:"effect"`
		Term     string `json:"term"`
		Enabled  bool   `json:"enabled"`
	}
	id, cmd := c.Params("id"), c.Params("command")
	uid, e := strconv.ParseInt(id, 10, 32)
	account := cmd == "product" || cmd == "field"
	if cmd == "product" && Current(c).Role != "owner" {
		return fiber.ErrForbidden
	}
	if account && (e != nil || uid <= 0) || !account && !catalog.ValidPublicID(id) || boundedJSON(c, &in, 8192) != nil || in.Revision < 0 || strings.ContainsRune(in.Reason+in.Term, 0) {
		return fiber.ErrBadRequest
	}
	in.Reason = strings.TrimSpace(in.Reason)
	in.Term = strings.TrimSpace(in.Term)
	if cmd == "rule" {
		if in.Term == "" || utf8.RuneCountInString(in.Term) > 100 || !slices.Contains([]string{"pending", "rejected"}, in.Effect) {
			return fiber.ErrBadRequest
		}
		if in.Revision == 0 {
			id = catalog.NewPublicID()
		}
	} else {
		if in.Reason == "" || utf8.RuneCountInString(in.Reason) > 500 || utf8.RuneCountInString(in.Note) > 1000 || strings.ContainsRune(in.Note, 0) || in.Ticket != "" && !catalog.ValidPublicID(in.Ticket) {
			return fiber.ErrBadRequest
		}
		if account || cmd == "review" {
			if !slices.Contains([]string{"active", "banned", "frozen"}, in.State) || cmd != "product" && (in.State == "frozen" || in.Expires != "") {
				return fiber.ErrBadRequest
			}
			if cmd == "field" && (!slices.Contains([]string{"name", "bio", "avatar", "cover", "website"}, in.Subject) || len(in.Version) != 64) {
				return fiber.ErrBadRequest
			}
			if cmd == "product" && !slices.Contains([]string{"main", "workspace", "start"}, in.Product) {
				return fiber.ErrBadRequest
			}
			codes := []string{"other", "inappropriate", "harassment", "spam", "danger", "impersonation", "privacy", "abuse"}
			if in.State == "frozen" {
				codes = []string{"other", "safety", "inactive", "unusual"}
			}
			if in.State == "active" {
				codes = []string{"restore"}
			}
			if !slices.Contains(codes, in.Code) {
				return fiber.ErrBadRequest
			}
			if in.Expires != "" {
				if _, err := time.Parse(time.RFC3339, in.Expires); err != nil || in.State != "banned" {
					return fiber.ErrBadRequest
				}
			}
		} else if !slices.Contains([]string{"publish", "reject", "hide", "delete"}, cmd) {
			return fiber.ErrBadRequest
		}
	}
	data, err := json.Marshal(in)
	if err != nil {
		return fiber.ErrBadRequest
	}
	actor := receipt(c, "community."+cmd)
	res, err := o.Catalog.Manage(c.Context(), actor, func(ctx context.Context, _ *catalog.Service, q *dbgen.Queries) (catalog.ManagementResult, error) {
		if cmd == "field" && in.State == "banned" && (in.Subject == "avatar" || in.Subject == "cover") {
			if o.Accounts == nil {
				return catalog.ManagementResult{}, fiber.ErrServiceUnavailable
			}
			img, err := q.ModerationImage(ctx, dbgen.ModerationImageParams{Uid: int32(uid), Subject: in.Subject})
			if err != nil || img.Version != in.Version {
				return catalog.ManagementResult{}, catalog.ErrConflict
			}
			if err = o.Accounts.IndexProfileImage(ctx, q, img, in.Subject); err != nil {
				return catalog.ManagementResult{}, err
			}
		}
		rev, e := q.CommunityManage(ctx, dbgen.CommunityManageParams{Actor: actor.ActorID, Entry: id, Command: cmd, Payload: data})
		if rev == 0 && e == nil {
			e = catalog.ErrConflict
		}
		return catalog.ManagementResult{Target: id, Revision: rev}, e
	})
	if err != nil {
		return failure(err)
	}
	return c.JSON(res)
}
