package account

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

type participant struct {
	owner                      *uuid.UUID
	guest                      pgtype.Text
	person, network, principal string
}

func ticketFailure(err error) error {
	var pe *pgconn.PgError
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return fiber.NewError(404, "support_missing")
	}
	if errors.As(err, &pe) {
		switch pe.Message {
		case "support_missing":
			return fiber.NewError(404, pe.Message)
		case "support_rate", "support_active", "support_daily", "support_upload_limit":
			return fiber.NewError(429, pe.Message)
		case "support_duplicate", "support_conflict":
			return fiber.NewError(409, pe.Message)
		case "support_limited":
			return fiber.NewError(403, pe.Message)
		case "support_invalid", "support_attachment":
			return fiber.NewError(400, pe.Message)
		}
	}
	return fiber.NewError(503, "support_unavailable")
}

func (s *Service) ticketKey(domain, value string) []byte {
	mac := hmac.New(sha256.New, s.supportSalt)
	mac.Write([]byte("support:" + domain + ":" + value))
	return mac.Sum(nil)
}

func (s *Service) withParticipant(c fiber.Ctx, action string, apply func(context.Context, *dbgen.Queries, participant) (any, error)) error {
	if s.Support == nil {
		return failure(c, 503, "support_unavailable")
	}
	if !sameOriginFetch(c) {
		return failure(c, 403, "invalid_origin")
	}
	addr := s.ticketKey("ip", c.IP())
	limit := 120
	switch action {
	case "upload":
		limit = 30
	case "create":
		limit = 15
	case "reply":
		limit = 40
	}
	allow, err := s.admitUpload(c.Context(), "support-"+action, uuid.UUID(addr[:16]), limit)
	if err != nil {
		return failure(c, 503, "support_unavailable")
	}
	if !allow {
		return failure(c, 429, "support_rate")
	}
	p := participant{network: base64.RawURLEncoding.EncodeToString(addr)}
	key := c.Get("X-GoFurry-Guest")
	if key == "" {
		return s.WithUser(func(_ fiber.Ctx, ctx context.Context, q *dbgen.Queries, id uuid.UUID) (any, error) {
			p.owner = &id
			p.person = id.String()
			p.principal = p.person
			return apply(ctx, q, p)
		})(c)
	}
	if c.Get("X-GoFurry-Session") != "" || (action == "create" && s.read(c, sessionCookie) != "") {
		return failure(c, 409, "session_changed")
	}
	if data, e := base64.RawURLEncoding.Strict().DecodeString(key); e != nil || len(data) != 32 {
		return failure(c, 404, "support_missing")
	}
	visitor := s.read(c, "gf_feedback")
	if visitor == "" {
		var b [32]byte
		rand.Read(b[:])
		visitor = base64.RawURLEncoding.EncodeToString(b[:])
		s.cookie(c, "gf_feedback", visitor, time.Now().Add(48*time.Hour))
	}
	p.person = base64.RawURLEncoding.EncodeToString(s.ticketKey("visitor", visitor))
	p.principal = base64.RawURLEncoding.EncodeToString(digest(key))
	p.guest = pgtype.Text{String: p.principal, Valid: true}
	ctx, cancel := context.WithTimeout(c.Context(), 6*time.Second)
	defer cancel()
	out, err := apply(ctx, dbgen.New(s.pool), p)
	var problem *fiber.Error
	if errors.As(err, &problem) {
		return failure(c, problem.Code, problem.Message)
	}
	if err != nil {
		return failure(c, 503, "support_unavailable")
	}
	return c.JSON(out)
}

var sharedPath = regexp.MustCompile(`(?i)/s/[0-9a-f]{52}`)

