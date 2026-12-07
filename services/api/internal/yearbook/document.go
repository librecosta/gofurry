package yearbook

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"maps"
	"math/bits"
	"net"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const (
	algorithm = 3
	minDays   = 14
	minSpan   = 28
)

type Name struct {
	Locale string `json:"locale"`
	Name   string `json:"name"`
}

type DateRange struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type CoverageSource struct {
	Host       string   `json:"host"`
	Capability string   `json:"capability"`
	Scopes     int      `json:"scopes"`
	Regions    []string `json:"regions,omitempty"`
}

type Coverage struct {
	PeriodStart    string           `json:"period_start"`
	PeriodEnd      string           `json:"period_end"`
	RecordedFrom   string           `json:"recorded_from,omitempty"`
	RecordedTo     string           `json:"recorded_to,omitempty"`
	Days           int              `json:"days"`
	PeriodDays     int              `json:"period_days"`
	PartialYear    bool             `json:"partial_year"`
	Months         [12]uint32       `json:"months"`
	Unknown        []DateRange      `json:"unknown"`
	Sources        []CoverageSource `json:"sources"`
	SourcesOmitted int              `json:"sources_omitted"`
}

type Fact struct {
	Kind       string          `json:"kind"`
	Value      string          `json:"value"`
	Previous   string          `json:"previous,omitempty"`
	Host       string          `json:"host"`
	Capability string          `json:"capability"`
	Vantage    string          `json:"vantage"`
	Dimension  string          `json:"dimension,omitempty"`
	Ruleset    string          `json:"ruleset"`
	Evidence   string          `json:"evidence"`
	Signals    []string        `json:"signals,omitempty"`
	Confidence string          `json:"confidence"`
	Detected   string          `json:"detected"`
	Observed   string          `json:"observed"`
	Reference  string          `json:"reference"`
	PriorKnown bool            `json:"prior_known,omitempty"`
	Operating  *OperatingEvent `json:"operating,omitempty"`
}

type OperatingEvent struct {
	EffectiveOn string            `json:"effective_on,omitempty"`
	ConfirmedAt string            `json:"confirmed_at"`
	Notes       map[string]string `json:"notes,omitempty"`
}

func (f Fact) MarshalJSONTo(enc *jsontext.Encoder) error {
	if f.Operating == nil {
		type observation Fact
		return json.MarshalEncode(enc, observation(f))
	}
	return json.MarshalEncode(enc, struct {
		Kind      string          `json:"kind"`
		Value     string          `json:"value"`
		Previous  string          `json:"previous"`
		Evidence  string          `json:"evidence"`
		Reference string          `json:"reference"`
		Operating *OperatingEvent `json:"operating"`
	}{f.Kind, f.Value, f.Previous, f.Evidence, f.Reference, f.Operating}, json.Deterministic(true))
}

type Document struct {
	Algorithm       int      `json:"algorithm"`
	Names           []Name   `json:"names"`
	Coverage        Coverage `json:"coverage"`
	Timeline        []Fact   `json:"timeline"`
	YearEnd         []Fact   `json:"year_end"`
	TimelineOmitted int      `json:"timeline_omitted"`
	YearEndOmitted  int      `json:"year_end_omitted"`
}

type scopeIdentity struct {
	address                   uuid.UUID
	period                    time.Time
	source, capability, scope string
}

type scopedFact struct {
	scopeIdentity
	key string
}

