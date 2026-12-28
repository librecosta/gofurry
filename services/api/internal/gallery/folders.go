// Package gallery manages private images and folders under the product account lifecycle lock.
package gallery

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"math"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"golang.org/x/text/unicode/norm"
)

const (
	maxFolders = 1000
	maxDepth   = 16
)

var (
	missing = fiber.NewError(404, "folder_not_found")
	invalid = fiber.NewError(400, "invalid_request")
)

func (u *Uploader) List(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	rows, err := q.ListGalleryFolders(ctx, user)
	if err != nil {
		return nil, err
	}
	result := fiber.Map{"folders": rows}
	if u != nil && c.Query("structure_only") != "true" {
		usage, err := q.GalleryFolderUsage(ctx, dbgen.GalleryFolderUsageParams{Owner: user, Environment: u.environment})
		if err != nil {
			return nil, err
		}
		result["usage"] = usage
	}
	return result, nil
}

func Delete(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	id, err := uuid.Parse(c.Params("id"))
	if err != nil || len(c.Body()) != 0 {
		return nil, invalid
	}
	if err := q.CancelGallerySubtree(ctx, dbgen.CancelGallerySubtreeParams{UserID: user, ID: id}); err != nil {
		return nil, err
	}
	n, err := q.DeleteGalleryFolder(ctx, dbgen.DeleteGalleryFolderParams{UserID: user, ID: id})
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23503" && pg.TableName == "gallery_images" {
		return nil, fiber.NewError(409, "folder_not_empty")
	}
	if err == nil && n == 0 {
		return nil, missing
	}
	return nil, err
}

func normalize(raw string) (string, error) {
	return normalizedName(raw, 64, "invalid_folder_name")
}
func normalizedName(raw string, limit int, code string) (string, error) {
	name := norm.NFC.String(strings.TrimSpace(raw))
	if name == "" || len(name) > limit*4 || utf8.RuneCountInString(name) > limit ||
		strings.IndexFunc(name, func(r rune) bool { return unicode.IsControl(r) || unicode.In(r, unicode.Zl, unicode.Zp) }) >= 0 {
		return "", fiber.NewError(400, code)
	}
	return name, nil
}

// The account lock serializes the bounded snapshot and the write, including
// moves by other sessions. Check both the new ancestors and the deepest child.
func checkMove(rows []dbgen.ListGalleryFoldersRow, id uuid.UUID, parent *uuid.UUID) error {
	parents := make(map[uuid.UUID]*uuid.UUID, len(rows))
	children := make(map[uuid.UUID][]uuid.UUID)
	for _, f := range rows {
		parents[f.ID] = f.ParentID
		if f.ParentID != nil {
			children[*f.ParentID] = append(children[*f.ParentID], f.ID)
		}
	}
	depth := 1
	for p := parent; p != nil; {
		next, ok := parents[*p]
		if !ok {
			return missing
		}
		if *p == id {
			return fiber.NewError(409, "folder_cycle")
		}
		depth++
		p = next
	}
	var height func(uuid.UUID) int
	height = func(node uuid.UUID) int {
		h := 0
		for _, child := range children[node] {
			h = max(h, 1+height(child))
		}
		return h
	}
	if depth+height(id) > maxDepth {
		return fiber.NewError(409, "folder_depth")
	}
	return nil
}

const orderGap = 1024

