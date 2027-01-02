package management

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net/url"
	"slices"
	"strconv"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/collection"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

type publication struct {
	Action        string `json:"action"`
	Reason        string `json:"reason"`
	Revision      int64  `json:"revision"`
	ContentRating string `json:"content_rating"`
}
type gameVisibility struct {
	Revision int64  `json:"revision"`
	Reason   string `json:"reason"`
}

type revisionOnly struct {
	Revision int64 `json:"revision"`
}

type policy struct {
	Rating   string `json:"rating"`
	Reason   string `json:"reason"`
	Revision int64  `json:"revision"`
}
type sources struct {
	Sources  []catalog.Source `json:"sources"`
	Reason   string           `json:"reason"`
	Revision int64            `json:"revision"`
}
type feature struct {
	Slot     string `json:"slot"`
	PublicID string `json:"public_id"`
	Revision int64  `json:"revision"`
}
type featureChange struct {
	PublicID string `json:"public_id"`
	Revision int64  `json:"revision"`
}

// Only the two operator lists opt into counting. Keep cursor searches cheap.
func numberedCatalog[T any](c fiber.Ctx, pool *pgxpool.Pool, v url.Values, count func(*dbgen.Queries) (int64, error), read func(*dbgen.Queries, int64) ([]T, error)) error {
	n, err := strconv.ParseUint(v.Get("page"), 10, 32)
	if err != nil || n == 0 || v.Has("after") || v.Has("limit") {
		return fiber.ErrBadRequest
	}
	pageNumber := int64(n)
	var total int64
	var items []T
	// Count and contents must see the same publication state, even during bulk edits.
	err = pgx.BeginTxFunc(c.Context(), pool, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		size, err := count(q)
		if err != nil {
			return err
		}
		total = size
		pageNumber = min(pageNumber, max(1, (total+pageSize-1)/pageSize))
		items, err = read(q, (pageNumber-1)*pageSize)
		return err
	})
	if err != nil {
		return failure(err)
	}
	return c.JSON(fiber.Map{"items": items, "page": pageNumber, "total": total, "page_size": pageSize})
}

func (o *Operations) candidateOwner(c fiber.Ctx) error {
	v, err := search(c, "platform", "url")
	if err != nil {
		return err
	}
	address := v.Get("url")
	var id string
	switch platform := v.Get("platform"); platform {
	case "site":
		owners, err := o.Catalog.ManagementSiteAddressOwners(c.Context(), address)
		if err != nil {
			return failure(err)
		}
		for _, owner := range owners {
			if owner.Current {
				id = owner.PublicID
				break
			}
		}
	case "steam", "itch_io", "other":
		src, err := catalog.NormalizeGameSource(catalog.Source{PlatformCode: platform, SourceURL: address})
		if err != nil {
			return failure(err)
		}
		id, err = dbgen.New(o.Pool).ManagementDistributionOwner(c.Context(), dbgen.ManagementDistributionOwnerParams{Platform: platform, Address: src.SourceURL, ExternalID: src.ExternalKey})
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return failure(err)
		}
	default:
		return fiber.ErrBadRequest
	}
	return c.JSON(fiber.Map{"public_id": id})
}

