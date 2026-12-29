package gallery

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	json "encoding/json/v2"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

// Bind the keyset to the owner and filters without echoing the search text.
// The boundary survives moves or deletion of the last item on the page.
type boundary struct {
	ID    uuid.UUID
	Stamp time.Time
	Name  string
	Bytes int64
	Rank  *int64
}

func (u *Uploader) cursor(scope []byte, data string) string {
	mac := hmac.New(sha256.New, u.key)
	mac.Write([]byte("gallery-page.v1."))
	mac.Write(scope)
	mac.Write([]byte(data))
	return data + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func validText(s string, limit int) bool {
	return len(s) <= limit && utf8.ValidString(s) && !strings.ContainsRune(s, 0)
}

// Keep the v1 wire order independent of sqlc parameter numbering. Stats and
// offsets are not cursor scope. Existing signed boundaries remain usable.
func cursorScope(p dbgen.GalleryImagesParams) ([]byte, error) {
	return json.Marshal(struct {
		Album         *uuid.UUID         `json:"album,omitempty"`
		ProtectedOnly bool               `json:"protected,omitempty"`
		Owner         uuid.UUID          `json:"owner"`
		Environment   string             `json:"environment"`
		Scope         string             `json:"scope"`
		Folder        uuid.UUID          `json:"folder"`
		Author        string             `json:"author"`
		Host          string             `json:"host"`
		Mime          string             `json:"mime"`
		Direction     string             `json:"direction"`
		Term          string             `json:"term"`
		Tags          []uuid.UUID        `json:"tags"`
		Paged         bool               `json:"paged"`
		Ordering      string             `json:"ordering"`
		Stamp         pgtype.Timestamptz `json:"stamp"`
		Marker        uuid.UUID          `json:"marker"`
		Filename      string             `json:"filename"`
		Bytes         int64              `json:"bytes"`
		PageSize      int32              `json:"page_size"`
	}{Album: p.Album, ProtectedOnly: p.ProtectedOnly, Owner: p.Owner, Environment: p.Environment, Scope: p.Scope, Folder: p.Folder, Author: p.Author, Host: p.Host, Mime: p.Mime, Direction: p.Direction, Term: p.Term, Tags: p.Tags, Ordering: p.Ordering, PageSize: p.PageSize})
}

func positive(raw string) (int64, error) {
	n, err := strconv.ParseUint(raw, 10, 31)
	if err != nil || n == 0 {
		return 0, invalid
	}
	return int64(n), nil
}

func (u *Uploader) search(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID, result fiber.Map) ([]dbgen.GalleryImage, *string, error) {
	args := c.Request().URI().QueryArgs()
	size := int64(60)
	var err error
	if args.Has("limit") {
		size, err = positive(c.Query("limit"))
	}
	p := dbgen.GalleryImagesParams{Owner: user, Environment: u.environment, Scope: "all", Ordering: c.Query("sort", "newest"),
		Author: strings.TrimSpace(c.Query("author")), Host: strings.ToLower(strings.TrimSpace(c.Query("host"))),
		Mime: c.Query("mime"), Direction: c.Query("orientation"), Term: strings.TrimSpace(c.Query("q")), Tags: []uuid.UUID{}}
	if err != nil || size < 1 || size > 100 || !validText(p.Term, 1024) || !validText(p.Author, 512) || !validText(p.Host, 4096) ||
		!slices.Contains([]string{"newest", "oldest", "name_asc", "name_desc", "size_asc", "size_desc", "taken_desc", "taken_asc"}, p.Ordering) ||
		!slices.Contains([]string{"", "landscape", "portrait", "square"}, p.Direction) || (p.Mime != "" && extensions[p.Mime] == "") {
		return nil, nil, invalid
	}
	if album := c.Query("album"); album != "" {
		id, e := uuid.Parse(album)
		if e != nil {
			return nil, nil, invalid
		}
		p.Album = &id
		p.Ordering = "manual"
	}
	p.PageSize = int32(size + 1)
	if args.Has("protected") {
		if c.Query("protected") != "true" {
			return nil, nil, invalid
		}
		p.ProtectedOnly = true
	}
	if args.Has("page") {
		number, e := positive(c.Query("page"))
		if e != nil || args.Has("cursor") {
			return nil, nil, invalid
		}
		p.PageSize = int32(size)
		p.PageOffset = (number - 1) * size
	}
	if args.Has("include_stats") {
		switch c.Query("include_stats") {
		case "true":
			p.IncludeStats = true
		case "false":
		default:
			return nil, nil, invalid
		}
	}
	switch folder := c.Query("folder"); folder {
	case "":
	case "root":
		p.Scope = "root"
	default:
		p.Scope = "folder"
		p.Folder, err = uuid.Parse(folder)
		if err != nil {
			return nil, nil, invalid
		}
		if err = checkFolder(ctx, q, user, &p.Folder); err != nil {
			return nil, nil, err
		}
	}
	if tags := c.Query("tags"); tags != "" {
		if len(tags) > maxImageTags*37 {
			return nil, nil, invalid
		}
		for _, raw := range strings.Split(tags, ",") {
			id, e := uuid.Parse(raw)
			if e != nil || slices.Contains(p.Tags, id) || len(p.Tags) >= maxImageTags {
				return nil, nil, invalid
			}
			p.Tags = append(p.Tags, id)
		}
		slices.SortFunc(p.Tags, func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) })
	}
	scope, err := cursorScope(p)
	if err != nil {
		return nil, nil, err
	}
	if token := c.Query("cursor"); token != "" {
		data, _, found := strings.Cut(token, ".")
		if !found || len(token) > 4096 || !hmac.Equal([]byte(token), []byte(u.cursor(scope, data))) {
			return nil, nil, invalid
		}
		raw, e := base64.RawURLEncoding.DecodeString(data)
		var last boundary
		if e != nil || json.Unmarshal(raw, &last) != nil {
			return nil, nil, invalid
		}
		p.Paged = true
		if last.Rank != nil {
			p.AfterRank = pgtype.Int8{Int64: *last.Rank, Valid: true}
		}
		p.Stamp = pgtype.Timestamptz{Time: last.Stamp, Valid: true}
		p.Marker, p.Bytes, p.Filename = last.ID, last.Bytes, last.Name
	}
	batch, err := imagePage(ctx, q, p)
	if err != nil {
		return nil, nil, err
	}
	if p.IncludeStats {
		result["total_count"] = batch.TotalCount
		result["total_bytes"] = batch.TotalBytes
	}
	if len(batch.Ids) == 0 {
		return nil, nil, nil
	}
	// Fetch and sign at most one page. Both reads share a snapshot.
	more := int64(len(batch.Ids)) > size
	if more {
		batch.Ids = batch.Ids[:size]
	}
	rows, err := q.GalleryPageImages(ctx, dbgen.GalleryPageImagesParams{Owner: user, Images: batch.Ids})
	if err != nil || !more || int64(len(rows)) < size {
		return rows, nil, err
	}
	last := rows[size-1]
	b := boundary{ID: last.ID, Stamp: last.CreatedAt.Time.UTC(), Bytes: last.OriginalBytes}
	if strings.HasPrefix(p.Ordering, "taken_") && last.TakenAt.Valid {
		b.Stamp = last.TakenAt.Time.UTC()
	}
	if strings.HasPrefix(p.Ordering, "name_") {
		b.Name = last.OriginalFilename
	}
	if p.Album != nil {
		rank, err := q.GalleryAlbumRank(ctx, dbgen.GalleryAlbumRankParams{Owner: user, Album: *p.Album, Image: last.ID})
		if err != nil {
			return nil, nil, err
		}
		b.Rank = &rank
	}
	raw, err := json.Marshal(b)
	token := u.cursor(scope, base64.RawURLEncoding.EncodeToString(raw))
	return rows[:size], &token, err
}

