package catalog

import (
	"context"
	"crypto/sha256"
	"fmt"
	"net/url"
	"path"
	"strings"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

type EditorialGameAsset struct {
	Revision  int64  `json:"revision"`
	ObjectKey string `json:"object_key,omitempty"`
	VideoURL  string `json:"video_url,omitempty"`
	Name      string `json:"name,omitempty"`
}

func editorialVideo(raw string) (string, string) {
	link := SteamRichLink(raw)
	if link == "" {
		return "", ""
	}
	parsed, _ := url.Parse(link)
	switch strings.ToLower(path.Ext(parsed.Path)) {
	case ".mp4":
		return link, "mp4_max"
	case ".webm":
		return link, "webm_max"
	case ".m3u8":
		return link, "hls_h264"
	case ".mpd":
		return link, "dash_h264"
	default:
		return link, "watch"
	}
}

func (s *Service) AddEditorialGameAsset(ctx context.Context, id string, in EditorialGameAsset) (ManagementResult, error) {
	if s.management == nil {
		return ManagementResult{}, ErrGamePublicationIdentity
	}
	if (in.ObjectKey == "") == (in.VideoURL == "") || len(in.Name) > 256 || strings.ContainsFunc(in.Name, unsafeMediaRune) {
		return ManagementResult{}, ErrInvalid
	}
	kind, identity, key, link := "image", in.ObjectKey, "full", ""
	if in.ObjectKey != "" && !storage.ValidGameImageKey(in.ObjectKey) {
		return ManagementResult{}, ErrInvalid
	}
	if in.VideoURL != "" {
		link, key = editorialVideo(in.VideoURL)
		if link == "" {
			return ManagementResult{}, ErrInvalid
		}
		kind = "video"
		identity = fmt.Sprintf("%x", sha256.Sum256([]byte(link)))
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		g, err := q.LockGamePublicID(ctx, id)
		if err != nil {
			return ManagementResult{}, err
		}
		if err = editable(in.Revision, g.Revision, g.Status); err != nil {
			return ManagementResult{}, err
		}
		variant := dbgen.CreateEditorialAssetVariantParams{VariantKey: key, Url: link, SourceAssetID: identity}
		if kind == "image" {
			if s.assets == nil {
				return ManagementResult{}, ErrUnavailable
			}
			row, err := q.LockGameImage(ctx, in.ObjectKey)
			if err != nil {
				return ManagementResult{}, err
			}
			if !row.Ready || row.DeletionPending {
				return ManagementResult{}, ErrConflict
			}
			variant.ObjectKey = pgtype.Text{String: in.ObjectKey, Valid: true}
			variant.Format = pgtype.Text{String: "webp", Valid: true}
			variant.Width = pgtype.Int4{Int32: row.Width, Valid: true}
			variant.Height = pgtype.Int4{Int32: row.Height, Valid: true}
		}
		asset, err := q.CreateEditorialGameAsset(ctx, dbgen.CreateEditorialGameAssetParams{GameID: g.ID, Kind: kind, SourceIdentity: identity})
		if err != nil {
			return ManagementResult{}, err
		}
		version, err := q.CreateEditorialAssetVersion(ctx, dbgen.CreateEditorialAssetVersionParams{GameID: g.ID, AssetID: asset, Name: strings.TrimSpace(in.Name)})
		if err != nil {
			return ManagementResult{}, err
		}
		variant.VersionID = version
		if err = q.CreateEditorialAssetVariant(ctx, variant); err != nil {
			return ManagementResult{}, err
		}
		changed, err := q.AddGameAssetLibrary(ctx, dbgen.AddGameAssetLibraryParams{GameID: g.ID, VersionID: version, SelectedBy: &s.management.ActorID, SelectionOrigin: "operator"})
		if err != nil {
			return ManagementResult{}, err
		}
		return finishGameAssetEdit(ctx, q, g, changed)
	})
}