func (o *Operations) sites(g fiber.Router) {
	g.Get("/sites", func(c fiber.Ctx) error {
		v, err := search(c, "page", "q", "status", "after", "rating", "uncategorized", "limit", "operating_status")
		if err != nil {
			return err
		}
		rating, uncategorized := v.Get("rating"), v.Get("uncategorized")
		switch rating {
		case "", "unreviewed", "sfw", "nsfw":
		default:
			return fiber.ErrBadRequest
		}
		if uncategorized != "" && uncategorized != "true" {
			return fiber.ErrBadRequest
		}
		operating := v.Get("operating_status")
		if operating != "" && !catalog.SiteOperatingStatus(operating) {
			return fiber.ErrBadRequest
		}
		limit := pageSize
		if v.Has("limit") {
			limit, err = strconv.Atoi(v.Get("limit"))
			if err != nil || limit < 1 || limit > pageSize {
				return fiber.ErrBadRequest
			}
		}
		args := dbgen.ManagementSitesParams{AfterID: v.Get("after"), Keyword: v.Get("q"), State: v.Get("status"), Rating: rating, Uncategorized: uncategorized == "true", TakeRows: int32(limit + 1), OperatingStatus: operating}
		if v.Has("page") {
			return numberedCatalog(c, o.Pool, v, func(q *dbgen.Queries) (int64, error) {
				return q.ManagementSitesCount(c.Context(), dbgen.ManagementSitesCountParams{State: args.State, Rating: args.Rating, OperatingStatus: args.OperatingStatus, Uncategorized: args.Uncategorized, Keyword: args.Keyword})
			}, func(q *dbgen.Queries, offset int64) ([]dbgen.ManagementSitesRow, error) {
				args.TakeRows, args.SkipRows = pageSize, offset
				return q.ManagementSites(c.Context(), args)
			})
		}
		rows, err := dbgen.New(o.Pool).ManagementSites(c.Context(), args)
		return page(c, rows, err, limit, func(row dbgen.ManagementSitesRow) string { return row.PublicID })
	})
	g.Get("/sites/taxonomy", func(c fiber.Ctx) error {
		return c.JSON(fiber.Map{"categories": catalog.NavigationCategories(), "tags": catalog.NavigationTags(), "assets_enabled": o.Assets != nil})
	})
	const features = "/sites/features"
	g.Get(features, func(c fiber.Ctx) error {
		result, err := o.Catalog.ManagementSiteFeatures(c.Context())
		if err != nil {
			return failure(err)
		}
		return c.JSON(result)
	})
	g.Put(features, editOnly, writeOperation(o, "site.feature", func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, _ string, in catalog.SiteFeaturesEdit, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
		return s.SaveSiteFeatures(ctx, in)
	}))
	g.Get("/sites/:id", readOperation(o.site))
	save := func(ctx context.Context, s *catalog.Service, q *dbgen.Queries, id string, in catalog.SiteManagementEdit, d catalog.PublicationDecision) (catalog.ManagementResult, error) {
		result, err := s.SaveManagementSite(ctx, id, in, d.Actor)
		if err == nil && o.Harvest != nil && result.CollectSite {
			err = q.EnqueueHarvestFirstCollection(ctx, dbgen.EnqueueHarvestFirstCollectionParams{Provider: "web", PublicID: result.Target})
		}
		return result, err
	}
	g.Post("/sites/bulk", editOnly, writeOperation(o, "site.bulk", func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, _ string, in catalog.BulkSiteEdit, d catalog.PublicationDecision) (catalog.ManagementResult, error) {
		return s.BulkEditSites(ctx, in, d.Actor)
	}))
	g.Delete("/sites/:id/logo", editOnly, writeOperation(o, "site.logo.clear", func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, id string, in revisionOnly, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
		next, err := s.SetSiteAsset(ctx, id, in.Revision, storage.SiteLogo, "")
		return catalog.ManagementResult{Target: id, Revision: next}, err
	}))

	g.Post("/sites", editOnly, writeOperation(o, "site.create", save, o.wakeFirstCollection))
	g.Patch("/sites/:id", editOnly, writeOperation(o, "site.edit", save, o.wakeFirstCollection))
	for _, action := range []string{"publish", "archive", "restore", "restore_draft", "unpublish"} {
		g.Post("/sites/:id/"+action, editOnly, writeOperation(o, "site."+action, func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, id string, in publication, d catalog.PublicationDecision) (catalog.ManagementResult, error) {
			row, err := s.ChangeSitePublication(ctx, id, in.Revision, action, in.ContentRating, d)
			return catalog.ManagementResult{Target: row.PublicID, Revision: row.Revision}, err
		}, o.wakeFirstCollection))
	}
	g.Post("/sites/:id/policy", editOnly, writeOperation(o, "site.policy", func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, id string, in policy, d catalog.PublicationDecision) (catalog.ManagementResult, error) {
		row, err := s.ReviewSiteNavigation(ctx, id, in.Revision, catalog.NavigationEdit{Rating: in.Rating, Actor: d.Actor, Reason: "System: Site content rating updated by operator", KeepTaxonomy: true})
		return catalog.ManagementResult{Target: row.PublicID, Revision: row.Revision}, err
	}))
	g.Post("/sites/:id/assets/:kind", editOnly, o.asset)
}

