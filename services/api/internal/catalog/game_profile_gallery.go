package catalog

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

const publicGalleryPageSize = 16

type PublicGalleryItem struct {
	Position  int64            `json:"position"`
	Role      string           `json:"role,omitempty"`
	Thumbnail string           `json:"thumbnail_url,omitempty"`
	Full      string           `json:"full_url,omitempty"`
	Movie     *PublicGameMovie `json:"movie,omitempty"`
}

type PublicGameGallery struct {
	Locale     string              `json:"locale"`
	Fallback   bool                `json:"fallback"`
	Cover      *PublicGalleryItem  `json:"cover,omitempty"`
	Portrait   *PublicGalleryItem  `json:"portrait,omitempty"`
	Background *PublicGalleryItem  `json:"background,omitempty"`
	Items      []PublicGalleryItem `json:"items"`
	Next       string              `json:"next,omitempty"`
}

func (s *Service) projectAssetImage(raw string) string {
	if link := s.assets.GameImageURL(raw); link != "" {
		return link
	}
	return publicMediaURL(raw, "")
}

func (s *Service) projectGalleryItem(row dbgen.ListGameAssetPresentationRow) *PublicGalleryItem {
	var urls map[string]string
	if json.Unmarshal(row.Urls, &urls) != nil {
		return nil
	}
	out := PublicGalleryItem{Position: row.Position}
	if row.Kind == "image" {
		out.Role = row.SourceRole
		first := func(keys ...string) string {
			for _, key := range keys {
				if link := s.projectAssetImage(urls[key]); link != "" {
					return link
				}
			}
			return ""
		}
		out.Thumbnail = first(row.VariantKey.String, "thumbnail", "standard", "2x", "full")
		out.Full = first(row.VariantKey.String, "full", "standard", "2x", "thumbnail")
		if row.Slot == "gallery" {
			out.Thumbnail = first("thumbnail", row.VariantKey.String, "standard", "2x", "full")
			out.Full = first("full", "2x", row.VariantKey.String, "standard", "thumbnail")
		}
		if out.Full == "" {
			return nil
		}
		return &out
	}
	if row.Kind != "video" {
		return nil
	}
	if row.PlatformCode == "editorial" {
		movie := &PublicGameMovie{ID: row.SourceIdentity, Name: row.Name}
		for _, key := range []string{"mp4_max", "webm_max", "hls_h264", "dash_h264", "watch"} {
			link, actual := editorialVideo(urls[key])
			if actual != key {
				continue
			}
			switch key {
			case "mp4_max":
				movie.Sources.MP4Max = link
			case "webm_max":
				movie.Sources.WebMMax = link
			case "hls_h264":
				movie.Sources.HLSH264 = link
			case "dash_h264":
				movie.Sources.DASHH264 = link
			case "watch":
				movie.WatchURL = link
			}
		}
		if movie.WatchURL == "" && movie.Sources == (SteamMovieSources{}) {
			return nil
		}
		out.Movie = movie
		return &out
	}
	if row.PlatformCode != "steam" || !publicMediaID(row.SourceIdentity, false) {
		return nil
	}
	name := row.Name
	if len(name) > 256 || !utf8.ValidString(name) || strings.ContainsFunc(name, unsafeMediaRune) {
		name = ""
	}
	thumbnail := publicMediaURL(urls["poster"], "")
	sources := steamGallerySources(urls)
	if name == "" && thumbnail == "" && sources == (SteamMovieSources{}) {
		return nil
	}
	out.Thumbnail = thumbnail
	out.Movie = &PublicGameMovie{ID: row.SourceIdentity, Name: name, Thumbnail: thumbnail, Sources: sources}
	if row.Highlight.Valid {
		out.Movie.Highlight = &row.Highlight.Bool
	}
	return &out
}

func steamGallerySources(urls map[string]string) SteamMovieSources {
	return SteamMovieSources{
		MP4480: publicMediaURL(urls["mp4_480"], ".mp4"), MP4Max: publicMediaURL(urls["mp4_max"], ".mp4"),
		WebM480: publicMediaURL(urls["webm_480"], ".webm"), WebMMax: publicMediaURL(urls["webm_max"], ".webm"),
		HLSH264:  publicMediaURL(urls["hls_h264"], ".m3u8"),
		DASHH264: publicMediaURL(urls["dash_h264"], ".mpd"), DASHAV1: publicMediaURL(urls["dash_av1"], ".mpd"),
	}
}