func imagePage(ctx context.Context, q *dbgen.Queries, p dbgen.GalleryImagesParams) (dbgen.GalleryImagesRow, error) {
	recent := p.Ordering == "newest" && p.Scope == "all" && p.Album == nil && !p.ProtectedOnly &&
		p.Author == "" && p.Host == "" && p.Mime == "" && p.Direction == "" && p.Term == "" && len(p.Tags) == 0
	if !recent || p.IncludeStats {
		if err := q.PlanGallerySearch(ctx); err != nil {
			return dbgen.GalleryImagesRow{}, err
		}
	}
	if recent {
		batch := dbgen.GalleryImagesRow{}
		// The broad aggregate can use a hash join without forcing filtered
		// pages to scan an owner's entire publication history.
		if p.IncludeStats {
			totals, err := q.GallerySummary(ctx, dbgen.GallerySummaryParams{Owner: p.Owner, Environment: p.Environment})
			if err != nil {
				return batch, err
			}
			batch.TotalCount, batch.TotalBytes = totals.TotalCount, totals.TotalBytes
		}
		ids, err := q.GalleryRecent(ctx, dbgen.GalleryRecentParams{
			Owner: p.Owner, Environment: p.Environment, BeforeAt: p.Stamp, Marker: p.Marker,
			PageSize: p.PageSize, PageOffset: p.PageOffset,
		})
		batch.Ids = ids
		return batch, err
	}
	return q.GalleryImages(ctx, p)
}

func (u *Uploader) Options(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	if u == nil {
		return nil, unavailable
	}
	field, term := c.Query("field"), strings.TrimSpace(c.Query("q"))
	if (field != "author" && field != "host") || !validText(term, 1024) {
		return nil, invalid
	}
	values, err := q.GalleryOptions(ctx, dbgen.GalleryOptionsParams{Owner: user, Environment: u.environment, Field: field, Term: term})
	return fiber.Map{"values": values}, err
}