type siteDetail struct {
	Prefill *editorialPrefill `json:"prefill,omitempty"`
	catalog.SiteManagement
	Yearbooks []int32 `json:"yearbooks"`
}

func (o *Operations) site(ctx context.Context, id string) (siteDetail, error) {
	record, err := o.Catalog.ManagementSite(ctx, id)
	detail := siteDetail{SiteManagement: record, Yearbooks: []int32{}}
	if err != nil {
		return detail, err
	}
	q := dbgen.New(o.Pool)
	detail.Yearbooks, err = q.ManagementSiteYearbooks(ctx, id)
	if err != nil {
		return detail, err
	}
	html, err := q.ManagementSiteHTML(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return detail, nil
	}
	if err != nil {
		return detail, err
	}
	candidate := editorialPrefill{SourceKey: html.SourceKey, ObservedAt: html.ObservedAt.Time, Texts: []prefillText{}, Sections: []string{"html"}}
	candidate.readHTML(html.Data)
	detail.Prefill = &candidate
	return detail, nil
}

func (o *Operations) asset(c fiber.Ctx) error {
	id, kind := c.Params("id"), storage.SiteAssetKind(c.Params("kind"))
	values, err := search(c, "revision")
	if err != nil {
		return err
	}
	rev, err := strconv.ParseInt(values.Get("revision"), 10, 64)
	if !catalog.ValidPublicID(id) || err != nil || rev < 1 {
		return fiber.ErrBadRequest
	}
	const mime = "image/webp"
	var limit int
	switch kind {
	case storage.SiteLogo:
		limit = 1 << 20
	case storage.SiteCover:
		limit = 4 << 20
	default:
		return fiber.ErrBadRequest
	}
	if c.Get("Content-Type") != mime {
		return fiber.ErrUnsupportedMediaType
	}
	if o.Assets == nil {
		return fiber.ErrServiceUnavailable
	}
	if c.Request().Header.ContentLength() > limit {
		return fiber.ErrRequestEntityTooLarge
	}
	select {
	case o.assetSlots <- struct{}{}:
		defer func() { <-o.assetSlots }()
	default:
		return fiber.ErrTooManyRequests
	}
	site, err := o.Catalog.ManagementSite(c.Context(), id)
	if err != nil {
		return failure(err)
	}
	if site.Revision != rev {
		return fiber.ErrConflict
	}
	var reader io.Reader = bytes.NewReader(c.Body())
	if c.Request().IsBodyStream() {
		reader = c.Request().BodyStream()
	}
	asset, err := o.Assets.ImportSiteAsset(c.Context(), kind, reader, false)
	if errors.Is(err, storage.ErrSiteAsset) {
		return fiber.ErrBadRequest
	}
	if err != nil {
		return failure(err)
	}
	result, err := o.Catalog.Manage(c.Context(), receipt(c, "site.asset."+string(kind)), func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries) (catalog.ManagementResult, error) {
		next, err := s.SetSiteAsset(ctx, id, rev, kind, asset.Key)
		return catalog.ManagementResult{Target: id, Revision: next}, err
	})
	if err != nil {
		return failure(err)
	}
	return c.JSON(result)
}

func (o *Operations) features(g fiber.Router, path, action string) {
	g.Patch(path, editOnly, func(c fiber.Ctx) error {
		var in featureChange
		if err := body(c, &in); err != nil {
			return err
		}
		slot := c.Params("slot")
		audit := receipt(c, action)
		result, err := o.Catalog.Manage(c.Context(), audit, func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries) (catalog.ManagementResult, error) {
			rev, err := s.SetGameChannelFeature(ctx, slot, in.PublicID, in.Revision)
			return catalog.ManagementResult{Target: slot, Revision: rev}, err
		})
		if err != nil {
			return failure(err)
		}
		return c.JSON(result)
	})
}

