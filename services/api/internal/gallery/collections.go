package gallery

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"golang.org/x/crypto/bcrypt"
)

type settings struct {
	Title       string     `json:"title"`
	Description string     `json:"description"`
	Download    string     `json:"download"`
	NSFW        *bool      `json:"nsfw"`
	Strip       *bool      `json:"strip"`
	Save        bool       `json:"allow_save"`
	Bulk        bool       `json:"bulk"`
	Identity    bool       `json:"identity_visible"`
	Names       bool       `json:"names"`
	Credits     bool       `json:"credits"`
	Paths       bool       `json:"paths"`
	Expires     *time.Time `json:"expires"`
}

func newSlug() string {
	var id [26]byte
	rand.Read(id[:])
	return hex.EncodeToString(id[:])
}

type command struct {
	Previous    []uuid.UUID `json:"previous,omitempty"`
	Arrangement []uuid.UUID `json:"arrangement,omitempty"`
	Action      string      `json:"action"`
	ID          *uuid.UUID  `json:"id"`
	Version     int64       `json:"version"`
	Name        string      `json:"name"`
	Description string      `json:"description"`
	Kind        string      `json:"kind"`
	Images      []uuid.UUID `json:"images"`
	Target      *uuid.UUID  `json:"target"`
	Item        *uuid.UUID  `json:"item"`
	Content     *uuid.UUID  `json:"content"`
	Adult       *bool       `json:"adult"`
	Sync        bool        `json:"sync"`
	Page        int         `json:"page"`
	Filter      string      `json:"filter"`
	Term        string      `json:"q"`
	Password    *string     `json:"password,omitempty"`
	Options     *settings   `json:"options"`
}

// Only a permutation of the observed list can take its rank slots.
func albumPermutation(previous, arrangement []uuid.UUID) bool {
	if len(previous) < 2 || len(previous) > 500 || len(previous) != len(arrangement) {
		return false
	}
	remaining := make(map[uuid.UUID]bool, len(previous))
	for _, id := range previous {
		remaining[id] = true
	}
	for _, id := range arrangement {
		if !remaining[id] {
			return false
		}
		delete(remaining, id)
	}
	return true
}

func (u *Uploader) Collections(c fiber.Ctx, ctx context.Context, q *dbgen.Queries, user uuid.UUID) (any, error) {
	var r command
	if u == nil || !decodeBody(c, &r, 96000) || len(r.Images) > 2000 || r.Page < 0 || r.Page > 100000 || len(r.Term) > 600 {
		return nil, invalid
	}
	var raw []byte
	var err error
	if strings.HasSuffix(c.Path(), "/albums") {
		if r.Password != nil {
			return nil, invalid
		}
		if r.Action == "reorder" {
			if !albumPermutation(r.Previous, r.Arrangement) {
				return nil, invalid
			}
			ok, e := q.ReorderAlbums(ctx, dbgen.ReorderAlbumsParams{Owner: user, Previous: r.Previous, Arrangement: r.Arrangement})
			if e != nil {
				return nil, e
			}
			if !ok {
				return nil, changed
			}
			return fiber.Map{"order": r.Arrangement}, nil
		}
		b, e := json.Marshal(r)
		if e != nil {
			return nil, e
		}
		raw, err = q.Albums(ctx, dbgen.AlbumsParams{Owner: user, Payload: b})
	} else {
		if r.Action == "restrict" && r.ID != nil {
			count, e := q.RestrictLink(ctx, dbgen.RestrictLinkParams{Owner: user, ID: *r.ID, Version: r.Version})
			if e != nil {
				return nil, e
			}
			if count == 0 {
				return nil, changed
			}
			return fiber.Map{"id": r.ID}, nil
		}
		if r.Action == "create" || r.Action == "edit" {
			o := r.Options
			if o == nil || o.NSFW == nil || o.Strip == nil || !slices.Contains([]string{"view", "preview", "original"}, o.Download) || o.Save && o.Download == "view" {
				return nil, invalid
			}
			if r.Action == "create" && (r.Kind == "folder" || r.Kind == "album") != (r.Target != nil) {
				return nil, invalid
			}
		}
		if r.Action == "confirm" && r.Adult == nil {
			return nil, invalid
		}
		var hash *string
		if r.Password != nil {
			if r.Action != "create" && r.Action != "edit" {
				return nil, invalid
			}
			v := ""
			if *r.Password != "" {
				if utf8.RuneCountInString(*r.Password) < 4 || len(*r.Password) > 64 {
					return nil, invalid
				}
				b, e := bcrypt.GenerateFromPassword([]byte(*r.Password), bcrypt.DefaultCost)
				if e != nil {
					return nil, invalid
				}
				v = string(b)
			}
			hash = &v
			r.Password = nil
		}
		b, e := json.Marshal(struct {
			command
			Hash *string `json:"hash,omitempty"`
			Slug string  `json:"slug"`
		}{r, hash, newSlug()})
		if e != nil {
			return nil, e
		}
		raw, err = q.Shares(ctx, dbgen.SharesParams{Owner: user, Payload: b})
	}
	var p *pgconn.PgError
	if errors.As(err, &p) {
		switch p.Message {
		case "album_limit", "gallery_changed", "link_limit", "item_limit", "share_empty", "privacy_unsupported", "share_expiry", "share_restricted":
			return nil, fiber.NewError(409, p.Message)
		}
		if strings.HasPrefix(p.Code, "23") || strings.HasPrefix(p.Code, "22") {
			return nil, invalid
		}
	}
	return jsontext.Value(raw), err
}

