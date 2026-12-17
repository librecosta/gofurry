package collection

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	json "encoding/json/v2"
	"errors"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type v2SteamScope struct {
	Language string `json:"language"`
	Market   string `json:"market"`
}

func (s v2SteamScope) locale() string {
	switch s.Language {
	case "english", "en":
		return "en"
	case "schinese", "zh-cn":
		return "zh-cn"
	default:
		return ""
	}
}

func v2ScopeHash(condition string) string {
	sum := sha256.Sum256([]byte(condition))
	return hex.EncodeToString(sum[:])
}

func v2SteamBindings(ctx context.Context, q *dbgen.Queries, sourceKey string) ([]dbgen.V2SteamGameBindingsRow, error) {
	if err := q.EnsureV2SteamSource(ctx, sourceKey); err != nil {
		return nil, err
	}
	if err := q.EnsureV2SteamBindings(ctx, sourceKey); err != nil {
		return nil, err
	}
	return q.V2SteamGameBindings(ctx, sourceKey)
}

// Snapshot rows are ordered by source across page boundaries. Keep only
// the current source, and never reuse bindings across transactions.
type steamProjection struct {
	source   string
	bindings []dbgen.V2SteamGameBindingsRow
	applied  bool
}

func (s *steamProjection) load(ctx context.Context, q *dbgen.Queries, key string, snapshot bool) error {
	if s.source == key {
		return nil
	}
	rows, err := v2SteamBindings(ctx, q, key)
	if err != nil {
		return err
	}
	s.source, s.bindings, s.applied = key, rows, true
	if snapshot {
		for _, b := range rows {
			if !b.SteamSnapshotApplied {
				s.applied = false
				// Committed only with the entire projection. A reactivation gets a new binding.
				if err := q.MarkSteamSnapshotApplied(ctx, b.BindingID); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

func projectV2Snapshot(ctx context.Context, q *dbgen.Queries, provider string, m *resultMonitor) error {
	var steam steamProjection
	page := dbgen.PageHarvestV2StagedResultsParams{Provider: provider}
	for {
		rows, err := q.PageHarvestV2StagedResults(ctx, page)
		if err != nil {
			return err
		}
		for _, row := range rows {
			page.AfterSource, page.AfterSection, page.AfterCondition = row.SourceKey, row.Section, row.ConditionKey
			if provider == "steam" {
				if err := steam.load(ctx, q, row.SourceKey, true); err != nil {
					return err
				}
				// A fresh stage UUID becomes current only when the merge actually
				// accepted the observation (including freshness and completeness).
				if !row.Changed && steam.applied {
					continue
				}
			}
			e := v2Result{SourceKey: row.SourceKey, Section: row.Section, ConditionKey: row.ConditionKey,
				ContentHash: row.ContentHash, ObservedAt: row.ObservedAt.Time, ReceivedAt: row.ReceivedAt.Time,
				EgressRegion: row.EgressRegion, Position: row.Position, Operation: "current", Partial: row.Partial, Data: row.Data}
			if err := steam.project(ctx, q, provider, row.ID, e, true); err != nil {
				return entryFailure("project_snapshot_result", e, err)
			}
		}
		m.update(func(p *ResultProgress) { p.Scanned += int64(len(rows)); p.LastProgress = time.Now().UTC() })
		if len(rows) < 32 {
			return nil
		}
	}
}

func (s *steamProjection) project(ctx context.Context, q *dbgen.Queries, provider string, id uuid.UUID, e v2Result, current bool) error {
	if provider == "web" {
		return projectV2Web(ctx, q, id, e)
	}
	if e.incomplete() && !current {
		return nil
	}
	switch e.Section {
	case "details", "media", "assets", "news", "event_article", "event_interactions":
		if !current {
			return nil
		}
	case "price", "players", "rich_details", "languages":
		// A concurrent Snapshot can already have a newer current row. Keep
		// the genuine historical sample from each retained Delta regardless.
	default:
		return nil
	}
	app, err := strconv.ParseUint(e.SourceKey, 10, 32)
	egress := strings.ToLower(e.EgressRegion)
	if err != nil || app == 0 || strconv.FormatUint(app, 10) != e.SourceKey || !scopePart.MatchString(egress) {
		return errProtocol
	}
	if err := s.load(ctx, q, e.SourceKey, false); err != nil {
		return err
	}
	bindings := s.bindings
	if len(bindings) == 0 {
		return nil
	}
	if e.Section == "event_article" || e.Section == "event_interactions" {
		return projectV2SteamEvent(ctx, q, id, e, bindings)
	}
	if e.Section == "players" {
		return projectV2PlayerSample(ctx, q, id, e, egress, bindings)
	}
	if e.Section == "news" {
		return projectV2SteamNews(ctx, q, id, e, egress, bindings)
	}
	var condition v2SteamScope
	if json.Unmarshal([]byte(e.ConditionKey), &condition) != nil {
		return errProtocol
	}
	locale, market := condition.locale(), strings.ToLower(condition.Market)
	if locale == "" || catalog.SteamCurrency(market) == "" ||
		e.Section != "price" && market != "cn" && market != "us" && market != "hk" {
		return errProtocol
	}
	observed := timestamp(e.ObservedAt)
	o := observation{Capability: "steam.details", Schema: 3, State: "present", Data: e.Data,
		ObservedAt: e.ObservedAt, ExecutionEgressRegion: egress,
		Scope: segmentScope{scope: scope{Locale: locale, Region: market}, Dimensions: map[string]string{"section": e.Section}}}
	var payload []byte
	ruleset := steamMediaRules
	switch e.Section {
	case "details":
		details, err := normalizedSteamDetails(o)
		if err != nil || details.AppID != uint32(app) || details.Tier != "observed_storefront" ||
			details.URL != "https://store.steampowered.com/api/appdetails" {
			return errProtocol
		}
		payload, err = json.Marshal(struct {
			catalog.SteamDetails
			Localized bool `json:"localized,omitzero"`
		}{details.SteamDetails, details.Localized})
		if err != nil {
			return err
		}
	case "rich_details":
		details, err := normalizeSteamRichDetails(o, e.SourceKey)
		if err != nil {
			return err
		}
		payload, ruleset = details.Data, details.Ruleset
	case "media":
		var media catalog.SteamAppMediaV2
		if json.Unmarshal(e.Data, &media, json.RejectUnknownMembers(true)) != nil ||
			media.AppID != uint32(app) || !validDetailsMediaLimits(media, 0, 0) {
			return errProtocol
		}
		payload = e.Data
	case "assets":
		o.Capability, o.Schema = "steam.assets", 1
		var assets catalog.SteamAssetsV1
		if json.Unmarshal(e.Data, &assets, json.RejectUnknownMembers(true)) != nil {
			return errProtocol
		}
		if assets.Assets != nil && len(assets.Assets) == 0 {
			o.State, o.Evidence = "confirmed_empty", "store_assets_empty"
		}
		if len(assets.Assets) > 0 {
			// The Center can confirm unchanged assets in its Snapshot while
			// retaining the first content body's per-asset observation time.
			o.ObservedAt = assets.Assets[0].ObservedAt
			if o.ObservedAt.After(e.ObservedAt.Add(time.Microsecond)) {
				return errProtocol
			}
		}
		if assets.AppID != uint32(app) || !validStoreAssets(o, assets) {
			return errProtocol
		}
		payload = e.Data
	case "languages":
		if e.incomplete() {
			return nil
		}
		return projectV2SteamLanguages(ctx, q, id, e, uint32(app), locale, market, egress, bindings)
	case "price":
		return projectV2SteamPrice(ctx, q, id, e, locale, market, egress, bindings)
	}
	hash := pgtype.Text{String: e.ContentHash, Valid: true}
	scopeKey := v2ScopeHash(e.ConditionKey)
	// AppDetails media and rich details can share a Harvest condition, but
	// they belong to distinct current projections. Keep existing media keys
	// stable for current source assets and distinguish rich details here.
	if e.Section == "rich_details" {
		scopeKey = v2ScopeHash("rich_details:" + scopeKey)
	}
	for _, b := range bindings {
		initial := e.ObservedAt.Before(b.EffectiveFrom.Time)
		if initial && (b.Rebound || !current || e.incomplete() || b.EffectiveFrom.Time.Sub(e.ObservedAt) >= 6*time.Hour) {
			continue
		}
		switch e.Section {
		case "details":
			if err := q.PutV2SteamMetadata(ctx, dbgen.PutV2SteamMetadataParams{GameSourceID: b.GameSourceID, BindingID: b.BindingID,
				Locale: locale, StoreCountry: market, Egress: egress, Section: e.Section, ScopeKey: scopeKey, Position: e.Position,
				ObservedAt: observed, ReceivedAt: timestamp(e.ReceivedAt), ObservationID: &id, ContentHash: hash, Payload: payload}); err != nil {
				return err
			}
		case "rich_details":
			if !e.incomplete() && (!initial || locale == "en" && market == "us") {
				if err := saveSteamCanonicalInput(ctx, q, steamCanonicalInput{BindingID: b.BindingID, Locale: locale, Market: market,
					Egress: egress, ObservationID: id, ObservedAt: observed, ConfirmedAt: observed, Payload: payload, Initial: initial}); err != nil {
					return err
				}
			}
		}
		if !current || e.Section == "details" {
			continue
		}
		if o.State == "present" {
			sameContent, err := q.MatchesLastV2SteamMedia(ctx, dbgen.MatchesLastV2SteamMediaParams{
				GameSourceID: b.GameSourceID, BindingID: b.BindingID, Capability: o.Capability, OutputSchema: o.Schema,
				Locale: locale, StoreCountry: market, Egress: egress, ContentHash: e.ContentHash, Ruleset: ruleset,
			})
			if err != nil {
				return err
			}
			if sameContent {
				continue
			}
		}
		row, err := q.PutV2SteamMedia(ctx, dbgen.PutV2SteamMediaParams{GameSourceID: b.GameSourceID, BindingID: b.BindingID,
			CollectionSourceID: b.CollectionSourceID, Capability: o.Capability, OutputSchema: o.Schema, Locale: locale,
			StoreCountry: market, Egress: egress, ScopeKey: scopeKey, Position: e.Position, ObservedAt: timestamp(o.ObservedAt), ConfirmedAt: observed,
			ReceivedAt: timestamp(e.ReceivedAt), State: o.State, ObservationID: &id, ContentHash: hash, Ruleset: ruleset, Payload: payload})
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if err == nil && (e.Operation != "confirmed" || row.ObservationID != nil && *row.ObservationID == id) {
			if err := catalog.ProjectGameAssetSource(ctx, q, b.GameID, row, e.incomplete()); err != nil {
				return err
			}
		}
	}
	return nil
}

func projectV2PlayerSample(ctx context.Context, q *dbgen.Queries, id uuid.UUID, e v2Result, egress string, bindings []dbgen.V2SteamGameBindingsRow) error {
	var sample players
	if json.Unmarshal(e.Data, &sample) != nil || sample.Count == nil || *sample.Count < 0 || sample.Result != 1 ||
		strconv.FormatUint(uint64(sample.AppID), 10) != e.SourceKey || sample.Tier != "official_api" ||
		sample.URL != "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/" {
		return errProtocol
	}
	for _, b := range bindings {
		if e.ObservedAt.Before(b.EffectiveFrom.Time) {
			continue
		}
		if err := q.PutV2SteamPlayerHour(ctx, dbgen.PutV2SteamPlayerHourParams{GameSourceID: b.GameSourceID, BindingID: b.BindingID,
			Egress: egress, ObservedAt: timestamp(e.ObservedAt), ObservationID: id, Players: *sample.Count}); err != nil {
			return err
		}
	}
	return nil
}

func projectV2SteamNews(ctx context.Context, q *dbgen.Queries, id uuid.UUID, e v2Result, egress string, bindings []dbgen.V2SteamGameBindingsRow) error {
	var page newsPage
	if json.Unmarshal(e.Data, &page) != nil {
		return errProtocol
	}
	o := observation{Capability: "steam.news", Schema: 1, Data: e.Data, State: "present", ObservedAt: e.ObservedAt,
		Scope: segmentScope{Dimensions: map[string]string{"section": "news"}}}
	if len(page.Items) == 0 {
		o.State, o.Evidence = "confirmed_empty", "empty_page"
	}
	items, err := normalizeSteam(o, e.SourceKey)
	if err != nil || len(items.News) == 0 {
		return err
	}
	scopeKey := v2ScopeHash("harvest-v2/steam.news/" + egress)
	for _, b := range bindings {
		if e.ObservedAt.Before(b.EffectiveFrom.Time) {
			continue
		}
		for _, item := range items.News {
			body, err := json.Marshal(item)
			if err != nil {
				return err
			}
			if err := q.PutGameEvidenceNews(ctx, dbgen.PutGameEvidenceNewsParams{SourceID: b.CollectionSourceID, ScopeKey: scopeKey,
				Gid: item.GID, PublishedAt: timestamp(item.PublishedAt), ObservedAt: timestamp(e.ObservedAt), ObservationID: id, Value: body}); err != nil {
				return err
			}
		}
		if err := q.BoundGameEvidenceNews(ctx, dbgen.BoundGameEvidenceNewsParams{SourceID: b.CollectionSourceID, ScopeKey: scopeKey}); err != nil {
			return err
		}
	}
	return nil
}

func projectV2SteamPrice(ctx context.Context, q *dbgen.Queries, id uuid.UUID, e v2Result, locale, market, egress string, bindings []dbgen.V2SteamGameBindingsRow) error {
	var price struct {
		steamProvenance
		State   string `json:"state"`
		Amounts *struct {
			Currency string `json:"currency"`
			Original *int64 `json:"initial"`
			Final    *int64 `json:"final"`
			Discount *int32 `json:"discount_percent"`
		} `json:"amounts"`
	}
	if json.Unmarshal(e.Data, &price) != nil || strconv.FormatUint(uint64(price.AppID), 10) != e.SourceKey ||
		price.Tier != "observed_storefront" || price.URL != "https://store.steampowered.com/api/appdetails" {
		return errProtocol
	}
	p := dbgen.PutV2SteamPriceParams{ObservationID: id, Egress: egress, StoreCountry: market, Locale: locale,
		ObservedAt: timestamp(e.ObservedAt), State: price.State}
	switch price.State {
	case "free":
		if price.Amounts != nil || (market != "cn" && market != "us" && market != "hk") {
			return errProtocol
		}
		p.Currency = catalog.SteamCurrency(market)
	case "priced", "zero_price":
		a := price.Amounts
		if a == nil || !currencyCode.MatchString(a.Currency) || a.Original == nil || a.Final == nil || a.Discount == nil ||
			*a.Final < 0 || *a.Original < *a.Final || *a.Discount < 0 || *a.Discount > 100 ||
			(price.State == "zero_price") != (*a.Final == 0) {
			return errProtocol
		}
		// Full AppDetails can return an off-market fallback. Keep the raw
		// result without treating it as an observation for the requested store.
		if a.Currency != catalog.SteamCurrency(market) {
			return nil
		}
		p.Currency = a.Currency
		p.Original, p.Final = pgtype.Int8{Int64: *a.Original, Valid: true}, pgtype.Int8{Int64: *a.Final, Valid: true}
		p.Discount = pgtype.Int4{Int32: *a.Discount, Valid: true}
	default:
		return errProtocol
	}
	for _, b := range bindings {
		if e.ObservedAt.Before(b.EffectiveFrom.Time) {
			continue
		}
		p.GameSourceID, p.BindingID = b.GameSourceID, b.BindingID
		if err := q.PutV2SteamPrice(ctx, p); err != nil {
			return err
		}
	}
	return nil
}