func (o *Operations) games(g fiber.Router) {
	g.Get("/games", func(c fiber.Ctx) error {
		v, err := search(c, "page", "q", "status", "after", "platform")
		if err != nil {
			return err
		}
		args := dbgen.ManagementGamesParams{AfterID: v.Get("after"), Keyword: v.Get("q"), State: v.Get("status"), Platform: v.Get("platform"), TakeRows: pageSize + 1}
		if v.Has("page") {
			return numberedCatalog(c, o.Pool, v, func(q *dbgen.Queries) (int64, error) {
				return q.ManagementGamesCount(c.Context(), dbgen.ManagementGamesCountParams{State: args.State, Platform: args.Platform, Keyword: args.Keyword})
			}, func(q *dbgen.Queries, offset int64) ([]dbgen.ManagementGamesRow, error) {
				args.TakeRows, args.SkipRows = pageSize, offset
				return q.ManagementGames(c.Context(), args)
			})
		}
		rows, err := dbgen.New(o.Pool).ManagementGames(c.Context(), args)
		return page(c, rows, err, pageSize, func(row dbgen.ManagementGamesRow) string { return row.PublicID })
	})
	o.collections(g)
	o.gameShowcase(g)
	g.Get("/games/features", func(c fiber.Ctx) error {
		rows, err := o.Catalog.GameChannelFeatures(c.Context())
		if err != nil {
			return failure(err)
		}
		return c.JSON(rows)
	})
	o.features(g, "/games/features/:slot", "game.feature")
	g.Get("/games/taxonomy", func(c fiber.Ctx) error {
		if _, err := search(c); err != nil {
			return err
		}
		result, err := catalog.GameTaxonomy(c.Context(), dbgen.New(o.Pool))
		if err != nil {
			return failure(err)
		}
		return c.JSON(result)
	})
	g.Get("/games/:id", readOperation(o.Catalog.ManagementGame))
	save := func(ctx context.Context, s *catalog.Service, q *dbgen.Queries, id string, in catalog.GameManagementEdit, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
		if id == "" {
			if in.SteamAppID != "" {
				return collection.CreateSteamDraft(ctx, s, q, in)
			}
			for _, proposed := range in.Sources {
				if proposed.PlatformCode != "steam" {
					continue
				}
				source, err := catalog.NormalizeGameSource(proposed)
				if err != nil {
					return catalog.ManagementResult{}, err
				}
				existing, err := q.ExistingSteamGame(ctx, source.ExternalKey)
				if err == nil {
					return catalog.ManagementResult{}, collection.SteamGameExists(existing)
				}
				if !errors.Is(err, pgx.ErrNoRows) {
					return catalog.ManagementResult{}, err
				}
			}
		}
		return s.SaveManagementGame(ctx, id, in)
	}
	g.Post("/games", editOnly, writeOperation(o, "game.create", func(ctx context.Context, s *catalog.Service, q *dbgen.Queries, id string, in catalog.GameManagementEdit, d catalog.PublicationDecision) (catalog.ManagementResult, error) {
		result, err := save(ctx, s, q, id, in, d)
		if err == nil && o.Harvest != nil && (in.SteamAppID != "" || slices.ContainsFunc(in.Sources, func(s catalog.Source) bool { return s.PlatformCode == "steam" })) {
			err = q.EnqueueHarvestFirstCollection(ctx, dbgen.EnqueueHarvestFirstCollectionParams{Provider: "steam", PublicID: result.Target})
		}
		return result, err
	}, o.wakeFirstCollection))
	g.Patch("/games/:id", editOnly, writeOperation(o, "game.edit", func(ctx context.Context, s *catalog.Service, q *dbgen.Queries, id string, in catalog.GameManagementEdit, d catalog.PublicationDecision) (catalog.ManagementResult, error) {
		return o.withFirstSteamCollection(ctx, q, id, in.Sources != nil, func() (catalog.ManagementResult, error) {
			return save(ctx, s, q, id, in, d)
		})
	}, o.wakeFirstCollection))
	g.Post("/games/:id/publish", editOnly, writeOperation(o, "game.publish", func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, id string, in catalog.GamePublicationReview, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
		return s.PublishManagementGame(ctx, id, in)
	}))
	g.Post("/games/:id/publish-changes", editOnly, writeOperation(o, "game.publish_changes", func(ctx context.Context, s *catalog.Service, q *dbgen.Queries, id string, in catalog.GamePublicationReview, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
		return o.withFirstSteamCollection(ctx, q, id, true, func() (catalog.ManagementResult, error) {
			return s.PublishManagementGameChanges(ctx, id, in)
		})
	}, o.wakeFirstCollection))
	for _, action := range []string{"archive", "restore", "unpublish"} {
		g.Post("/games/:id/"+action, editOnly, writeOperation(o, "game."+action, func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, id string, in gameVisibility, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
			return s.ChangeManagementGameVisibility(ctx, id, in.Revision, action)
		}))
	}
	g.Post("/games/:id/rating", editOnly, writeOperation(o, "game.rating", func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, id string, in policy, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
		return s.RateManagementGame(ctx, id, in.Revision, in.Rating)
	}))
	g.Post("/games/:id/sources", editOnly, writeOperation(o, "game.sources", func(ctx context.Context, s *catalog.Service, q *dbgen.Queries, id string, in sources, d catalog.PublicationDecision) (catalog.ManagementResult, error) {
		d.Reason = in.Reason
		return o.withFirstSteamCollection(ctx, q, id, true, func() (catalog.ManagementResult, error) {
			return s.CorrectGameSources(ctx, id, in.Revision, in.Sources, d)
		})
	}, o.wakeFirstCollection))
}