// Guest grants are opaque even to the recipient. The Worker can open exactly
// one named object. A separate purpose binds an import to its output digest.
func (u *Uploader) ShareDelivery(store *storage.Store, web string) {
	key := u.key
	if u.environment == "development" && u.edgeBase == "" {
		u.dev = store
		key = []byte(web)
	}
	sum := sha256.Sum256(append([]byte("gofurry-share-v1:"), key...))
	block, _ := aes.NewCipher(sum[:])
	u.box, _ = cipher.NewGCM(block)
}
func (u *Uploader) seal(value any) string {
	b, _ := json.Marshal(value)
	nonce := make([]byte, u.box.NonceSize())
	rand.Read(nonce)
	return base64.RawURLEncoding.EncodeToString(u.box.Seal(nonce, nonce, b, nil))
}
func (u *Uploader) open(token string, into any) bool {
	b, e := base64.RawURLEncoding.DecodeString(token)
	if u.box == nil || e != nil || len(b) < 28 {
		return false
	}
	raw, e := u.box.Open(nil, b[:12], b[12:], nil)
	return e == nil && json.Unmarshal(raw, into, json.RejectUnknownMembers(true)) == nil
}

type receipt struct {
	Adult    bool      `json:"adult"`
	Link     uuid.UUID `json:"link"`
	Revision int64     `json:"revision"`
	Item     uuid.UUID `json:"item"`
	Pinned   uuid.UUID `json:"pinned"`
	Deadline int64     `json:"deadline"`
	Digest   string    `json:"digest"`
}

// Report targets are purpose-bound envelopes, not grants for media or imports.
type ReportTarget struct {
	Link        uuid.UUID  `json:"link"`
	Version     int64      `json:"version"`
	Item        *uuid.UUID `json:"item"`
	Pinned      *uuid.UUID `json:"pinned"`
	Adult       bool       `json:"adult"`
	ReportUntil int64      `json:"report_until"`
}

func (u *Uploader) Report(token string) (*ReportTarget, bool) {
	var t ReportTarget
	if u == nil || len(token) > 768 || !u.open(token, &t) || t.ReportUntil <= time.Now().Unix() || t.Version < 1 || (t.Item == nil) != (t.Pinned == nil) {
		return nil, false
	}
	return &t, true
}

