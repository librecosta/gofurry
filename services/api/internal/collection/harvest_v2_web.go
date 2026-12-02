package collection

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"maps"
	"net/url"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func projectV2Web(ctx context.Context, q *dbgen.Queries, id uuid.UUID, entry v2Result, current bool) error {
	if entry.Operation == "partial" {
		return nil
	}
	capability := "web." + entry.Section
	var domain bool
	switch entry.Section {
	case "dns", "rdap":
		domain = true
	case "http", "tls":
	case "html":
		capability = "web.http"
	default:
		// The Provider-native current store retains discovery sections.
		return nil
	}
	authority := entry.SourceKey
	if !domain {
		u, err := url.Parse(entry.SourceKey)
		if err != nil || u.Host == "" {
			return errProtocol
		}
		authority = u.Host
	}
	addresses, err := q.SiteWebV2Addresses(ctx, dbgen.SiteWebV2AddressesParams{Authority: authority, IsDomain: domain})
	if err != nil || len(addresses) == 0 {
		return err
	}
	var dimensions map[string]string
	if err := json.Unmarshal([]byte(entry.ConditionKey), &dimensions); err != nil || dimensions == nil {
		return errProtocol
	}
	dimensions["section"] = entry.Section
	state, evidence := "present", "verified_observation"
	if entry.Section == "dns" {
		var value dnsValue
		if json.Unmarshal(entry.Data, &value) != nil {
			return errProtocol
		}
		evidence = "dns_response"
		if len(value.Records) == 0 {
			state = "confirmed_empty"
		}
	}
	facts, err := normalizeWebFacts(entry.Data, entry.SourceKey, state, evidence, entry.EgressRegion, dimensions)
	if err != nil {
		return err
	}
	scope, err := json.Marshal(struct {
		Egress     string            `json:"egress_region"`
		Dimensions map[string]string `json:"dimensions"`
	}{entry.EgressRegion, dimensions}, json.Deterministic(true))
	if err != nil {
		return err
	}
	for _, address := range addresses {
		origin, err := catalog.HarvestOrigin(address.Url)
		if err != nil || !matchesV2Address(domain, origin, entry.SourceKey) {
			continue
		}
		scopeKey := v2ScopeHash(address.ID.String() + "\x00" + entry.ConditionKey)
		if !entry.ObservedAt.Before(address.CreatedAt.Time) {
			err := q.PutSiteWebV2Coverage(ctx, dbgen.PutSiteWebV2CoverageParams{SiteID: address.SiteID, AddressID: address.ID,
				SourceKey: entry.SourceKey, Capability: capability, ScopeKey: scopeKey, ObservedAt: timestamp(entry.ObservedAt)})
			if err != nil {
				return err
			}
		}
		if current {
			if err := putV2SiteFacts(ctx, q, address, entry, id, facts, capability, scopeKey, scope); err != nil {
				return err
			}
		}
	}
	return nil
}

func matchesV2Address(domain bool, origin, key string) bool {
	if !domain {
		return origin == key
	}
	u, err := url.Parse(origin)
	return err == nil && u.Hostname() == key
}

func putV2SiteFacts(ctx context.Context, q *dbgen.Queries, address dbgen.SiteWebV2AddressesRow, entry v2Result,
	id uuid.UUID, facts compact, capability, scopeKey string, scope []byte) error {
	old, err := q.GetSiteWebV2Current(ctx, dbgen.GetSiteWebV2CurrentParams{
		AddressID: address.ID, SourceKey: entry.SourceKey, Section: entry.Section, ConditionKey: entry.ConditionKey,
	})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if err == nil && (entry.ObservedAt.Before(old.ObservedAt.Time) ||
		entry.ObservedAt.Equal(old.ObservedAt.Time) && entry.Position <= old.Position) {
		return nil
	}
	var prior map[string]jsontext.Value
	if len(old.Facts) != 0 && json.Unmarshal(old.Facts, &prior) != nil {
		return errProtocol
	}
	if !entry.ObservedAt.Before(address.CreatedAt.Time) {
		if old.ObservedAt.Time.Before(address.CreatedAt.Time) {
			prior = nil
		}
		for _, key := range slices.Sorted(maps.Keys(facts.Facts)) {
			value, previous := facts.Facts[key], prior[key]
			if len(previous) != 0 && sameParams(previous, value) {
				continue
			}
			operation := "baseline"
			if prior != nil {
				operation = "change"
			}
			if err := q.AddSiteWebV2Change(ctx, dbgen.AddSiteWebV2ChangeParams{ID: uuid.NewV7(), SiteID: address.SiteID,
				AddressID: address.ID, AddressFrom: address.CreatedAt, SourceKey: entry.SourceKey, Purpose: address.Kind,
				Capability: capability, ScopeKey: scopeKey, Scope: scope, FactKey: key, EventKind: operation, PriorValue: previous,
				Value: value, Ruleset: facts.Ruleset, PriorRuleset: old.Ruleset, ObservationID: id, Position: entry.Position,
				ContentHash: entry.ContentHash, ObservedAt: timestamp(entry.ObservedAt), ReceivedAt: timestamp(entry.ReceivedAt)}); err != nil {
				return err
			}
		}
	}
	return q.PutSiteWebV2Current(ctx, dbgen.PutSiteWebV2CurrentParams{SiteID: address.SiteID, AddressID: address.ID,
		SourceKey: entry.SourceKey, Section: entry.Section, ConditionKey: entry.ConditionKey, Position: entry.Position,
		ObservationID: id, ObservedAt: timestamp(entry.ObservedAt), Ruleset: facts.Ruleset, Facts: facts.Data})
}

// AttachCurrentWeb projects the regional cache for newly saved addresses. The
// existing member version can remain stable when a second site shares an Origin.
func AttachCurrentWeb(ctx context.Context, pool *pgxpool.Pool, origins []string) error {
	hosts := make([]string, 0, len(origins))
	for _, origin := range origins {
		u, err := url.Parse(origin)
		if err != nil {
			return err
		}
		hosts = append(hosts, u.Hostname())
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		rows, err := q.ListHarvestV2WebCache(ctx, dbgen.ListHarvestV2WebCacheParams{Origins: origins, Hosts: hosts})
		if err != nil {
			return err
		}
		for _, row := range rows {
			e := v2Result{SourceKey: row.SourceKey, Section: row.Section, ConditionKey: row.ConditionKey, ContentHash: row.ContentHash,
				ObservedAt: row.ObservedAt.Time, ReceivedAt: row.ReceivedAt.Time, EgressRegion: row.EgressRegion, Position: row.Position, Operation: "current", Data: row.Data}
			if err := projectV2Web(ctx, q, row.ID, e, true); err != nil {
				return err
			}
		}
		return nil
	})
}