// A zero result leaves an existing row in place. The lock held by WithUser
// protects even an empty sibling set (including children of the virtual root).
func folderOrder(ctx context.Context, q *dbgen.Queries, user, id uuid.UUID, parent, sibling *uuid.UUID, after bool) (int64, error) {
	rows, err := q.GallerySiblingOrder(ctx, dbgen.GallerySiblingOrderParams{UserID: user, ParentID: parent})
	if err != nil {
		return 0, err
	}
	old := slices.IndexFunc(rows, func(r dbgen.GallerySiblingOrderRow) bool { return r.ID == id })
	if old >= 0 {
		rows = slices.Delete(rows, old, old+1)
	}
	at := len(rows)
	if sibling != nil {
		at = slices.IndexFunc(rows, func(r dbgen.GallerySiblingOrderRow) bool { return r.ID == *sibling })
		if at < 0 {
			return 0, missing
		}
		if after {
			at++
		}
	}
	if at == old {
		return 0, nil
	}
	var left int64
	if at > 0 {
		left = rows[at-1].SortOrder
	}
	if at == len(rows) {
		if left <= math.MaxInt64-orderGap {
			return left + orderGap, nil
		}
	} else if gap := rows[at].SortOrder - left; gap > 1 {
		return left + gap/2, nil
	}
	// Only the destination siblings need fresh space. An ensuing name
	// conflict rolls this update back along with the move.
	err = q.SpaceGallerySiblings(ctx, dbgen.SpaceGallerySiblingsParams{Owner: user, ParentID: parent, Moving: id})
	return int64(at)*orderGap + orderGap/2, err
}

func Save(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	var input struct {
		Name   jsontext.Value `json:"name"`
		Parent jsontext.Value `json:"parent_id"`
		Before jsontext.Value `json:"before_id"`
		After  jsontext.Value `json:"after_id"`
	}
	create := c.Method() == "POST"
	if !c.Is("json") || len(c.Body()) > 4096 || json.Unmarshal(c.Body(), &input, json.RejectUnknownMembers(true)) != nil ||
		(input.Name == nil && (create || input.Parent == nil)) {
		return nil, invalid
	}

	var sibling *uuid.UUID
	if input.Before != nil || input.After != nil {
		anchor := input.Before
		if anchor == nil {
			anchor = input.After
		}
		if create || input.Parent == nil || (input.Before != nil && input.After != nil) || anchor.Kind() != '"' || json.Unmarshal(anchor, &sibling) != nil {
			return nil, invalid
		}
	}
	var name string
	var err error
	if input.Name != nil {
		if input.Name.Kind() != '"' || json.Unmarshal(input.Name, &name) != nil {
			return nil, invalid
		}
		name, err = normalize(name)
		if err != nil {
			return nil, err
		}
	}
	rows, err := q.ListGalleryFolders(ctx, user)
	if err != nil {
		return nil, err
	}
	var id uuid.UUID
	var parent *uuid.UUID
	var current dbgen.ListGalleryFoldersRow
	if create {
		if len(rows) >= maxFolders {
			return nil, fiber.NewError(409, "folder_limit")
		}
	} else {
		id, err = uuid.Parse(c.Params("id"))
		if err != nil {
			return nil, invalid
		}
		i := slices.IndexFunc(rows, func(row dbgen.ListGalleryFoldersRow) bool { return row.ID == id })
		if i < 0 {
			return nil, missing
		}
		current = rows[i]
		if sibling != nil && *sibling == id {
			return nil, invalid
		}
		if input.Name == nil {
			name = rows[i].Name
		}
		if input.Parent == nil {
			parent = rows[i].ParentID
		}
	}
	// Omission retains the current parent. Explicit null moves to the root.
	if input.Parent != nil && json.Unmarshal(input.Parent, &parent) != nil {
		return nil, invalid
	}
	if err = checkMove(rows, id, parent); err != nil {
		return nil, err
	}
	sameParent := parent == nil && current.ParentID == nil || parent != nil && current.ParentID != nil && *parent == *current.ParentID
	var order int64
	if create || !sameParent || sibling != nil {
		order, err = folderOrder(ctx, q, user, id, parent, sibling, input.After != nil)
		if err != nil {
			return nil, err
		}
	}
	if !create && order == 0 && current.Name == name {
		return current, nil
	}
	var saved any
	if create {
		saved, err = q.CreateGalleryFolder(ctx, dbgen.CreateGalleryFolderParams{UserID: user, ParentID: parent, Name: name, SortOrder: order})
	} else {
		saved, err = q.UpdateGalleryFolder(ctx, dbgen.UpdateGalleryFolderParams{UserID: user, ID: id, ParentID: parent, Name: name, Placement: pgtype.Int8{Int64: order, Valid: order != 0}})
	}
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" && pg.ConstraintName == "gallery_folder_siblings" {
		return nil, fiber.NewError(409, "folder_name_taken")
	}
	return saved, err
}