type GuestRequest struct {
	Slug     string     `json:"slug"`
	Proof    string     `json:"proof"`
	Password string     `json:"password"`
	Action   string     `json:"action"`
	Page     int32      `json:"page"`
	Asset    *uuid.UUID `json:"asset"`
}

func (r GuestRequest) Valid() bool {
	if len(r.Slug) != 52 || len(r.Password) > 64 || len(r.Proof) > 500 || r.Page < 0 || r.Page > 56 {
		return false
	}
	switch r.Action {
	case "visit", "page":
		return r.Asset == nil
	case "download", "preview", "save", "thumbnail":
		return r.Asset != nil && r.Page == 0
	}
	return false
}

type unlock struct {
	Slug           string
	Version, Until int64
}
type guestItem struct {
	ID        uuid.UUID           `json:"id"`
	Content   uuid.UUID           `json:"pinned"`
	Path      []string            `json:"path"`
	Name      string              `json:"name"`
	Author    string              `json:"author"`
	Source    string              `json:"source"`
	Resources map[string]resource `json:"resources"`
}
type visit struct {
	Gate        string      `json:"gate"`
	Title       string      `json:"title"`
	Description string      `json:"description"`
	Kind        string      `json:"kind"`
	Download    string      `json:"download"`
	Strip       bool        `json:"strip"`
	Bulk        bool        `json:"bulk"`
	Save        bool        `json:"save"`
	Identity    string      `json:"identity"`
	Items       []guestItem `json:"items"`
	Total       int         `json:"total"`
	Expires     *time.Time  `json:"expires"`
}

// A concurrent sync uses NOWAIT. Release the connection before waiting;
// the next attempt rechecks the link version and the committed generation.
func readShare(ctx context.Context, q *dbgen.Queries, args dbgen.ShareVisitParams) ([]byte, error) {
	until := time.Now().Add(2 * time.Second)
	for delay := 5 * time.Millisecond; ; delay = min(100*time.Millisecond, 2*delay) {
		raw, err := q.ShareVisit(ctx, args)
		var pe *pgconn.PgError
		if !errors.As(err, &pe) || pe.Code != "55P03" || time.Now().Add(delay).After(until) {
			return raw, err
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(delay):
		}
	}
}