var (
	code = regexp.MustCompile(`^[a-z0-9][a-z0-9_.:-]{0,95}$`)
	hash = regexp.MustCompile(`^[0-9a-f]{64}$`)
	host = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$`)
)

func sourceHost(raw string) string {
	if strings.Contains(raw, "://") {
		u, err := url.Parse(raw)
		if err != nil || u.User != nil || (u.Scheme != "https" && u.Scheme != "http") {
			return ""
		}
		raw = u.Hostname()
	}
	raw = strings.ToLower(strings.TrimSuffix(raw, "."))
	if len(raw) > 253 || !host.MatchString(raw) || net.ParseIP(raw) != nil ||
		strings.HasSuffix(raw, ".local") || strings.HasSuffix(raw, ".internal") || strings.HasSuffix(raw, ".localhost") {
		return ""
	}
	return raw
}

func editorialNames(rows []dbgen.YearbookSiteNamesRow) []Name {
	names := make([]Name, 0, len(rows))
	for _, row := range rows {
		name := strings.TrimSpace(strings.Map(func(r rune) rune {
			if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) {
				return -1
			}
			return r
		}, row.Name))
		if (row.Locale == "zh" || row.Locale == "en") && name != "" && len([]rune(name)) <= 160 {
			names = append(names, Name{row.Locale, name})
		}
	}
	return names
}

func summarizeCoverage(start, end time.Time, rows []dbgen.YearbookCoverageRow) Coverage {
	c := Coverage{PeriodStart: day(start), PeriodEnd: day(end), PeriodDays: int(end.Sub(start).Hours() / 24),
		Unknown: []DateRange{}, Sources: []CoverageSource{}}
	type bySource struct{ host, capability string }
	sourceScopes := map[bySource]map[string]bool{}
	sourceRegions := map[bySource]map[string]bool{}
	for _, row := range rows {
		name := sourceHost(row.SourceKey)
		m := row.Month.Time
		if name == "" || !row.Month.Valid || m.Year() != start.Year() || row.DayMask <= 0 {
			continue
		}
		days := m.AddDate(0, 1, -1).Day()
		if row.DayMask >= int64(1)<<days {
			continue
		}
		mask := uint32(row.DayMask)
		if row.AddressFrom.Valid {
			// Migrated monthly rows can contain days outside their attributed period.
			for offset := range days {
				current := m.AddDate(0, 0, offset)
				if !current.AddDate(0, 0, 1).After(row.AddressFrom.Time) ||
					row.EffectiveUntil.Valid && !current.Before(row.EffectiveUntil.Time) {
					mask &^= 1 << offset
				}
			}
		}
		if mask == 0 {
			continue
		}
		c.Months[m.Month()-1] |= mask
		key := bySource{name, row.Capability}
		if sourceScopes[key] == nil {
			sourceScopes[key] = map[string]bool{}
			sourceRegions[key] = map[string]bool{}
		}
		sourceScopes[key][row.ScopeKey] = true
		if region := strings.ToLower(row.EgressRegion); code.MatchString(region) {
			sourceRegions[key][region] = true
		}
	}
	for _, mask := range c.Months {
		c.Days += bits.OnesCount32(mask)
	}
	for date := start; date.Before(end); date = date.AddDate(0, 0, 1) {
		if c.Months[date.Month()-1]&(uint32(1)<<(date.Day()-1)) != 0 {
			if c.RecordedFrom == "" {
				c.RecordedFrom = day(date)
			}
			c.RecordedTo = day(date)
			continue
		}
		if n := len(c.Unknown); n > 0 && c.Unknown[n-1].To == day(date.AddDate(0, 0, -1)) {
			c.Unknown[n-1].To = day(date)
		} else {
			c.Unknown = append(c.Unknown, DateRange{day(date), day(date)})
		}
	}
	c.PartialYear = c.RecordedFrom != day(start) || c.RecordedTo != day(end.AddDate(0, 0, -1))
	for key, scopes := range sourceScopes {
		c.Sources = append(c.Sources, CoverageSource{key.host, key.capability, len(scopes), slices.Sorted(maps.Keys(sourceRegions[key]))})
	}
	slices.SortFunc(c.Sources, func(a, b CoverageSource) int {
		return cmp.Or(cmp.Compare(a.Host, b.Host), cmp.Compare(a.Capability, b.Capability))
	})
	if len(c.Sources) > 24 {
		c.SourcesOmitted = len(c.Sources) - 24
		c.Sources = c.Sources[:24]
	}
	return c
}

type publicValue struct {
	text, material, confidence string
	signals                    []string
}

func technologyValue(key string, raw []byte) publicValue {
	var v struct {
		ID         string   `json:"id"`
		Confidence string   `json:"confidence"`
		Evidence   []string `json:"evidence"`
	}
	if json.Unmarshal(raw, &v) != nil || !code.MatchString(v.ID) || key != "tech.detected."+v.ID ||
		(v.Confidence != "high" && v.Confidence != "medium" && v.Confidence != "low") ||
		len(v.Evidence) < 1 || len(v.Evidence) > 3 {
		return publicValue{}
	}
	for _, signal := range v.Evidence {
		if !code.MatchString(signal) {
			return publicValue{}
		}
	}
	slices.Sort(v.Evidence)
	return publicValue{v.ID, v.ID, v.Confidence, slices.Compact(v.Evidence)}
}

func factValue(kind, key string, raw []byte) publicValue {
	switch kind {
	case "technology":
		return technologyValue(key, raw)
	case "http":
		var v struct {
			Origin string `json:"origin"`
			Final  string `json:"final_url"`
		}
		if json.Unmarshal(raw, &v) == nil {
			if final := sourceHost(v.Final); final != "" {
				return publicValue{final, final, "verified", nil}
			}
			if origin := sourceHost(v.Origin); origin != "" {
				return publicValue{origin, "", "verified", nil}
			}
		}
	case "dns":
		var v struct {
			Checksum string `json:"rrset_sha256"`
			Vantage  string `json:"vantage"`
		}
		if json.Unmarshal(raw, &v) == nil && v.Vantage == "recursive_doh" && hash.MatchString(v.Checksum) {
			return publicValue{v.Checksum[:16], v.Checksum, "verified", nil}
		}
	case "tls":
		var v struct {
			Verified bool   `json:"verified"`
			Cert     string `json:"certificate_sha256"`
			SPKI     string `json:"spki_sha256"`
		}
		if json.Unmarshal(raw, &v) == nil && v.Verified && hash.MatchString(v.Cert) && hash.MatchString(v.SPKI) {
			return publicValue{v.Cert[:16], v.Cert + v.SPKI, "verified", nil}
		}
	case "rdap":
		var v struct {
			Domain string `json:"domain"`
			Source string `json:"source"`
		}
		if json.Unmarshal(raw, &v) == nil && v.Source == "iana_bootstrap" {
			if domain := sourceHost(v.Domain); domain != "" {
				return publicValue{domain, domain, "verified", nil}
			}
		}
	}
	return publicValue{}
}

func classifyFact(row dbgen.YearbookFactsRow) (string, string, string) {
	var scope struct {
		Egress     string            `json:"egress_region"`
		Dimensions map[string]string `json:"dimensions"`
	}
	if json.Unmarshal(row.Scope, &scope) != nil || !hash.MatchString(row.ScopeKey) {
		return "", "", ""
	}
	scope.Egress = strings.ToLower(scope.Egress)
	if !code.MatchString(scope.Egress) {
		return "", "", ""
	}
	section := scope.Dimensions["section"]
	switch {
	case row.FactKey == "http.response" && row.Capability == "web.http" && section == "http":
		return "http", scope.Egress, ""
	case strings.HasPrefix(row.FactKey, "tech.detected.") && row.Capability == "web.http" && (section == "html" || section == "http"):
		return "technology", scope.Egress, section
	case row.FactKey == "dns.rrset" && row.Capability == "web.dns" && section == "dns":
		rr := scope.Dimensions["rrtype"]
		if slices.Contains([]string{"a", "aaaa", "caa", "cname", "mx", "ns", "soa", "txt"}, rr) {
			return "dns", scope.Egress, strings.ToUpper(rr)
		}
	case row.FactKey == "tls.certificate" && (row.Capability == "web.tls" || row.Capability == "web.http") && section == "tls":
		return "tls", scope.Egress, ""
	case row.FactKey == "rdap.registration" && row.Capability == "web.rdap" && section == "rdap":
		return "rdap", scope.Egress, ""
	}
	return "", "", ""
}

func publicFact(row dbgen.YearbookFactsRow, start time.Time) (Fact, publicValue, bool) {
	kind, vantage, dimension := classifyFact(row)
	name := sourceHost(row.SourceKey)
	value := factValue(kind, row.FactKey, row.Value)
	if name == "" || value.text == "" || value.confidence == "low" || !code.MatchString(row.Ruleset) ||
		!row.ObservedAt.Valid || row.ObservationID == uuid.Nil() || !hash.MatchString(row.ContentHash) {
		return Fact{}, publicValue{}, false
	}
	ref := sha256.Sum256([]byte(row.ObservationID.String() + row.ScopeKey + row.FactKey + row.ContentHash))
	fact := Fact{Kind: kind, Value: value.text, Host: name, Capability: row.Capability, Vantage: vantage, Dimension: dimension,
		Ruleset: row.Ruleset, Evidence: "verified_observation", Signals: value.signals, Confidence: value.confidence,
		Detected: instant(row.ObservedAt.Time), Observed: instant(row.ObservedAt.Time),
		Reference: hex.EncodeToString(ref[:10]), PriorKnown: row.ObservedAt.Time.Before(start)}
	return fact, value, true
}

type confirmation struct {
	ObservedAt    time.Time                 `json:"observed_at"`
	Position      int64                     `json:"position"`
	Scope         jsontext.Value            `json:"scope"`
	Ruleset       string                    `json:"ruleset"`
	ContentHash   string                    `json:"content_hash"`
	ObservationID uuid.UUID                 `json:"observation_id"`
	Facts         map[string]jsontext.Value `json:"facts"`
}

type timedFact struct {
	Fact
	at time.Time
}

func compareDetection(a, b timedFact) int {
	return cmp.Or(a.at.Compare(b.at), cmp.Compare(a.Kind, b.Kind), cmp.Compare(a.Reference, b.Reference))
}

func timelinePriority(kind string) int {
	switch kind {
	case "domain", "operating":
		return 0
	case "http":
		return 1
	case "technology":
		return 2
	default:
		return 3
	}
}

func factsForYear(doc *Document, rows []dbgen.YearbookFactsRow, snapshots []dbgen.YearbookConfirmationsRow,
	migrations []dbgen.YearbookPrimaryChangesRow, operating []dbgen.YearbookOperatingChangesRow, start, end time.Time) bool {
	type observedRules struct {
		at                time.Time
		position          int64
		current, previous string
	}
	latest := map[scopedFact]dbgen.YearbookFactsRow{}
	first := map[scopedFact]time.Time{}
	rules := map[scopeIdentity]observedRules{}
	timeline := []timedFact{}
	hasBaseline := false
	for _, row := range rows {
		scope := scopeIdentity{row.AddressID, row.EffectiveFrom.Time.UTC(), row.SourceKey, row.Capability, row.ScopeKey}
		key := scopedFact{scope, row.FactKey}
		at := row.ObservedAt.Time
		within := !at.Before(start) && at.Before(end)
		active := !row.EffectiveUntil.Valid || !row.EffectiveUntil.Time.Before(end)
		if within && active {
			latest[key] = row
		}
		prior := rules[scope]
		if !prior.at.Equal(at) || prior.position != row.Position {
			prior = observedRules{at, row.Position, row.Ruleset, prior.current}
			rules[scope] = prior
		}
		if row.EventKind == "withdrawn" {
			continue
		}
		fact, value, valid := publicFact(row, start)
		if !valid {
			continue
		}
		if row.FirstSeen.Valid {
			first[key] = row.FirstSeen.Time
		}
		if fact.Kind != "technology" && within {
			hasBaseline = true
		}
		if !within || fact.Kind == "rdap" {
			continue
		}
		before := factValue(fact.Kind, row.FactKey, row.PriorValue)
		if fact.Kind == "technology" {
			detector := row.PriorRuleset
			if detector == "" {
				detector = prior.previous
			}
			if detector != row.Ruleset || before.text != "" || value.confidence != "high" {
				continue
			}
		} else if row.EventKind != "change" || before.material == "" || value.material == "" || before.material == value.material {
			continue
		}
		fact.Previous = before.text
		timeline = append(timeline, timedFact{fact, at})
	}
	for _, row := range migrations {
		oldHost, newHost := sourceHost(row.PriorUrl), sourceHost(row.Url)
		if oldHost == "" || newHost == "" || oldHost == newHost {
			continue
		}
		at := instant(row.EffectiveFrom.Time)
		ref := sha256.Sum256([]byte(oldHost + "|" + newHost + "|" + at))
		fact := Fact{Kind: "domain", Value: newHost, Previous: oldHost, Host: newHost,
			Capability: "site.address", Vantage: "editorial", Ruleset: "site-address-1", Evidence: "primary_address_history",
			Confidence: "verified", Detected: at, Observed: at, Reference: hex.EncodeToString(ref[:10])}
		timeline = append(timeline, timedFact{fact, row.EffectiveFrom.Time})
	}
	for _, row := range operating {
		at := row.ConfirmedAt.Time
		event := OperatingEvent{ConfirmedAt: instant(at)}
		if row.EffectiveOn.Valid {
			at = row.EffectiveOn.Time
			event.EffectiveOn = day(at)
		}
		var notes map[string]string
		if json.Unmarshal(row.Notes, &notes) == nil {
			event.Notes = map[string]string{}
			for _, locale := range []string{"en", "zh"} {
				note := notes[locale]
				for i := range note {
					if i >= 160 {
						note = strings.TrimSpace(note[:i]) + "…"
						break
					}
				}
				if note != "" {
					event.Notes[locale] = note
				}
			}
		}
		ref := sha256.Sum256([]byte(row.ID.String()))
		fact := Fact{Kind: "operating", Value: row.OperatingStatus, Previous: row.PreviousStatus, Evidence: "editorial_confirmation",
			Reference: hex.EncodeToString(ref[:10]), Operating: &event}
		timeline = append(timeline, timedFact{fact, at})
	}
	slices.SortFunc(timeline, func(a, b timedFact) int {
		return cmp.Or(cmp.Compare(timelinePriority(a.Kind), timelinePriority(b.Kind)), compareDetection(b, a))
	})
	doc.TimelineOmitted = max(0, len(timeline)-40)
	timeline = timeline[:min(len(timeline), 40)]
	slices.SortFunc(timeline, compareDetection)
	doc.Timeline = make([]Fact, len(timeline))
	for i, event := range timeline {
		doc.Timeline[i] = event.Fact
	}

	confirmations := make(map[scopeIdentity]confirmation, len(snapshots))
	for _, row := range snapshots {
		var snap confirmation
		if json.Unmarshal(row.LastResult, &snap) != nil || snap.ObservedAt.Before(start) || !snap.ObservedAt.Before(end) {
			continue
		}
		scope := scopeIdentity{row.AddressID, row.EffectiveFrom.Time.UTC(), row.SourceKey, row.Capability, row.ScopeKey}
		active := !row.EffectiveUntil.Valid || !row.EffectiveUntil.Time.Before(end)
		if active {
			confirmations[scope] = snap
		}
		for name, value := range snap.Facts {
			factRow := dbgen.YearbookFactsRow{AddressID: row.AddressID, SourceKey: row.SourceKey,
				Capability: row.Capability, ScopeKey: row.ScopeKey, Scope: snap.Scope, FactKey: name,
				Value: value, ObservationID: snap.ObservationID, ObservedAt: stamp(snap.ObservedAt),
				Position: snap.Position, Ruleset: snap.Ruleset, ContentHash: snap.ContentHash}
			if fact, _, valid := publicFact(factRow, start); valid && fact.Kind != "technology" {
				hasBaseline = true
			}
			key := scopedFact{scope, name}
			if old, exists := latest[key]; active && (!exists || !laterThan(old, snap)) {
				latest[key] = factRow
			}
		}
	}

	// A complete confirmation can report the absence of a prior fact in its own period.
	type publicScope struct {
		address                               uuid.UUID
		kind, host, vantage, dimension, value string
	}
	observations := map[publicScope]timedFact{}
	for key, row := range latest {
		if snap, ok := confirmations[key.scopeIdentity]; ok {
			if _, present := snap.Facts[key.key]; !present && !laterThan(row, snap) {
				continue
			}
		}
		fact, _, valid := publicFact(row, start)
		if !valid || row.EventKind == "withdrawn" {
			continue
		}
		if seen := first[key]; !seen.IsZero() {
			fact.Detected = instant(seen)
			fact.PriorKnown = seen.Before(start)
		}
		dedupe := publicScope{address: row.AddressID, kind: fact.Kind, host: fact.Host, vantage: fact.Vantage, dimension: fact.Dimension}
		if fact.Kind == "technology" {
			dedupe.value = fact.Value
		}
		at := row.ObservedAt.Time
		if old, exists := observations[dedupe]; !exists || cmp.Or(at.Compare(old.at), cmp.Compare(fact.Reference, old.Reference)) > 0 {
			observations[dedupe] = timedFact{fact, at}
		}
	}
	ordered := slices.Collect(maps.Values(observations))
	slices.SortFunc(ordered, func(a, b timedFact) int {
		return cmp.Or(cmp.Compare(observationPriority(a.Kind), observationPriority(b.Kind)), b.at.Compare(a.at), cmp.Compare(a.Host, b.Host), cmp.Compare(a.Reference, b.Reference))
	})
	endFacts := make([]Fact, 0, min(len(ordered), 24))
	for _, entry := range ordered[:min(len(ordered), 24)] {
		endFacts = append(endFacts, entry.Fact)
	}
	doc.YearEnd, doc.YearEndOmitted = endFacts, max(0, len(ordered)-24)
	return hasBaseline
}

func observationPriority(kind string) int {
	switch kind {
	case "http", "tls":
		return 0
	case "technology":
		return 1
	default:
		return 2
	}
}

func laterThan(row dbgen.YearbookFactsRow, snap confirmation) bool {
	return row.ObservedAt.Time.After(snap.ObservedAt) ||
		row.ObservedAt.Time.Equal(snap.ObservedAt) && row.Position > snap.Position
}

func day(t time.Time) string     { return t.UTC().Format(time.DateOnly) }
func instant(t time.Time) string { return t.UTC().Format(time.RFC3339) }
