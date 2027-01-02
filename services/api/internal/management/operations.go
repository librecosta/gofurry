package management

import (
	"context"
	"errors"
	"net/url"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/collection"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
	"github.com/librecosta/gofurry/services/api/internal/showcase"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"github.com/librecosta/gofurry/services/api/internal/support"
)

type Operations struct {
	AvatarBase string
	Accounts   interface {
		IndexProfileImage(context.Context, *dbgen.Queries, dbgen.ModerationImageRow, string) error
		ProfilePreview(context.Context, dbgen.ModerationImageRow) ([]byte, error)
	}
	Content    *maincache.Store
	Tickets    *support.Service
	Showcase   showcase.Service
	Pool       *pgxpool.Pool
	Catalog    *catalog.Service
	Assets     *storage.Store
	Harvest    *collection.V2Consumer
	assetSlots chan struct{}
}

func collectionUUID(raw string) (*uuid.UUID, error) {
	if raw == "" {
		return nil, nil
	}
	id, err := uuid.Parse(raw)
	if err != nil || id.String() != raw || id[6]>>4 != 7 || id[8]>>6 != 2 {
		return nil, fiber.ErrBadRequest
	}
	return &id, nil
}

func editOnly(c fiber.Ctx) error {
	if role := Current(c).Role; role != "owner" && role != "operator" {
		return fiber.ErrForbidden
	}
	return c.Next()
}

func ownerOnly(c fiber.Ctx) error {
	if Current(c).Role != "owner" {
		return fiber.ErrForbidden
	}
	return c.Next()
}

func receipt(c fiber.Ctx, action string) dbgen.RecordManagementOperationParams {
	actor := Current(c)
	id, _ := uuid.Parse(actor.RequestID)
	return dbgen.RecordManagementOperationParams{RequestID: id, ActorID: *actor.ID, ActorName: actor.Name, ActorRole: actor.Role, Action: action}
}

func failure(err error) error {
	var pe *pgconn.PgError
	var duplicate catalog.SiteAddressConflict
	var addressHistory catalog.SiteAddressHistory
	var steamDuplicate collection.SteamGameExists
	switch {
	case err == nil:
		return nil
	case errors.Is(err, catalog.ErrGamePublicationIdentity):
		return fiber.ErrForbidden
	case errors.Is(err, catalog.ErrGamePublicationText), errors.Is(err, catalog.ErrGamePublicationReview):
		return fiber.NewError(fiber.StatusBadRequest, err.Error())
	case errors.Is(err, catalog.ErrGameDescriptionImage):
		return fiber.NewError(fiber.StatusUnprocessableEntity, err.Error())
	case errors.As(err, &duplicate):
		return fiber.NewError(fiber.StatusConflict, duplicate.Error())
	case errors.As(err, &addressHistory):
		return fiber.NewError(fiber.StatusConflict, addressHistory.Error())
	case errors.As(err, &steamDuplicate):
		return fiber.NewError(fiber.StatusConflict, steamDuplicate.Error())
	case errors.Is(err, catalog.ErrSiteNameRequired),
		errors.Is(err, catalog.ErrSiteAddressRequired), errors.Is(err, catalog.ErrSiteAddressInvalid),
		errors.Is(err, catalog.ErrSiteCategoryRequired), errors.Is(err, catalog.ErrSiteSecondaryConflict), errors.Is(err, catalog.ErrSiteReviewRequired):
		return fiber.NewError(fiber.StatusUnprocessableEntity, err.Error())
	case errors.Is(err, catalog.ErrShowcasePosition):
		return fiber.NewError(fiber.StatusConflict, catalog.ErrShowcasePosition.Error())
	case errors.Is(err, catalog.ErrInvalid):
		return fiber.ErrBadRequest
	case catalog.ManagementMissing(err):
		return fiber.ErrNotFound
	case catalog.ManagementConflict(err), errors.As(err, &pe) && pe.Code == "23505":
		return fiber.ErrConflict
	default:
		return fiber.ErrServiceUnavailable
	}
}