func (o *Operations) withFirstSteamCollection(ctx context.Context, q *dbgen.Queries, id string, sourcesMayChange bool, change func() (catalog.ManagementResult, error)) (catalog.ManagementResult, error) {
	if o.Harvest == nil || !sourcesMayChange {
		return change()
	}
	before, err := q.HarvestFirstSteamSources(ctx, id)
	if err != nil {
		return catalog.ManagementResult{}, err
	}
	result, err := change()
	if err != nil {
		return result, err
	}
	after, err := q.HarvestFirstSteamSources(ctx, id)
	if err == nil && slices.ContainsFunc(after, func(key string) bool { return !slices.Contains(before, key) }) {
		err = q.EnqueueHarvestFirstCollection(ctx, dbgen.EnqueueHarvestFirstCollectionParams{Provider: "steam", PublicID: id})
	}
	return result, err
}

func (o *Operations) collections(g fiber.Router) {
	const base = "/games/collections"
	g.Get(base, func(c fiber.Ctx) error {
		v, err := search(c, "q", "status", "after")
		if err != nil {
			return err
		}
		rows, err := dbgen.New(o.Pool).ManagementCollections(c.Context(), dbgen.ManagementCollectionsParams{AfterID: v.Get("after"), Keyword: v.Get("q"), State: v.Get("status"), TakeRows: pageSize + 1})
		return page(c, rows, err, pageSize, func(row dbgen.ManagementCollectionsRow) string { return row.PublicID })
	})
	g.Post(base+"/preview", func(c fiber.Ctx) error {
		var in catalog.CollectionConfiguration
		if err := boundedJSON(c, &in, 64<<10); err != nil {
			return err
		}
		return o.collectionMembers(c, "", in)
	})
	g.Get(base+"/:id/members", func(c fiber.Ctx) error {
		id := c.Params("id")
		if !catalog.ValidPublicID(id) {
			return fiber.ErrBadRequest
		}
		return o.collectionMembers(c, id, catalog.CollectionConfiguration{})
	})
	g.Get(base+"/:id", readOperation(o.Catalog.ManagementCollectionComposition))
	save := func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, id string, in catalog.CollectionCompositionEdit, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
		return s.SaveCollectionComposition(ctx, id, in)
	}
	g.Post(base, editOnly, writeOperation(o, "collection.create", save))
	g.Patch(base+"/:id", editOnly, writeOperation(o, "collection.edit", save))
	for _, action := range []string{"publish", "archive", "restore"} {
		g.Post(base+"/:id/"+action, editOnly, writeOperation(o, "collection."+action, func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries, id string, in publication, _ catalog.PublicationDecision) (catalog.ManagementResult, error) {
			status := catalog.Published
			if action == "archive" {
				status = catalog.Archived
			}
			return s.SetManagementCollectionStatus(ctx, id, in.Revision, status)
		}))
	}
}

func (o *Operations) collectionMembers(c fiber.Ctx, id string, in catalog.CollectionConfiguration) error {
	v, err := search(c, "q", "source", "after")
	if err != nil {
		return err
	}
	out, err := o.Catalog.ManagementCollectionMembers(c.Context(), id, in, catalog.CollectionMemberCriteria{
		Keyword: v.Get("q"), Source: v.Get("source"), After: v.Get("after"),
	})
	if err != nil {
		return failure(err)
	}
	return c.JSON(out)
}
