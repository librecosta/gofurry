package management

import (
	"context"
	"errors"
	"net/url"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type sourceIngestStatus struct {
	Provider     string                `json:"provider"`
	SourceKey    string                `json:"source_key"`
	State        string                `json:"state"`
	Sections     []sourceIngestSection `json:"sections,omitempty"`
	LastObserved *time.Time            `json:"last_observed_at,omitempty"`
}

type sourceIngestSection struct {
	Name       string    `json:"name"`
	ObservedAt time.Time `json:"observed_at"`
}

func webHost(origin string) string {
	u, err := url.Parse(origin)
	if err != nil {
		return ""
	}
	return u.Hostname()
}

func (o *Operations) sourceStatus(g fiber.Router, entity string) {
	g.Get("/"+entity+"/:id/source-status", func(c fiber.Ctx) error {
		id := c.Params("id")
		if !catalog.ValidPublicID(id) {
			return fiber.ErrBadRequest
		}
		ctx := c.Context()
		q := dbgen.New(o.Pool)
		items, err := o.collectionSources(ctx, entity, id)
		if err != nil {
			return failure(err)
		}
		provider := "steam"
		if entity == "sites" {
			provider = "web"
		}
		if len(items) == 0 {
			return c.JSON(fiber.Map{"items": items})
		}
		reply := fiber.Map{"items": items}
		sync, err := q.GetHarvestV2ResultSync(ctx, provider)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return failure(err)
		}
		if sync.Provider != "" {
			progress := fiber.Map{"position": sync.Position, "member_version": sync.MemberVersion, "history_target": sync.HistoryTarget,
				"checkpoint_at": sync.UpdatedAt.Time, "snapshot_rows": sync.SnapshotRows, "snapshot_position": sync.SnapshotPosition,
				"snapshot_active": sync.Cursor == "", "last_reset": sync.LastReset}
			if sync.SnapshotStartedAt.Valid {
				progress["snapshot_started_at"] = sync.SnapshotStartedAt.Time
			}
			if sync.LastResetAt.Valid {
				progress["last_reset_at"] = sync.LastResetAt.Time
			}
			if o.Harvest != nil {
				progress["live"] = o.Harvest.ResultProgress(provider)
			}
			gap, gapErr := q.LatestHarvestV2ResultGap(ctx, provider)
			if gapErr == nil {
				progress["last_gap"] = gap
			} else if !errors.Is(gapErr, pgx.ErrNoRows) {
				return failure(gapErr)
			}
			reply["consumer"] = progress
		}
		if sync.LastSuccessAt.Valid {
			reply["last_sync_at"] = sync.LastSuccessAt.Time
		}
		rejected, err := q.ReadHarvestFirstCollection(ctx, dbgen.ReadHarvestFirstCollectionParams{Provider: provider, PublicID: id})
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return failure(err)
		}
		if rejected.Valid {
			reply["first_collection_rejected"] = true
		} else if err == nil {
			reply["first_collection_pending"] = true
		}
		keys := make([]string, 0, len(items))
		var active []string
		for _, item := range items {
			if provider == "steam" && item.State != "inactive" {
				active = append(active, item.SourceKey)
			}
			keys = append(keys, item.SourceKey)
			if provider == "web" {
				keys = append(keys, webHost(item.SourceKey))
			}
		}
		if c.Query("progress") == "1" && len(active) > 0 && o.Harvest != nil {
			read, cancel := context.WithTimeout(ctx, 3*time.Second)
			progress, err := o.Harvest.SteamProgress(read, active, sync)
			cancel()
			if err != nil {
				reply["progress_unavailable"] = true
			} else {
				reply["collection_progress"] = progress
			}
		}
		rows, err := q.HarvestSourceStatus(ctx, dbgen.HarvestSourceStatusParams{Provider: provider, SourceKeys: keys})
		if err != nil {
			return failure(err)
		}
		for i := range items {
			item := &items[i]
			if item.State == "inactive" {
				continue
			}
			host := ""
			if provider == "web" {
				host = webHost(item.SourceKey)
			}
			for _, row := range rows {
				if !row.ObservedAt.Valid || (row.SourceKey != item.SourceKey && (row.SourceKey != host || (row.Section != "dns" && row.Section != "rdap"))) {
					continue
				}
				observed := row.ObservedAt.Time
				item.Sections = append(item.Sections, sourceIngestSection{Name: row.Section, ObservedAt: observed})
				if item.LastObserved == nil || observed.After(*item.LastObserved) {
					item.State, item.LastObserved = "observed", &observed
				}
			}
		}
		return c.JSON(reply)
	})
}

func (o *Operations) collectionSources(ctx context.Context, entity, id string) ([]sourceIngestStatus, error) {
	q := dbgen.New(o.Pool)
	items := make([]sourceIngestStatus, 0)
	provider := "steam"
	if entity == "games" {
		game, err := q.ManagementGame(ctx, id)
		if err != nil {
			return nil, err
		}
		sources, err := q.ManagementGameSources(ctx, game.ID)
		if err != nil {
			return nil, err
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
			return nil, err
		}
		addresses, err := q.ManagementSiteAddresses(ctx, site.ID)
		if err != nil {
			return nil, err
		}
		state := "awaiting_result"
		collectible, err := q.SiteCollectible(ctx, id)
		if err != nil {
			return nil, err
		}
		if !collectible {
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
	return items, nil
}
