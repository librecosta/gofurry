package collection

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"net"
	"net/netip"
	"net/url"
	"slices"
	"time"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func projectV2Web(ctx context.Context, q *dbgen.Queries, id uuid.UUID, entry v2Result) error {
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
	var ids []uuid.UUID
	var err error
	observed := timestamp(entry.ObservedAt)
	if domain {
		ids, err = q.SiteWebV2DomainAddresses(ctx, dbgen.SiteWebV2DomainAddressesParams{Hostname: entry.SourceKey, ObservedAt: observed})
	} else {
		origins, parseErr := v2OriginKeys(entry.SourceKey)
		if parseErr != nil {
			return parseErr
		}
		ids, err = q.SiteWebV2Addresses(ctx, dbgen.SiteWebV2AddressesParams{Origins: origins, ObservedAt: observed})
	}
	if err != nil || len(ids) == 0 {
		return err
	}
	// The site locks are held now. Read periods again so a retirement that
	// committed while we were acquiring a lock is visible to attribution.
	addresses, err := q.SiteWebV2Periods(ctx, dbgen.SiteWebV2PeriodsParams{AddressIds: ids, ObservedAt: observed})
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
	confirmation, err := json.Marshal(struct {
		ObservedAt    time.Time      `json:"observed_at"`
		ReceivedAt    time.Time      `json:"received_at"`
		Position      int64          `json:"position"`
		Scope         jsontext.Value `json:"scope"`
		Ruleset       string         `json:"ruleset"`
		ContentHash   string         `json:"content_hash"`
		ObservationID uuid.UUID      `json:"observation_id"`
		Facts         jsontext.Value `json:"facts"`
	}{entry.ObservedAt, entry.ReceivedAt, entry.Position, scope, facts.Ruleset, entry.ContentHash, id, facts.Data})
	if err != nil {
		return err
	}
	for _, address := range addresses {
		origin, err := catalog.HarvestOrigin(address.Url)
		if err != nil || !matchesV2Address(domain, origin, entry.SourceKey) {
			continue
		}
		scopeKey := v2ScopeHash(v2ScopeHash(address.ID.String()+"\x00"+entry.ConditionKey) + ":" + entry.Section)
		if err := q.PutSiteWebV2Coverage(ctx, dbgen.PutSiteWebV2CoverageParams{SiteID: address.SiteID, AddressID: address.ID,
			SourceKey: entry.SourceKey, Capability: capability, ScopeKey: scopeKey,
			ObservedAt: timestamp(entry.ObservedAt), LastResult: confirmation, AddressFrom: address.EffectiveFrom}); err != nil {
			return err
		}
		if err := putV2SiteFacts(ctx, q, address, entry, id, facts, capability, scopeKey, scope); err != nil {
			return err
		}
		if address.Current {
			if err := q.PutSiteWebV2Current(ctx, dbgen.PutSiteWebV2CurrentParams{SiteID: address.SiteID, AddressID: address.ID,
				SourceKey: entry.SourceKey, Section: entry.Section, ConditionKey: entry.ConditionKey, Position: entry.Position,
				ObservationID: id, ObservedAt: timestamp(entry.ObservedAt), Ruleset: facts.Ruleset, Facts: facts.Data}); err != nil {
				return err
			}
		}
	}
	return nil
}

func v2OriginKeys(key string) ([]string, error) {
	u, err := url.Parse(key)
	if err != nil || u.Host == "" {
		return nil, errProtocol
	}
	keys := []string{key}
	if ip, err := netip.ParseAddr(u.Hostname()); err == nil && ip.Is4() {
		// Harvest unwraps IPv4-mapped IPv6. Site addresses retain their URL spelling.
		mapped := netip.AddrFrom16(ip.As16()).String()
		if port := u.Port(); port != "" {
			u.Host = net.JoinHostPort(mapped, port)
		} else {
			u.Host = "[" + mapped + "]"
		}
		keys = append(keys, u.String())
	}
	return keys, nil
}

func matchesV2Address(domain bool, origin, key string) bool {
	if !domain {
		return origin == key
	}
	u, err := url.Parse(origin)
	return err == nil && u.Hostname() == key
}

func putV2SiteFacts(ctx context.Context, q *dbgen.Queries, address dbgen.SiteWebV2PeriodsRow, entry v2Result,
	id uuid.UUID, facts compact, capability, scopeKey string, scope []byte) error {
	observed := timestamp(entry.ObservedAt)
	previous, err := q.SiteWebV2PreviousFacts(ctx, dbgen.SiteWebV2PreviousFactsParams{
		AddressID: address.ID, SourceKey: entry.SourceKey, Capability: capability, ScopeKey: scopeKey,
		AddressFrom: address.EffectiveFrom, ObservedAt: observed, Position: entry.Position,
	})
	if err != nil {
		return err
	}
	prior := make(map[string]dbgen.SiteWebV2PreviousFactsRow, len(previous))
	for _, fact := range previous {
		prior[fact.FactKey] = fact
	}
	var keys []string
	for key := range facts.Facts {
		keys = append(keys, key)
	}
	if !entry.incomplete() {
		for key := range prior {
			if _, present := facts.Facts[key]; !present {
				keys = append(keys, key)
			}
		}
	}
	slices.Sort(keys)
	added := make(map[string]jsontext.Value)
	for _, key := range keys {
		value := facts.Facts[key]
		last, found := prior[key]
		if len(value) == 0 {
			value = jsontext.Value("null")
		}
		if found && sameParams(last.Value, value) {
			continue
		}
		action := "baseline"
		if found {
			action = "change"
		}
		if string(value) == "null" {
			action = "withdrawn"
		}
		count, err := q.AddSiteWebV2Change(ctx, dbgen.AddSiteWebV2ChangeParams{ID: uuid.NewV7(), SiteID: address.SiteID,
			AddressID: address.ID, AddressFrom: address.EffectiveFrom, SourceKey: entry.SourceKey, Purpose: address.Kind,
			Capability: capability, ScopeKey: scopeKey, Scope: scope, FactKey: key, EventKind: action, PriorValue: last.Value,
			Value: value, Ruleset: facts.Ruleset, PriorRuleset: last.Ruleset, ObservationID: id, Position: entry.Position,
			ContentHash: entry.ContentHash, ObservedAt: observed, ReceivedAt: timestamp(entry.ReceivedAt)})
		if err != nil {
			return err
		}
		if count != 0 {
			added[key] = value
		}
	}
	if len(added) == 0 {
		return nil
	}
	// A delayed observation can become the predecessor of an event we have
	// already recorded in the same period.
	following, err := q.SiteWebV2NextFacts(ctx, dbgen.SiteWebV2NextFactsParams{
		AddressID: address.ID, SourceKey: entry.SourceKey, Capability: capability, ScopeKey: scopeKey,
		AddressFrom: address.EffectiveFrom, AddressUntil: address.EffectiveUntil, ObservedAt: observed, Position: entry.Position,
	})
	if err != nil {
		return err
	}
	for _, next := range following {
		value, found := added[next.FactKey]
		if !found {
			continue
		}
		if sameParams(next.Value, value) {
			if err := q.RemoveRedundantSiteWebV2Change(ctx, next.ID); err != nil {
				return err
			}
			continue
		}
		action := "change"
		if string(next.Value) == "null" {
			action = "withdrawn"
		}
		if err := q.RelateSiteWebV2Change(ctx, dbgen.RelateSiteWebV2ChangeParams{
			ID: next.ID, PriorValue: value, PriorRuleset: facts.Ruleset, EventKind: action,
		}); err != nil {
			return err
		}
	}
	return nil
}
