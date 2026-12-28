package management

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func (o *Operations) tickets(g fiber.Router) {
	g.Get("/tickets", editOnly, o.ticketList)
	g.Get("/tickets/:id", editOnly, o.ticketList)
	g.Get("/tickets/:id/file", editOnly, o.ticketFile)
	g.Post("/tickets/:id/:command", editOnly, o.changeTicket)
	g.Get("/ticket-alerts", ownerOnly, func(c fiber.Ctx) error {
		data, err := dbgen.New(o.Pool).SupportAlertConfig(c.Context())
		if err != nil {
			return failure(err)
		}
		cfg := o.Tickets.Config
		return c.JSON(fiber.Map{"available": cfg.Enabled, "configured": cfg.Configured(), "state": jsontext.Value(data)})
	})
	g.Post("/ticket-alerts/:command", ownerOnly, o.changeTicket)
}

func (o *Operations) ticketList(c fiber.Ctx) error {
	v, err := search(c, "page", "state", "q", "priority", "assigned", "kind", "sort")
	if err != nil {
		return err
	}
	page, err := strconv.Atoi(c.Query("page", "1"))
	id := c.Params("id")
	if err != nil || page < 1 || page > 100000 || id != "" && !catalog.ValidPublicID(id) {
		return fiber.ErrBadRequest
	}
	assigned := v.Get("assigned")
	if assigned == "me" {
		assigned = Current(c).ID.String()
	}
	payload, err := json.Marshal(fiber.Map{"id": id, "q": v.Get("q"), "status": v.Get("state"), "assigned": assigned, "priority": v.Get("priority"), "kind": v.Get("kind"), "sort": v.Get("sort"), "page": page})
	if err != nil {
		return fiber.ErrBadRequest
	}
	data, err := dbgen.New(o.Pool).SupportView(c.Context(), dbgen.SupportViewParams{Staff: true, Payload: payload})
	if err != nil {
		var pe *pgconn.PgError
		if errors.As(err, &pe) && pe.Message == "support_missing" {
			return fiber.ErrNotFound
		}
		return failure(err)
	}
	return c.JSON(jsontext.Value(data))
}

func (o *Operations) ticketFile(c fiber.Ctx) error {
	v, err := search(c, "asset", "download")
	if err != nil {
		return err
	}
	asset, err := uuid.Parse(v.Get("asset"))
	if err != nil || !catalog.ValidPublicID(c.Params("id")) {
		return fiber.ErrBadRequest
	}
	link, err := o.Tickets.Access(c.Context(), dbgen.New(o.Pool), dbgen.SupportAccessParams{Entry: c.Params("id"), Asset: asset, Staff: true}, v.Get("download") == "1")
	if err != nil {
		return failure(err)
	}
	return c.JSON(fiber.Map{"url": link})
}

type ticketChange struct {
	Revision int64      `json:"revision"`
	Body     string     `json:"body,omitempty"`
	Category string     `json:"category,omitempty"`
	Assigned *uuid.UUID `json:"assigned,omitempty"`
	Priority *int       `json:"priority,omitempty"`
	Number   int64      `json:"number,omitempty"`
	Duration string     `json:"duration,omitempty"`
}

func (o *Operations) changeTicket(c fiber.Ctx) error {
	cmd, id := c.Params("command"), c.Params("id")
	config := id == ""
	if config || slices.Contains([]string{"assign", "restrict", "release"}, cmd) {
		if Current(c).Role != "owner" {
			return fiber.ErrForbidden
		}
	}
	var in ticketChange
	if err := boundedJSON(c, &in, 40<<10); err != nil {
		return err
	}
	in.Body = strings.TrimSpace(in.Body)
	if in.Revision < 1 || !utf8.ValidString(in.Body) || strings.ContainsRune(in.Body, 0) || utf8.RuneCountInString(in.Body) > 5000 {
		return fiber.ErrBadRequest
	}
	if config {
		id = "ticket_alerts"
		if !slices.Contains([]string{"test", "enable", "disable"}, cmd) {
			return fiber.ErrBadRequest
		}
		if cmd != "disable" && (!o.Tickets.Config.Enabled || !o.Tickets.Config.Configured()) {
			return fiber.ErrConflict
		}
	} else {
		if !catalog.ValidPublicID(id) {
			return fiber.ErrBadRequest
		}
		switch cmd {
		case "claim", "reopen", "close", "release":
		case "link":
			if in.Number <= 0 {
				return fiber.ErrBadRequest
			}
		case "priority":
			if in.Priority == nil || *in.Priority < 0 || *in.Priority > 3 {
				return fiber.ErrBadRequest
			}
		case "category":
			if !slices.Contains([]string{"bug", "experience", "suggestion", "correction", "other"}, in.Category) {
				return fiber.ErrBadRequest
			}
		case "assign":
			if in.Assigned == nil || *in.Assigned == uuid.Nil() {
				return fiber.ErrBadRequest
			}
		case "reply", "wait", "resolve", "note", "restrict":
			if in.Body == "" {
				return fiber.ErrBadRequest
			}
		default:
			return fiber.ErrBadRequest
		}
	}
	payload, err := json.Marshal(in)
	if err != nil {
		return fiber.ErrBadRequest
	}
	actor := receipt(c, "ticket."+cmd)
	result, err := o.Catalog.Manage(c.Context(), actor, func(ctx context.Context, _ *catalog.Service, q *dbgen.Queries) (catalog.ManagementResult, error) {
		var rev int64
		var e error
		if config {
			rev, e = q.SupportAlertCommand(ctx, dbgen.SupportAlertCommandParams{Command: cmd, Revision: in.Revision})
		} else {
			rev, e = q.SupportOperate(ctx, dbgen.SupportOperateParams{Actor: actor.ActorID, ActorName: actor.ActorName, Entry: id, Command: cmd, Payload: payload})
		}
		if rev == 0 && e == nil {
			e = catalog.ErrConflict
		}
		return catalog.ManagementResult{Target: id, Revision: rev}, e
	})
	if err != nil {
		return failure(err)
	}
	if config || cmd == "priority" {
		o.Tickets.Wake()
	}
	return c.JSON(result)
}
