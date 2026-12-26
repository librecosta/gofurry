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

func (u *Uploader) search(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) ([]dbgen.GalleryImage, *string, error) {
	size, err := strconv.Atoi(c.Query("limit", "60"))
	p := dbgen.GalleryImagesParams{Owner: user, Environment: u.environment, Scope: "all", Ordering: c.Query("sort", "newest"),
		Author: strings.TrimSpace(c.Query("author")), Host: strings.ToLower(strings.TrimSpace(c.Query("host"))),
		Mime: c.Query("mime"), Direction: c.Query("orientation"), Term: strings.TrimSpace(c.Query("q")), Tags: []uuid.UUID{}}
	if err != nil || size < 1 || size > 100 || !validText(p.Term, 1024) || !validText(p.Author, 512) || !validText(p.Host, 4096) ||
		!slices.Contains([]string{"newest", "oldest", "name_asc", "name_desc", "size_asc", "size_desc"}, p.Ordering) ||
		!slices.Contains([]string{"", "landscape", "portrait", "square"}, p.Direction) || (p.Mime != "" && extensions[p.Mime] == "") {
		return nil, nil, invalid
	}
	p.PageSize = int32(size + 1)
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
	scope, err := json.Marshal(p)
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
		p.Stamp = pgtype.Timestamptz{Time: last.Stamp, Valid: true}
		p.Marker, p.Bytes, p.Filename = last.ID, last.Bytes, last.Name
	}
	rows, err := q.GalleryImages(ctx, p)
	if err != nil || len(rows) <= size {
		return rows, nil, err
	}
	last := rows[size-1]
	b := boundary{ID: last.ID, Stamp: last.CreatedAt.Time.UTC(), Bytes: last.OriginalBytes}
	if strings.HasPrefix(p.Ordering, "name_") {
		b.Name = last.OriginalFilename
	}
	raw, err := json.Marshal(b)
	token := u.cursor(scope, base64.RawURLEncoding.EncodeToString(raw))
	return rows[:size], &token, err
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
