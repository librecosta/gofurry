package account

import (
	"context"
	"crypto/hmac"
	"encoding/base64"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type communityRequest struct {
	Append     bool        `json:"append,omitempty"`
	Files      []uuid.UUID `json:"files,omitempty"`
	Source     string      `json:"source"`
	Message    *uuid.UUID  `json:"message"`
	Direction  string      `json:"direction"`
	Cursor     int64       `json:"cursor"`
	Stamp      *time.Time  `json:"stamp"`
	Action     string      `json:"action"`
	Tab        string      `json:"tab"`
	Locale     string      `json:"locale"`
	Kind       string      `json:"kind"`
	ID         string      `json:"id"`
	Target     string      `json:"target"`
	UID        int32       `json:"uid"`
	Page       int         `json:"page"`
	Q          string      `json:"q"`
	Sort       string      `json:"sort"`
	Positive   *bool       `json:"positive"`
	Liked      *bool       `json:"liked"`
	Body       string      `json:"body"`
	Spoiler    bool        `json:"spoiler"`
	Revision   int64       `json:"revision"`
	Credit     *bool       `json:"credit"`
	Field      string      `json:"field"`
	Enabled    *bool       `json:"enabled"`
	Token      *uuid.UUID  `json:"token"`
	Identifier string      `json:"identifier"`
	Name       string      `json:"name"`
	Category   string      `json:"category"`
	Rating     string      `json:"rating"`
	Reference  string      `json:"reference"`
	Title      string      `json:"title"`
}

func (r *communityRequest) valid() bool {
	r.Body = strings.TrimSpace(strings.ReplaceAll(r.Body, "\r\n", "\n"))
	if strings.TrimFunc(r.Body, func(c rune) bool { return unicode.IsSpace(c) || unicode.Is(unicode.Cf, c) }) == "" {
		r.Body = ""
	}
	r.Q = strings.TrimSpace(r.Q)
	if r.Locale != "zh" && r.Locale != "en" || r.Page < 0 || r.Page > 100000 || len(r.Q) > 512 || utf8.RuneCountInString(r.Body) > 2000 ||
		strings.ContainsRune(r.Body+r.Q+r.Name+r.Identifier+r.Reference, 0) || r.ID != "" && !catalog.ValidPublicID(r.ID) || r.Target != "" && !catalog.ValidPublicID(r.Target) {
		return false
	}
	entity := r.Kind == "site" || r.Kind == "game"
	switch r.Action {
	case "services", "overview":
		return r.UID == 0
	case "settings":
		return true
	case "messages":
		if r.Source != "" && !messageSource(r.Source) {
			return false
		}
		if r.Direction == "" {
			return r.Cursor == 0 && r.Stamp == nil
		}
		return r.Source != "" && r.Message == nil && r.Cursor > 0 && r.Stamp != nil && (r.Direction == "older" || r.Direction == "newer")
	case "mine", "contributions":
		return r.Kind == "" || entity
	case "follow", "unfollow":
		return r.UID > 0
	case "relations", "my_relations":
		return (r.Action == "my_relations" && r.UID == 0 || r.Action == "relations" && r.UID > 0) &&
			(r.Direction == "following" || r.Direction == "followers") &&
			(r.Cursor == 0 && r.Stamp == nil || r.Cursor > 0 && r.Cursor <= 99999999 && r.Stamp != nil)
	case "profile", "history":
		return r.UID > 0 && slices.Contains([]string{"", "latest", "oldest", "popular"}, r.Sort) && (entity || r.Kind == "") && slices.Contains([]string{"", "reviews", "contributions"}, r.Tab)
	case "search":
		return entity && (r.Q != "" || r.Target != "")
	case "summary", "reviews", "contributors":
		return entity && r.Target != "" && slices.Contains([]string{"", "latest", "oldest", "popular"}, r.Sort)
	case "preferences":
		return r.Enabled != nil && slices.Contains([]string{"profile", "history", "credit", "likes", "show_contribution_history", "show_membership", "show_following", "show_followers"}, r.Field)
	case "credit":
		return r.ID != "" && r.Credit != nil
	case "save":
		return entity && r.Target != "" && r.Positive != nil && (!r.Spoiler || r.Kind == "game" && r.Body != "")
	case "like", "delete":
		return entity && r.Target != "" && r.ID != "" && (r.Action != "like" || r.Liked != nil)
	case "profile_report":
		if r.UID <= 0 || !slices.Contains([]string{"avatar", "name", "cover", "bio", "website", "behavior"}, r.Field) || !slices.Contains([]string{"inappropriate", "harassment", "spam", "danger", "impersonation", "privacy", "other"}, r.Category) || utf8.RuneCountInString(r.Body) > 500 || r.Body == "" && (r.Field == "behavior" || r.Category == "other") {
			return false
		}
		r.Title = "Profile report"
		if r.Locale == "zh" {
			r.Title = "用户举报"
		}
		if r.Body == "" {
			r.Body = r.Title
		}
		return r.Token != nil && *r.Token != uuid.Nil()
	case "service_appeal":
		r.Title = "Service appeal"
		if r.Locale == "zh" {
			r.Title = "服务申诉"
		}
		return len(r.Files) <= 3 && r.Token != nil && *r.Token != uuid.Nil() && r.Revision > 0 && r.Body != ""
	case "submit", "report":
		return r.Token != nil && *r.Token != uuid.Nil() && r.Body != "" && r.ticket()
	}
	return false
}

func (r *communityRequest) ticket() bool {
	r.Body = sharedPath.ReplaceAllString(r.Body, "[link]")
	if r.Action == "report" {
		r.Title = "Review report"
		if r.Locale == "zh" {
			r.Title = "评测举报"
		}
		return r.ID != "" && slices.Contains([]string{"spam", "harassment", "inappropriate", "spoiler", "privacy", "other"}, r.Category)
	}
	if r.Credit == nil {
		return false
	}
	label, ok := map[string][2]string{"site": {"推荐网站", "Submit a site"}, "game": {"推荐游戏", "Submit a game"}, "site_fix": {"网站纠错", "Site correction"}, "game_fix": {"游戏纠错", "Game correction"}}[r.Kind]
	if !ok {
		return false
	}
	r.Title = label[0]
	if r.Locale == "en" {
		r.Title = label[1]
	}
	if r.Kind == "site" || r.Kind == "game" {
		id, err := catalog.SubmissionIdentifier(r.Kind, r.Identifier)
		r.Identifier = id
		r.Name = strings.TrimSpace(r.Name)
		return err == nil && utf8.RuneCountInString(r.Name) <= 150 && (r.Kind == "site" || r.Name == "") && r.Target == "" && r.Category == "" && r.Reference == "" &&
			slices.Contains([]string{"sfw", "nsfw", "unknown"}, r.Rating)
	}
	if r.Target == "" || r.Identifier != "" || r.Rating != "" || r.Name != "" {
		return false
	}
	if r.Reference != "" {
		ref, err := catalog.SubmissionIdentifier("site", r.Reference)
		if err != nil {
			return false
		}
		r.Reference = ref
	}
	return slices.Contains([]string{"description", "taxonomy", "rating", "other"}, r.Category) ||
		r.Kind == "game_fix" && slices.Contains([]string{"characters", "release", "media"}, r.Category) ||
		r.Kind == "site_fix" && slices.Contains([]string{"url", "status"}, r.Category)
}

// Community accepts only the same-origin Web relay. Never take content mode or
// a viewer ID from the JSON payload. Private reads use the regular session check.
func (s *Service) Community(token, assets string) fiber.Handler {
	return func(c fiber.Ctx) error {
		c.Set("Cache-Control", "private, no-store")
		if s == nil || s.pool == nil || token == "" || !hmac.Equal([]byte(c.Get("Authorization")), []byte("Bearer "+token)) || c.Get("Origin") != s.origin || !sameOriginFetch(c) {
			return fiber.ErrForbidden
		}
		var r communityRequest
		if !c.Is("json") || len(c.BodyRaw()) > 32<<10 || json.Unmarshal(c.BodyRaw(), &r, json.RejectUnknownMembers(true)) != nil || !r.valid() ||
			(r.Action == "preferences" && !singlePreference(c.BodyRaw(), true)) {
			return failure(c, 400, "support_invalid")
		}
		data, err := json.Marshal(r)
		if err != nil {
			return failure(c, 400, "support_invalid")
		}
		adult := c.Get("X-GoFurry-Content-Mode") == "NSFW"
		base := s.AvatarBase()
		read := func(ctx context.Context, q *dbgen.Queries, id *uuid.UUID) (any, error) {
			var value []byte
			var e error
			if r.Action == "relations" || r.Action == "my_relations" {
				args := dbgen.RelationListParams{Viewer: id, Manage: r.Action == "my_relations", Uid: r.UID, Outgoing: r.Direction == "following", AfterUid: int32(r.Cursor), AvatarBase: base}
				if r.Stamp != nil {
					args.Stamp = timestamp(*r.Stamp)
				}
				value, e = q.RelationList(ctx, args)
				if e == pgx.ErrNoRows {
					return nil, fiber.ErrNotFound
				}
			} else if r.Action == "profile" {
				value, e = q.PublicProfile(ctx, dbgen.PublicProfileParams{Viewer: id, AvatarBase: base, Uid: r.UID, Tab: r.Tab, Sort: r.Sort, Kind: r.Kind, Lang: r.Locale, SkipRows: int32(r.Page * 12)})
				if e == pgx.ErrNoRows {
					banned, check := q.BannedPage(ctx, r.UID)
					if check != nil {
						return nil, check
					}
					if banned {
						return fiber.Map{"banned": true}, nil
					}
					return nil, fiber.ErrNotFound
				}
			} else {
				// Legacy written-history reads must never include author-only moderation fields.
				if r.Action == "history" {
					id = nil
				}
				value, e = q.CommunityRead(ctx, dbgen.CommunityReadParams{Viewer: id, AvatarBase: base, Payload: data})
			}
			if r.Action == "search" && e == nil {
				return fiber.Map{"base": assets, "results": jsontext.Value(value)}, nil
			}
			if slices.Contains([]string{"contributions", "mine", "history", "profile", "messages"}, r.Action) && e == nil {
				var page map[string]jsontext.Value
				if err := json.Unmarshal(value, &page); err != nil {
					return nil, err
				}
				page["base"], e = json.Marshal(assets)
				return page, e
			}
			return jsontext.Value(value), ticketFailure(e)
		}
		visitor := s.ticketKey("ip", c.Get("X-GoFurry-Read-Client"))
		if slices.Contains([]string{"summary", "contributors", "profile", "history", "reviews"}, r.Action) && c.Get("X-GoFurry-Session") == "" {
			ctx, cancel := context.WithTimeout(c.Context(), 5*time.Second)
			defer cancel()
			tx, e := s.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
			if e != nil {
				return fiber.ErrServiceUnavailable
			}
			defer tx.Rollback(context.Background())
			q := dbgen.New(tx)
			if adult && q.CommunityMode(ctx) != nil {
				return fiber.ErrServiceUnavailable
			}
			v, e := read(ctx, q, nil)
			if e != nil {
				return e
			}
			return c.JSON(v)
		}
		handler := s.WithRead
		limit := 0
		switch r.Action {
		case "submit", "report", "profile_report", "service_appeal":
			limit = 15
		case "save", "delete":
			limit = 12
		case "like":
			limit = 60
		case "preferences", "credit", "follow", "unfollow":
			limit = 30
		}
		if limit > 0 {
			handler = s.WithUser
		}
		return handler(func(_ fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID) (any, error) {
			if adult && q.CommunityMode(ctx) != nil {
				return nil, fiber.ErrServiceUnavailable
			}
			if limit > 0 {
				ok, e := s.admitUpload(ctx, "support-community-"+r.Action, id, limit)
				if e != nil {
					return nil, fiber.ErrServiceUnavailable
				}
				if !ok {
					return nil, fiber.NewError(429, "support_rate")
				}
			}
			var value []byte
			var e error
			switch r.Action {
			case "follow", "unfollow":
				return changeFollow(ctx, q, id, r.UID, r.Action == "follow")
			case "preferences":
				if *r.Enabled && r.Field != "likes" {
					if e = editable(ctx, q, id); e != nil {
						return nil, e
					}
				}
				e = q.CommunitySettings(ctx, dbgen.CommunitySettingsParams{Owner: id, Field: r.Field, Enabled: *r.Enabled})
				if e == nil && r.Field == "profile" && *r.Enabled {
					e = requestPublication(c, ctx, q, id, false)
				}
			case "credit":
				var n int64
				if *r.Credit {
					if e = editable(ctx, q, id); e != nil {
						return nil, e
					}
				}
				n, e = q.ContributionCredit(ctx, dbgen.ContributionCreditParams{Person: id, Ticket: r.ID, Credit: *r.Credit})
				if n == 0 && e == nil {
					return nil, fiber.ErrNotFound
				}
			case "submit", "report", "profile_report", "service_appeal":
				var addresses []string
				if r.Action == "submit" && r.Kind == "site" {
					addresses, _, _ = catalog.SiteSearchAddress(r.Identifier)
				}
				if r.Action == "submit" {
					if e = editable(ctx, q, id); e != nil {
						return nil, e
					}
				}
				entry := catalog.NewPublicID()
				value, e = q.CommunitySubmit(ctx, dbgen.CommunitySubmitParams{Person: id, Addresses: addresses, RequestID: *r.Token, Locale: r.Locale, Network: base64.RawURLEncoding.EncodeToString(visitor), Entry: entry, Payload: data})
				if e == nil && r.Action == "profile_report" && (r.Field == "avatar" || r.Field == "cover") {
					var ticket struct {
						ID string `json:"id"`
					}
					if err := json.Unmarshal(value, &ticket); err != nil {
						return nil, err
					}
					if ticket.ID == entry {
						img, err := q.ModerationImage(ctx, dbgen.ModerationImageParams{Uid: r.UID, Subject: r.Field})
						if err != nil {
							return nil, fiber.ErrConflict
						}
						preview, err := s.ProfilePreview(ctx, img)
						if err != nil {
							return nil, fiber.ErrServiceUnavailable
						}
						if n, err := q.StoreReportPreview(ctx, dbgen.StoreReportPreviewParams{Ticket: entry, Preview: preview, Version: img.Version}); err != nil || n != 1 {
							return nil, fiber.ErrConflict
						}
					}
				}
			case "save", "delete", "like":
				value, e = q.ReviewChange(ctx, dbgen.ReviewChangeParams{Person: id, Entry: catalog.NewPublicID(), Payload: data})
			default:
				return read(ctx, q, &id)
			}
			if value == nil {
				return fiber.Map{"ok": true}, ticketFailure(e)
			}

			return jsontext.Value(value), ticketFailure(e)
		})(c)
	}
}

// Only the session supplies the actor. Removing an outgoing edge remains
// possible even after its destination becomes unavailable.
func changeFollow(ctx context.Context, q *dbgen.Queries, id uuid.UUID, uid int32, follow bool) (any, error) {
	self, err := q.RelationshipOwner(ctx, id)
	if err != nil {
		return nil, err
	}
	if self == uid {
		return nil, fiber.NewError(400, "self_follow")
	}
	if follow {
		if err = editable(ctx, q, id); err != nil {
			return nil, err
		}
		// WithUser serializes writes on this actor's lifecycle row. Check
		// after taking the lock, in the same transaction as insertion.
		allowed, e := q.FollowCapacity(ctx, dbgen.FollowCapacityParams{Viewer: id, Uid: uid, Maximum: 5000})
		if e != nil {
			return nil, e
		}
		if !allowed.Bool {
			return nil, fiber.NewError(409, "following_limit")
		}
		err = q.Follow(ctx, dbgen.FollowParams{Viewer: id, Uid: uid})
	} else {
		err = q.Unfollow(ctx, dbgen.UnfollowParams{Viewer: id, Uid: uid})
	}
	if err != nil {
		return nil, err
	}
	result, err := q.Relationship(ctx, dbgen.RelationshipParams{Viewer: id, Uid: uid})
	if err != nil {
		return nil, err
	}
	if string(result) == "{}" {
		if follow {
			return nil, fiber.ErrNotFound
		}
		return fiber.Map{"following": false}, nil
	}
	return jsontext.Value(result), nil
}
