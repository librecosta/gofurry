package management

import (
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type sourceIngestStatus struct {
	Provider     string     `json:"provider"`
	SourceKey    string     `json:"source_key"`
	State        string     `json:"state"`
	LastObserved *time.Time `json:"last_observed_at,omitempty"`
}

func (o *Operations) sourceStatus(g fiber.Router, entity string) {
	g.Get("/"+entity+"/:id/source-status", func(c fiber.Ctx) error {
		id := c.Params("id")
		if !catalog.ValidPublicID(id) {
			return fiber.ErrBadRequest
		}
		ctx := c.Context()
		q := dbgen.New(o.Pool)
		items := make([]sourceIngestStatus, 0)
		provider := "steam"
		if entity == "games" {
			game, err := q.ManagementGame(ctx, id)
			if err != nil {
				return failure(err)
			}
			sources, err := q.ManagementGameSources(ctx, game.ID)
			if err != nil {
				return failure(err)
			}
			for _, source := range sources {
				if source.PlatformCode != "steam" {
					continue
				}
				state := "awaiting_result"
				if !source.Active || game.Status == catalog.Archived {
					state = "inactive"
				}
				items = append(items, sourceIngestStatus{Provider: provider, SourceKey: source.ExternalKey, State: state})
			}
		} else {
			provider = "web"
			site, err := q.FindYearbookSite(ctx, id)
			if err != nil {
				return failure(err)
			}
			addresses, err := q.ManagementSiteAddresses(ctx, site.ID)
			if err != nil {
				return failure(err)
			}
			state := "awaiting_result"
			if site.Status == catalog.Archived {
				state = "inactive"
			}
			seen := map[string]bool{}
			for _, address := range addresses {
				origin, err := catalog.HarvestOrigin(address.Url)
				if err == nil && !seen[origin] {
					items = append(items, sourceIngestStatus{Provider: provider, SourceKey: origin, State: state})
					seen[origin] = true
				}
			}
		}
		if len(items) == 0 {
			return c.JSON(fiber.Map{"items": items})
		}
		keys := make([]string, 0, len(items))
		for _, item := range items {
			keys = append(keys, item.SourceKey)
		}
		rows, err := q.HarvestSourceStatus(ctx, dbgen.HarvestSourceStatusParams{Provider: provider, SourceKeys: keys})
		if err != nil {
			return failure(err)
		}
		observations := make(map[string]time.Time, len(rows))
		for _, row := range rows {
			if row.ObservedAt.Valid {
				observations[row.SourceKey] = row.ObservedAt.Time
			}
		}
		for i := range items {
			if observed, ok := observations[items[i].SourceKey]; ok && items[i].State != "inactive" {
				items[i].State, items[i].LastObserved = "observed", &observed
			}
		}
		return c.JSON(fiber.Map{"items": items})
	})
}
