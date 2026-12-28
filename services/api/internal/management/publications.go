package management

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/editorial"
)

type publicationInput struct {
	Revision  int64            `json:"revision"`
	Kind      string           `json:"kind,omitempty"`
	Draft     *editorial.Draft `json:"draft,omitempty"`
	Scheduled *time.Time       `json:"scheduled_at,omitempty"`
	Notify    bool             `json:"notify,omitempty"`
	Event     *uuid.UUID       `json:"event,omitempty"`
}

func (o *Operations) publications(g fiber.Router) {
	const base = "/publications"
	list := func(c fiber.Ctx) error {
		v, err := search(c, "page", "kind", "state", "q")
		if err != nil {
			return err
		}
		page, err := strconv.Atoi(c.Query("page", "1"))
		if err != nil || page < 1 || page > 100000 {
			return fiber.ErrBadRequest
		}
		q := dbgen.New(o.Pool)
		var data []byte
		if c.Params("id") == "deliveries" {
			data, err = q.DeliveryAdmin(c.Context(), int32(page-1)*20)
		} else {
			id := c.Params("id")
			if id != "" && !catalog.ValidPublicID(id) {
				return fiber.ErrBadRequest
			}
			data, err = q.PublicationAdmin(c.Context(), dbgen.PublicationAdminParams{Entry: id, Kind: v.Get("kind"), State: v.Get("state"), Term: v.Get("q"), SkipRows: int32(page-1) * 20})
		}
		if err != nil {
			return failure(err)
		}
		return c.JSON(jsontext.Value(data))
	}
	g.Get(base, editOnly, list)
	g.Get(base+"/:id", editOnly, list)
	g.Post(base+"/preview", editOnly, func(c fiber.Ctx) error {
		var input publicationInput
		if err := boundedJSON(c, &input, 320<<10); err != nil {
			return err
		}
		if input.Draft == nil {
			return fiber.ErrBadRequest
		}
		result, err := input.Draft.Render(input.Kind, o.Assets.GameImageURL)
		if err != nil {
			return fiber.ErrUnprocessableEntity
		}
		return c.JSON(result)
	})
	g.Post(base, editOnly, o.savePublication)
	g.Post(base+"/:id/:command", editOnly, o.savePublication)
}

func (o *Operations) savePublication(c fiber.Ctx) error {
	var input publicationInput
	if err := boundedJSON(c, &input, 320<<10); err != nil {
		return err
	}
	command, id := c.Params("command", "create"), c.Params("id")
	if (id == "" && (command != "create" || input.Revision != 0)) || (id != "" && (!catalog.ValidPublicID(id) || input.Revision < 1 ||
		!slices.Contains([]string{"save", "publish", "schedule", "withdraw", "archive", "recall"}, command))) {
		return fiber.ErrBadRequest
	}
	save := command == "create" || command == "save"
	if (input.Draft != nil) != save || (command == "recall") != (input.Event != nil) || (command == "schedule") != (input.Scheduled != nil) {
		return fiber.ErrBadRequest
	}
	var draft *editorial.Rendered
	if save {
		r, err := input.Draft.Render(input.Kind, o.Assets.GameImageURL)
		if err != nil {
			return fiber.ErrUnprocessableEntity
		}
		draft = &r
	}
	input.Draft = nil
	payload, err := json.Marshal(struct {
		publicationInput
		Body *editorial.Rendered `json:"draft,omitempty"`
	}{input, draft})
	if err != nil {
		return fiber.ErrBadRequest
	}
	actor := receipt(c, "publication."+command)
	if command == "create" {
		id = o.Catalog.PublicationID()
	}
	result, err := o.Catalog.Manage(c.Context(), actor, func(ctx context.Context, _ *catalog.Service, q *dbgen.Queries) (catalog.ManagementResult, error) {
		if draft != nil {
			for _, key := range draft.Assets {
				row, e := q.LockGameImage(ctx, key)
				if e != nil || row.DeletionPending || !row.Ready {
					return catalog.ManagementResult{}, catalog.ErrGameDescriptionImage
				}
			}
		}
		rev, e := q.ChangePublication(ctx, dbgen.ChangePublicationParams{Entry: id, Actor: actor.ActorID, Command: command, Payload: payload})
		if rev == 0 && e == nil {
			e = catalog.ErrConflict
		}
		return catalog.ManagementResult{Target: id, Revision: rev}, e
	})
	if err != nil {
		return failure(err)
	}
	return c.JSON(result)
}