type ticketInput struct {
	Kind     string      `json:"kind"`
	Target   string      `json:"target"`
	Decision *uuid.UUID  `json:"decision"`
	Action   string      `json:"action"`
	ID       string      `json:"id"`
	Category string      `json:"category"`
	Body     string      `json:"body"`
	Title    string      `json:"title"`
	Page     string      `json:"page"`
	Token    *uuid.UUID  `json:"token"`
	Revision int64       `json:"revision"`
	Files    []uuid.UUID `json:"files"`
	Index    int         `json:"index"`
	Q        string      `json:"q"`
	Status   string      `json:"status"`
	Asset    *uuid.UUID  `json:"asset"`
	Download bool        `json:"download"`
}

func (s *Service) ticketPayload(in ticketInput) ([]byte, error) {
	source, kind, ref := "main", "", ""
	if in.Page != "" {
		u, err := url.Parse(strings.TrimSpace(in.Page))
		if err != nil || u.User != nil || ((u.IsAbs() || u.Host != "") && u.Scheme+"://"+u.Host != s.origin) || !localPath(u.EscapedPath()) {
			return nil, fiber.ErrBadRequest
		}
		in.Page = u.EscapedPath()
		parts := strings.Split(strings.Trim(u.Path, "/"), "/")
		if len(parts) > 1 && (parts[0] == "zh" || parts[0] == "en") {
			parts = parts[1:]
		}
		if parts[0] == "workspace" || parts[0] == "start" {
			source = parts[0]
		}
		if len(parts) > 1 {
			if parts[0] == "announcements" {
				kind = "publication"
				ref = parts[1]
			}
			if (parts[0] == "sites" || parts[0] == "games") && catalog.ValidPublicID(parts[1]) {
				kind = strings.TrimSuffix(parts[0], "s")
				ref = parts[1]
			}
		}
	}
	if in.Kind != "" && in.Action != "create" {
		return nil, fiber.ErrBadRequest
	}
	in.Body = sharedPath.ReplaceAllString(in.Body, "[link]")
	in.Title = sharedPath.ReplaceAllString(in.Title, "[link]")
	if sharedPath.MatchString(in.Page) {
		in.Page = ""
	}
	switch in.Kind {
	case "report":
		if s.ReportTarget == nil {
			return nil, fiber.ErrBadRequest
		}
		raw, ok := s.ReportTarget(in.Target)
		if !ok {
			return nil, fiber.ErrBadRequest
		}
		if in.Title == "" {
			in.Title = "Report"
		}
		if in.Body == "" {
			in.Body = in.Title
		}
		return json.Marshal(fiber.Map{"kind": in.Kind, "action": in.Action, "token": in.Token, "title": in.Title, "category": in.Category, "body": in.Body, "files": in.Files,
			"link": raw.Link, "version": raw.Version, "pinned": raw.Pinned, "item": raw.Item, "adult": raw.Adult})
	case "appeal":
		if in.Decision == nil || strings.TrimSpace(in.Body) == "" {
			return nil, fiber.ErrBadRequest
		}
		if in.Title == "" {
			in.Title = "Appeal"
		}
	case "":
	default:
		return nil, fiber.ErrBadRequest
	}
	return json.Marshal(fiber.Map{"kind": in.Kind, "decision": in.Decision, "action": in.Action, "id": in.ID, "token": in.Token, "revision": in.Revision, "source": source,
		"object_type": kind, "object_id": ref, "category": in.Category, "title": strings.TrimSpace(in.Title), "body": strings.TrimSpace(in.Body), "page": in.Page, "files": in.Files})
}

