package catalog

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"uuid"

	"golang.org/x/net/publicsuffix"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type sitesInfrastructure struct {
	Sites           int                       `json:"sites"`
	HTTPS           int                       `json:"https"`
	VerifiedTLS     int                       `json:"verified_tls"`
	TLSObserved     int                       `json:"tls_observed"`
	TLSVersions     map[string]int            `json:"tls_versions"`
	TechnologySites int                       `json:"technology_sites"`
	Technologies    map[string]map[string]int `json:"technologies"`
	DomainSuffixes  map[string]int            `json:"domain_suffixes"`
	RDAPSites       int                       `json:"rdap_sites"`
	Registrars      map[string]registrarCount `json:"registrars"`
}

type registrarCount struct {
	Name  string `json:"name"`
	Sites int    `json:"sites"`
}

type infrastructureSite struct {
	evidence, https, tls, verified, registration bool
	version, suffix, registrarID, registrar      string
	technologies                                 map[string]string
}

func sitesYearbookInfrastructure(ctx context.Context, q *dbgen.Queries, year int32) (sitesInfrastructure, error) {
	rows, err := q.SitesYearbookInfrastructure(ctx, year)
	if err != nil {
		return sitesInfrastructure{}, err
	}
	out := sitesInfrastructure{
		TLSVersions: map[string]int{}, Technologies: map[string]map[string]int{},
		DomainSuffixes: map[string]int{}, Registrars: map[string]registrarCount{},
	}
	var site infrastructureSite
	var id uuid.UUID
	for _, row := range rows {
		if id != row.SiteID {
			if id != uuid.Nil() {
				out.add(site)
			}
			id = row.SiteID
			site = infrastructureSite{technologies: map[string]string{}}
		}
		if err := site.record(row); err != nil {
			return sitesInfrastructure{}, err
		}
	}
	if id != uuid.Nil() {
		out.add(site)
	}
	return out, nil
}

func (s *infrastructureSite) record(row dbgen.SitesYearbookInfrastructureRow) error {
	address, err := url.Parse(row.Url)
	if err != nil || address.Hostname() == "" {
		return nil
	}
	host := address.Hostname()
	_, ipErr := netip.ParseAddr(host)
	origin, err := HarvestOrigin(row.Url)
	if err != nil {
		return nil
	}
	domainScope := row.Section == "dns" || row.Section == "rdap"
	if (domainScope && row.SourceKey != host) || (!domainScope && row.SourceKey != origin) {
		return nil
	}
	var facts map[string]jsontext.Value
	if err := json.Unmarshal(row.Facts, &facts); err != nil {
		return err
	}
	if len(facts) == 0 {
		return nil
	}
	s.evidence = true
	if ipErr != nil && strings.Contains(host, ".") {
		s.suffix, _ = publicsuffix.PublicSuffix(host)
	}
	switch row.Section {
	case "rdap":
		s.recordRDAP(host, facts["rdap.registration"])
	case "tls":
		value := facts["tls.certificate"]
		s.tls = len(value) > 0
		if fact, ok := infrastructurePublicFact(row, "tls.certificate", value, host); ok {
			s.verified, s.https, s.version = true, true, fact.TLSVersion
		}
	case "http", "html":
		if row.Section == "http" {
			value := facts["http.response"]
			if _, ok := infrastructurePublicFact(row, "http.response", value, host); ok {
				var response struct {
					FinalURL string `json:"final_url"`
				}
				_ = json.Unmarshal(value, &response)
				final, _ := url.Parse(response.FinalURL)
				s.https = s.https || address.Scheme == "https" ||
					final != nil && final.Scheme == "https" && strings.EqualFold(final.Hostname(), host)
			}
		}
		for key, value := range facts {
			if !strings.HasPrefix(key, "tech.detected.") {
				continue
			}
			if fact, ok := infrastructurePublicFact(row, key, value, host); ok && fact.Category != "" {
				s.technologies[fact.Technology] = fact.Category
			}
		}
	}
	return nil
}

func infrastructurePublicFact(row dbgen.SitesYearbookInfrastructureRow, key string, value jsontext.Value, host string) (SiteTechnology, bool) {
	return publicTechnology(dbgen.SiteTechnologyRow{FactKey: key, Value: value, ExternalKey: row.SourceKey,
		ObservedAt: row.ObservedAt, LastObservedAt: row.ObservedAt}, host)
}

func (s *infrastructureSite) recordRDAP(host string, data jsontext.Value) {
	var v struct {
		Domain    string `json:"domain"`
		Source    string `json:"source"`
		Registrar struct {
			ID   string `json:"iana_id"`
			Name string `json:"name"`
		} `json:"registrar"`
	}
	if json.Unmarshal(data, &v) != nil || v.Source != "iana_bootstrap" || v.Domain == "" ||
		(host != v.Domain && !strings.HasSuffix(host, "."+v.Domain)) {
		return
	}
	s.registration = true
	if id, err := strconv.ParseUint(v.Registrar.ID, 10, 32); err == nil && id != 0 {
		s.registrarID, s.registrar = strconv.FormatUint(id, 10), v.Registrar.Name
	}
}

func (out *sitesInfrastructure) add(site infrastructureSite) {
	if !site.evidence {
		return
	}
	out.Sites++
	if site.https {
		out.HTTPS++
	}
	if site.tls {
		out.TLSObserved++
	}
	if site.verified {
		out.VerifiedTLS++
	}
	if site.version != "" {
		out.TLSVersions[site.version]++
	}
	if len(site.technologies) > 0 {
		out.TechnologySites++
	}
	for id, category := range site.technologies {
		if out.Technologies[category] == nil {
			out.Technologies[category] = map[string]int{}
		}
		out.Technologies[category][id]++
	}
	if site.suffix != "" {
		out.DomainSuffixes[site.suffix]++
	}
	if site.registration {
		out.RDAPSites++
	}
	if site.registrarID != "" {
		group := out.Registrars[site.registrarID]
		if group.Name == "" {
			group.Name = site.registrar
		}
		group.Sites++
		out.Registrars[site.registrarID] = group
	}
}
