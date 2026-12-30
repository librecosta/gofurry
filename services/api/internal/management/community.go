package management

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

func (o *Operations) communityList(c fiber.Ctx) error {
	v, err := search(c, "page", "q", "section", "status")
	page, e := strconv.Atoi(c.Query("page", "0"))
	if err != nil || e != nil || page < 0 || page > 100000 || len(v.Get("q")) > 2048 || !slices.Contains([]string{"reviews", "rules", "site", "game"}, v.Get("section")) {
		return fiber.ErrBadRequest
	}
	data, err := json.Marshal(fiber.Map{"page": page, "section": v.Get("section"), "q": v.Get("q"), "status": v.Get("status")})
	if err != nil {
		return fiber.ErrBadRequest
	}
	res, err := dbgen.New(o.Pool).CommunityManageList(c.Context(), data)
	if err != nil {
		return failure(err)
	}
	return c.JSON(jsontext.Value(res))
}
func (o *Operations) changeCommunity(c fiber.Ctx) error {
	var in struct {
		Revision int64  `json:"revision"`
		Reason   string `json:"reason"`
		Duration string `json:"duration"`
		Effect   string `json:"effect"`
		Term     string `json:"term"`
		Enabled  bool   `json:"enabled"`
	}
	id, cmd := c.Params("id"), c.Params("command")
	if !catalog.ValidPublicID(id) || boundedJSON(c, &in, 8192) != nil || in.Revision < 0 || strings.ContainsRune(in.Reason+in.Term, 0) {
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
	} else if !slices.Contains([]string{"publish", "reject", "hide", "delete", "limit", "restore"}, cmd) || in.Reason == "" || utf8.RuneCountInString(in.Reason) > 500 ||
		cmd == "limit" && !slices.Contains([]string{"day", "week", "indefinite"}, in.Duration) {
		return fiber.ErrBadRequest
	}
	data, err := json.Marshal(in)
	if err != nil {
		return fiber.ErrBadRequest
	}
	actor := receipt(c, "community."+cmd)
	res, err := o.Catalog.Manage(c.Context(), actor, func(ctx context.Context, _ *catalog.Service, q *dbgen.Queries) (catalog.ManagementResult, error) {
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