func (s *Service) Ticket(c fiber.Ctx) error {
	var in ticketInput
	if !c.Is("json") || c.Get("Content-Encoding") != "" || len(c.BodyRaw()) > 64<<10 ||
		json.Unmarshal(c.BodyRaw(), &in, json.RejectUnknownMembers(true)) != nil ||
		in.Index < 0 || in.Index > 100000 || len(in.Q) > 512 || len(in.Files) > 3 || utf8.RuneCountInString(in.Body) > 5000 || utf8.RuneCountInString(in.Title) > 150 ||
		(in.ID != "" && !catalog.ValidPublicID(in.ID)) || strings.ContainsRune(in.Body+in.Title+in.Q, 0) {
		return failure(c, 400, "support_invalid")
	}
	var data []byte
	var err error
	switch in.Action {
	case "view":
		if in.Kind != "" && (in.ID != "" || (in.Kind != "feedback" && in.Kind != "submission")) {
			return failure(c, 400, "support_invalid")
		}
		data, err = json.Marshal(fiber.Map{"id": in.ID, "kind": in.Kind, "page": in.Index, "q": strings.TrimSpace(in.Q), "status": in.Status})
	case "access":
		if in.Asset == nil || in.ID == "" {
			return failure(c, 400, "support_invalid")
		}
	case "create", "reply", "cancel", "close":
		if in.Token == nil || *in.Token == uuid.Nil() || (in.ID == "") != (in.Action == "create") {
			return failure(c, 400, "support_invalid")
		}
		data, err = s.ticketPayload(in)
	default:
		return failure(c, 400, "support_invalid")
	}
	if err != nil {
		return failure(c, 400, "support_invalid")
	}
	result := s.withParticipant(c, in.Action, func(ctx context.Context, q *dbgen.Queries, p participant) (any, error) {
		switch in.Action {
		case "view":
			value, e := q.SupportView(ctx, dbgen.SupportViewParams{Owner: p.owner, Guest: p.guest, Payload: data})
			return jsontext.Value(value), ticketFailure(e)
		case "access":
			link, e := s.Support.Access(ctx, q, dbgen.SupportAccessParams{Owner: p.owner, Guest: p.guest, Entry: in.ID, Asset: *in.Asset}, in.Download)
			return fiber.Map{"url": link}, ticketFailure(e)
		default:
			value, e := q.SupportSubmit(ctx, dbgen.SupportSubmitParams{Owner: p.owner, Guest: p.guest, Person: p.person, Network: p.network, Payload: data, Entry: catalog.NewPublicID()})
			return jsontext.Value(value), ticketFailure(e)
		}
	})
	// Wake after WithUser commits, so an urgent dispatch can see the new row.
	if result == nil && in.Kind == "report" && c.Response().StatusCode() == fiber.StatusOK && s.Support != nil {
		s.Support.Wake()
	}
	return result
}

func (s *Service) TicketFile(c fiber.Ctx) error {
	if s.Support == nil || s.Support.Store == nil {
		return failure(c, 503, "support_unavailable")
	}
	if c.Get("X-GoFurry-Guest") != "" {
		return failure(c, 403, "support_attachment")
	}
	if c.Get("Content-Encoding") != "" || c.Get("Content-Type") != "application/octet-stream" {
		return failure(c, 400, "support_attachment")
	}
	select {
	case s.Support.Uploads <- struct{}{}:
		defer func() { <-s.Support.Uploads }()
	default:
		return failure(c, 429, "support_rate")
	}
	data := c.BodyRaw()
	asset := uuid.NewV7()
	var mime string
	err := s.withParticipant(c, "upload", func(ctx context.Context, q *dbgen.Queries, p participant) (any, error) {
		var e error
		if p.owner == nil {
			return nil, fiber.NewError(403, "support_attachment")
		}
		mime, e = storage.TicketImage(data)
		if e != nil {
			return nil, fiber.NewError(400, "support_attachment")
		}
		e = q.SupportStage(ctx, dbgen.SupportStageParams{Owner: p.owner, Principal: p.principal, Network: p.network, Person: p.person, Asset: asset, Mime: mime, Bytes: int32(len(data))})
		return fiber.Map{"id": asset}, ticketFailure(e)
	})
	if err != nil || c.Response().StatusCode() != 200 {
		return err
	}
	// The reservation has committed. Never hold session locks across an object write.
	ctx, cancel := context.WithTimeout(c.Context(), 20*time.Second)
	defer cancel()
	if !s.Support.Upload(ctx, asset, mime, data) {
		return failure(c, 503, "support_unavailable")
	}
	return nil
}
