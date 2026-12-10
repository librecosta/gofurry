package catalog

import (
	"context"
	"errors"
	"regexp"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const gameAssetPageSize = 32
const gameAssetBatchSize = 64

var (
	assetCode     = regexp.MustCompile("^[a-z][a-z0-9_]{0,63}$")
	assetLocale   = regexp.MustCompile("^[a-z]{2,8}(-[a-zA-Z0-9]{1,8}){0,3}$")
	assetScopeKey = regexp.MustCompile("^[0-9a-f]{64}$")
	assetEgress   = regexp.MustCompile("^[a-z0-9][a-z0-9_-]{0,34}$")
)

func validAssetID(id uuid.UUID) bool { return id[6]>>4 == 7 && id[8]>>6 == 2 }

type GameAssetFilter struct {
	After                                  uuid.UUID
	Platform, Kind, Category, Locale, Role string
}

type GameAssetView struct {
	ID             uuid.UUID          `json:"id"`
	GameSourceID   *uuid.UUID         `json:"game_source_id"`
	PlatformCode   string             `json:"platform_code"`
	ExternalKey    string             `json:"external_key"`
	Kind           string             `json:"kind"`
	Category       string             `json:"category"`
	SourceFamily   string             `json:"source_family"`
	SourceRole     string             `json:"source_role"`
	SourceIdentity string             `json:"source_identity"`
	Locale         string             `json:"locale"`
	StoreCountry   string             `json:"store_country"`
	Name           string             `json:"name,omitempty"`
	OriginalOrder  pgtype.Int4        `json:"original_order"`
	Highlight      pgtype.Bool        `json:"highlight"`
	SelectedAt     pgtype.Timestamptz `json:"selected_at"`
}

type GameAssetSummary struct {
	GameAssetView
	PreviewURL string `json:"preview_url,omitempty"`
}

type GameAssetDetail struct {
	GameAssetView
	Variants []dbgen.GameAssetVariant `json:"variants"`
}

type GameAssetPage struct {
	Items []GameAssetSummary `json:"items"`
	Next  *uuid.UUID         `json:"next,omitempty"`
}

func gameAssetView(a dbgen.GameAsset, selected pgtype.Timestamptz) GameAssetView {
	return GameAssetView{ID: a.ID, GameSourceID: a.GameSourceID, PlatformCode: a.PlatformCode, ExternalKey: a.ExternalKey,
		Kind: a.Kind, Category: a.Category, SourceFamily: a.SourceFamily, SourceRole: a.SourceRole, SourceIdentity: a.SourceIdentity,
		Locale: a.Locale, StoreCountry: a.StoreCountry, Name: a.Name, OriginalOrder: a.OriginalOrder, Highlight: a.Highlight, SelectedAt: selected}
}

func (s *Service) ManagementGameAssets(ctx context.Context, id string, f GameAssetFilter, library bool) (GameAssetPage, error) {
	if !ValidPublicID(id) || f.After != uuid.Nil() && !validAssetID(f.After) ||
		f.Kind != "" && f.Kind != "image" && f.Kind != "video" ||
		f.Platform != "" && (len(f.Platform) > 32 || !assetCode.MatchString(f.Platform)) ||
		f.Category != "" && (len(f.Category) > 48 || !assetCode.MatchString(f.Category)) ||
		f.Locale != "" && !assetLocale.MatchString(f.Locale) || f.Role != "" && !assetCode.MatchString(f.Role) {
		return GameAssetPage{}, ErrInvalid
	}
	return readManagementSnapshot(ctx, s, func(ctx context.Context, q *dbgen.Queries) (out GameAssetPage, err error) {
		g, err := q.ManagementGame(ctx, id)
		if err != nil {
			return out, err
		}
		rows, err := q.ListGameAssets(ctx, dbgen.ListGameAssetsParams{GameID: g.ID, AfterID: f.After,
			LibraryOnly: library, Platform: f.Platform, Kind: f.Kind, Category: f.Category, Locale: f.Locale, SourceRole: f.Role, TakeRows: gameAssetPageSize + 1})
		if err != nil {
			return out, err
		}
		if len(rows) > gameAssetPageSize {
			rows = rows[:gameAssetPageSize]
			out.Next = &rows[len(rows)-1].GameAsset.ID
		}
		out.Items = make([]GameAssetSummary, 0, len(rows))
		for _, row := range rows {
			out.Items = append(out.Items, GameAssetSummary{gameAssetView(row.GameAsset, row.SelectedAt), s.projectAssetImage(row.PreviewUrl)})
		}
		return out, nil
	})
}

func (s *Service) ManagementGameAsset(ctx context.Context, id string, asset uuid.UUID) (GameAssetDetail, error) {
	if !ValidPublicID(id) || !validAssetID(asset) {
		return GameAssetDetail{}, ErrInvalid
	}
	return readManagementSnapshot(ctx, s, func(ctx context.Context, q *dbgen.Queries) (out GameAssetDetail, err error) {
		g, err := q.ManagementGame(ctx, id)
		if err != nil {
			return out, err
		}
		row, err := q.ReadGameAsset(ctx, dbgen.ReadGameAssetParams{GameID: g.ID, AssetID: asset})
		if err != nil {
			return out, err
		}
		out.GameAssetView = gameAssetView(row.GameAsset, row.SelectedAt)
		out.Variants, err = q.ListGameAssetVariants(ctx, asset)
		for i := range out.Variants {
			variant := &out.Variants[i]
			if variant.ObjectKey.Valid {
				variant.Url = s.assets.GameImageURL(variant.ObjectKey.String)
			}
		}
		return out, err
	})
}

type GameAssetLibraryEdit struct {
	Revision int64       `json:"revision"`
	Add      []uuid.UUID `json:"add"`
	Remove   []uuid.UUID `json:"remove"`
}

func (s *Service) EditGameAssetLibrary(ctx context.Context, id string, in GameAssetLibraryEdit) (ManagementResult, error) {
	if s.management == nil {
		return ManagementResult{}, ErrGamePublicationIdentity
	}
	n := len(in.Add) + len(in.Remove)
	if n == 0 || n > gameAssetBatchSize {
		return ManagementResult{}, ErrInvalid
	}
	seen := make(map[uuid.UUID]bool, n)
	for _, batch := range [][]uuid.UUID{in.Add, in.Remove} {
		for _, id := range batch {
			if !validAssetID(id) || seen[id] {
				return ManagementResult{}, ErrInvalid
			}
			seen[id] = true
		}
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		g, err := q.LockGamePublicID(ctx, id)
		if err != nil {
			return ManagementResult{}, err
		}
		if err = editable(in.Revision, g.Revision, g.Status); err != nil {
			return ManagementResult{}, err
		}
		var changed int64
		for _, id := range in.Add {
			asset, err := q.LockSelectableGameAsset(ctx, dbgen.LockSelectableGameAssetParams{GameID: g.ID, AssetID: id})
			if errors.Is(err, pgx.ErrNoRows) {
				return ManagementResult{}, ErrInvalid
			}
			if err != nil {
				return ManagementResult{}, err
			}
			if asset.SourceCandidate {
				id, err = adoptGameAsset(ctx, q, id)
				if err != nil {
					return ManagementResult{}, err
				}
			}
			n, err := q.AddGameAssetLibrary(ctx, dbgen.AddGameAssetLibraryParams{GameID: g.ID, AssetID: id, SelectedBy: &s.management.ActorID, SelectionOrigin: "operator"})
			if err != nil {
				return ManagementResult{}, err
			}
			changed += n
		}
		for _, id := range in.Remove {
			n, err := q.RemoveGameAssetLibrary(ctx, dbgen.RemoveGameAssetLibraryParams{GameID: g.ID, AssetID: id})
			if err != nil {
				return ManagementResult{}, err
			}
			if n > 0 {
				if err := q.RemoveUnusedGameAsset(ctx, id); err != nil {
					return ManagementResult{}, err
				}
			}
			changed += n
		}
		return finishGameAssetEdit(ctx, q, g, changed)
	})
}

func adoptGameAsset(ctx context.Context, q *dbgen.Queries, source uuid.UUID) (uuid.UUID, error) {
	id, err := q.FindAdoptedGameAsset(ctx, source)
	if !errors.Is(err, pgx.ErrNoRows) {
		return id, err
	}
	id, err = q.CopyGameAsset(ctx, source)
	if err != nil {
		return uuid.Nil(), err
	}
	return id, q.CopyGameAssetVariants(ctx, dbgen.CopyGameAssetVariantsParams{NewAsset: id, SourceAsset: source})
}

func finishGameAssetEdit(ctx context.Context, q *dbgen.Queries, g dbgen.Game, changed int64) (ManagementResult, error) {
	var err error
	if changed != 0 {
		g, err = q.UpdateGameDraft(ctx, dbgen.UpdateGameDraftParams{GameID: g.ID, EditSlug: gameEditSlug(g)})
	}
	n := int(changed)
	return ManagementResult{Target: g.PublicID, Revision: g.Revision, Affected: &n}, err
}