func writeOperation[T any](o *Operations, action string, fn func(context.Context, *catalog.Service, *dbgen.Queries, string, T, catalog.PublicationDecision) (catalog.ManagementResult, error), after ...func()) fiber.Handler {
	return func(c fiber.Ctx) error {
		var input T
		limit := 16384
		switch action {
		case "game.edit", "game.create", "game.asset_presentation":
			limit = 320 << 10
		case "game.overview.editorial", "collection.create", "collection.edit", "event.create", "event.edit":
			limit = 64 << 10
		}
		if err := boundedJSON(c, &input, limit); err != nil {
			return err
		}
		id := c.Params("id")
		if id != "" && !catalog.ValidPublicID(id) {
			return fiber.ErrBadRequest
		}
		actor := Current(c)
		result, err := o.Catalog.Manage(c.Context(), receipt(c, action), func(ctx context.Context, s *catalog.Service, q *dbgen.Queries) (catalog.ManagementResult, error) {
			return fn(ctx, s, q, id, input, catalog.PublicationDecision{Actor: actor.ID.String()})
		})
		if err != nil {
			return failure(err)
		}
		for _, committed := range after {
			committed()
		}
		return c.JSON(result)
	}
}

func readOperation[T any](fn func(context.Context, string) (T, error)) fiber.Handler {
	return func(c fiber.Ctx) error {
		id := c.Params("id")
		if !catalog.ValidPublicID(id) {
			return fiber.ErrBadRequest
		}
		result, err := fn(c.Context(), id)
		if err != nil {
			return failure(err)
		}
		return c.JSON(result)
	}
}

func search(c fiber.Ctx, allowed ...string) (url.Values, error) {
	raw := string(c.Request().URI().QueryString())
	if len(raw) > 1024 {
		return nil, fiber.ErrBadRequest
	}
	values, err := url.ParseQuery(raw)
	if err != nil {
		return nil, fiber.ErrBadRequest
	}
	for k, v := range values {
		if !slices.Contains(allowed, k) || len(v) != 1 || len(v[0]) > 400 {
			return nil, fiber.ErrBadRequest
		}
	}
	if !catalog.ManagementSearch(values.Get("q")) {
		return nil, fiber.ErrBadRequest
	}
	if after := values.Get("after"); after != "" && !catalog.ValidPublicID(after) {
		return nil, fiber.ErrBadRequest
	}
	if state := values.Get("status"); state != "" && !slices.Contains([]string{"draft", "published", "archived"}, state) {
		return nil, fiber.ErrBadRequest
	}
	return values, nil
}

const pageSize = 30

func page[T any](c fiber.Ctx, rows []T, err error, limit int, id func(T) string) error {
	if err != nil {
		return failure(err)
	}
	next := ""
	if len(rows) > limit {
		rows = rows[:limit]
		next = id(rows[len(rows)-1])
	}
	return c.JSON(fiber.Map{"items": rows, "next": next})
}

func (o *Operations) ready(ctx context.Context) bool {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	ready, err := dbgen.New(o.Pool).ManagementSchemaReady(ctx)
	return err == nil && ready
}

func (o *Operations) register(app *fiber.App) {
	o.assetSlots = make(chan struct{}, 2)
	g := app.Group("/internal/v1/ops")
	g.Get("/overview", o.overview)
	g.Get("/catalog/owner", o.candidateOwner)
	o.contentCache(g)
	g.Post("/content/markdown", o.renderMarkdown)
	g.Get("/receipts/:request", func(c fiber.Ctx) error {
		raw := c.Params("request")
		id, err := uuid.Parse(raw)
		if err != nil || id.String() != raw || id == uuid.Nil() {
			return fiber.ErrBadRequest
		}
		row, err := dbgen.New(o.Pool).ManagementReceipt(c.Context(), dbgen.ManagementReceiptParams{RequestID: id, ActorID: *Current(c).ID})
		if err != nil {
			return failure(err)
		}
		return c.JSON(row)
	})
	o.sites(g)
	o.gameEvents(g)
	o.games(g)
	o.publications(g)
	o.tickets(g)
	o.homepageEditorial(g)
	o.gameOverviewEditorial(g)
	o.gameAssets(g)
	o.sourceStatus(g, "sites")
	o.sourceStatus(g, "games")
	o.collectionRoutes(g)
}

func (o *Operations) overview(c fiber.Ctx) error {
	q := dbgen.New(o.Pool)
	counts, err := q.ManagementOverviewCounts(c.Context())
	if err != nil {
		return failure(err)
	}
	return c.JSON(fiber.Map{"site_assets": o.Assets != nil, "counts": counts})
}

func validAppID(s string) bool {
	n, err := strconv.ParseUint(s, 10, 32)
	return err == nil && n != 0 && strconv.FormatUint(n, 10) == s
}