func (s *Service) readPublicGameGallery(ctx context.Context, q *dbgen.Queries, id, locale string, revision, after int64) (*PublicGameGallery, error) {
	row, err := q.ReadPublicGameAssetPresentation(ctx, dbgen.ReadPublicGameAssetPresentationParams{PublicID: id, Locale: locale})
	if errors.Is(err, pgx.ErrNoRows) && after < 0 {
		return nil, nil
	}
	if err != nil {
		return nil, classify(err)
	}
	if after >= 0 && revision != row.Revision {
		return nil, ErrConflict
	}
	out := &PublicGameGallery{Locale: row.Locale, Fallback: row.Locale != "und" && locale != row.Locale, Items: []PublicGalleryItem{}}
	params := dbgen.ListGameAssetPresentationParams{GameID: row.GameID, Locale: row.Locale, Surface: "published", AfterPosition: after, IncludePreview: true,
		SharedFallback: true, Slot: "gallery", TakeRows: publicGalleryPageSize + 1}
	if after < 0 {
		out.Cover, err = s.decodePublicCover(row.Cover)
		if err != nil {
			return nil, err
		}
		params.IncludeFixedImages = true
		params.TakeRows += 2
	}
	rows, err := q.ListGameAssetPresentation(ctx, params)
	if err != nil {
		return nil, classify(err)
	}
	galleryCount := 0
	var lastPosition int64
	for _, asset := range rows {
		switch asset.Slot {
		case "portrait":
			out.Portrait = s.projectGalleryItem(asset)
			continue
		case "background":
			out.Background = s.projectGalleryItem(asset)
			continue
		}
		if galleryCount == publicGalleryPageSize {
			out.Next = database.PublicCursor(ctx, strconv.FormatInt(row.Revision, 10)+"~"+strconv.FormatInt(lastPosition, 10))
			break
		}
		galleryCount++
		lastPosition = asset.Position
		if item := s.projectGalleryItem(asset); item != nil {
			out.Items = append(out.Items, *item)
		}
	}
	return out, nil
}

func (s *Service) PublicGameGallery(ctx context.Context, id, locale, cursor string) (*PublicGameGallery, error) {
	if !ValidPublicID(id) {
		return nil, ErrNotFound
	}
	cursor, scoped := database.ParsePublicCursor(ctx, cursor)
	version, position, ok := strings.Cut(cursor, "~")
	revision, rerr := strconv.ParseInt(version, 10, 64)
	after, aerr := strconv.ParseInt(position, 10, 64)
	if locale != "en" && locale != "zh" || !scoped || !ok || rerr != nil || aerr != nil || revision < 1 || after < 0 || after > (1<<53)-1 ||
		strconv.FormatInt(revision, 10) != version || strconv.FormatInt(after, 10) != position {
		return nil, ErrInvalid
	}
	if s.pool == nil {
		return nil, ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	tx, q, err := s.channelRead(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	out, err := s.readPublicGameGallery(ctx, q, id, locale, revision, after)
	if err != nil {
		return nil, err
	}
	return out, classify(tx.Commit(ctx))
}

func (s *Service) decodePublicCover(data []byte) (*PublicGalleryItem, error) {
	if len(data) == 0 {
		return nil, nil
	}
	var cover *PublicGalleryItem
	if err := json.Unmarshal(data, &cover); err != nil {
		return nil, ErrUnavailable
	}
	return s.validPublicCover(cover), nil
}

func (s *Service) validPublicCover(cover *PublicGalleryItem) *PublicGalleryItem {
	if cover == nil || cover.Movie != nil || cover.Position != 0 {
		return nil
	}
	cover.Full = s.projectAssetImage(cover.Full)
	cover.Thumbnail = s.projectAssetImage(cover.Thumbnail)
	if cover.Full == "" {
		return nil
	}
	return cover
}