func (u *Uploader) Guest(ctx context.Context, q *dbgen.Queries, r GuestRequest, adult bool) (any, error) {
	gate := func(reason string) fiber.Map { return fiber.Map{"gate": reason} }
	if u == nil || u.box == nil || !r.Valid() {
		return gate("missing"), nil
	}
	l, e := q.ShareGate(ctx, dbgen.ShareGateParams{Slug: r.Slug, Adult: adult, Operation: r.Action, Idx: r.Page, Asset: r.Asset, Env: u.environment})
	if errors.Is(e, pgx.ErrNoRows) {
		return gate("missing"), nil
	}
	if e != nil {
		return nil, e
	}
	target := ReportTarget{Link: l.ID, Version: l.Version, ReportUntil: time.Now().Add(15 * time.Minute).Unix()}
	linkReport := u.seal(target)
	gate = func(reason string) fiber.Map {
		switch reason {
		case "password", "wrong", "restricted":
			return fiber.Map{"gate": reason, "report": linkReport}
		default:
			return fiber.Map{"gate": reason}
		}
	}
	if l.Phase != "active" {
		return gate(l.Phase), nil
	}
	if l.Expires.Valid && !l.Expires.Time.After(time.Now()) {
		return gate("expired"), nil
	}
	proof := ""
	if l.Secret != "" {
		var p unlock
		if u.open(r.Proof, &p) && p.Until > time.Now().Unix() && hmac.Equal([]byte(r.Slug), []byte(p.Slug)) && p.Version == l.Version {
			proof = r.Proof
		} else {
			if r.Password == "" {
				return gate("password"), nil
			}
			if bcrypt.CompareHashAndPassword([]byte(l.Secret), []byte(r.Password)) != nil {
				return gate("wrong"), nil
			}
			proof = u.seal(unlock{r.Slug, l.Version, time.Now().Add(30 * time.Minute).Unix()})
		}
	}
	raw := l.Projection
	if raw == nil {
		raw, e = readShare(ctx, q, dbgen.ShareVisitParams{Slug: r.Slug, Revision: l.Version, Adult: adult, Operation: r.Action, Idx: r.Page, Asset: r.Asset, Env: u.environment})
		if e != nil {
			return nil, e
		}
	}
	if len(raw) == 0 || string(raw) == "null" {
		return gate("missing"), nil
	}
	var v visit
	if e = json.Unmarshal(raw, &v); e != nil {
		return nil, e
	}
	if v.Gate != "" {
		return fiber.Map{"gate": v.Gate, "proof": proof, "report": linkReport}, nil
	}
	endpoint := u.edge() + "/v1/shared"
	if u.dev != nil {
		endpoint = "/shared-media"
	}
	items := make([]fiber.Map, 0, len(v.Items))
	aliases := make([]uuid.UUID, 0, len(v.Items))
	for _, m := range v.Items {
		aliases = append(aliases, m.ID)
		variant := "thumbnail"
		if r.Action == "preview" {
			variant = "preview"
		}
		if r.Action == "save" || r.Action == "download" {
			variant = v.Download
		}
		src, ok := m.Resources[variant]
		if !ok || src.Key != "gallery/"+l.Owner.String()+"/"+m.Content.String()+"/"+variant+"."+extensions[src.MIME] {
			return nil, unavailable
		}
		clean := variant != "original" || v.Strip
		if clean && (src.Bytes > 16<<20 || !slices.Contains([]string{"image/png", "image/jpeg", "image/gif", "image/webp"}, src.MIME)) {
			return gate("privacy"), nil
		}
		until := time.Now().Add(90 * time.Second)
		if v.Expires != nil && v.Expires.Before(until) {
			until = *v.Expires
		}
		obj := src.Key
		if u.dev != nil {
			obj, e = u.dev.LocalShare(ctx, src.Key)
			if e != nil {
				return nil, unavailable
			}
		}
		token := u.seal(fiber.Map{"action": r.Action, "variant": variant, "width": src.Width, "height": src.Height, "key": obj, "mime": src.MIME, "bytes": src.Bytes, "hash": src.SHA256, "strip": clean, "until": until.Unix(),
			"adult": adult, "link": l.ID, "revision": l.Version, "item": m.ID, "pinned": m.Content})
		size := m.Resources["preview"]
		if v.Download == "original" {
			size = m.Resources["original"]
		}
		target.Item, target.Pinned, target.Adult = &m.ID, &m.Content, adult
		items = append(items, fiber.Map{"report": u.seal(target), "id": m.ID, "name": m.Name, "path": m.Path, "author": m.Author, "source": m.Source,
			"animated": m.Resources["original"].Animation != nil, "bytes": size.Bytes, "mime": size.MIME, "width": size.Width, "height": size.Height, "grant": token})
	}
	valid, err := q.ShareGrantCurrent(ctx, dbgen.ShareGrantCurrentParams{Link: l.ID, Revision: l.Version, Consent: adult, Aliases: aliases})
	if err != nil {
		return nil, err
	}
	if !valid {
		return gate("missing"), nil
	}
	if r.Action == "visit" || r.Action == "download" && len(items) > 0 {
		u.stats.record(ctx, l.ID, r.Action)
	}
	return fiber.Map{"report": linkReport, "proof": proof, "endpoint": endpoint, "items": items, "total": v.Total, "identity": v.Identity, "kind": v.Kind, "title": v.Title, "description": v.Description,
		"download": v.Download, "strip": v.Strip, "save": v.Save, "bulk": v.Bulk}, nil
}
