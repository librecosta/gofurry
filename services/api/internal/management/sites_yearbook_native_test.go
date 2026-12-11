package management

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
)

func checkNativeSitesYearbookSections(t *testing.T, ctx context.Context, pool *pgxpool.Pool, get func(string, string, int, any) string) {
	t.Helper()
	_, err := pool.Exec(ctx, `
INSERT INTO sites(id,public_id,slug,status,content_rating,operating_status,primary_category,published_at,first_published_at)
 SELECT uuidv7(),'b005'||lpad(i::text,12,'0'),'yearbook-discovery-'||i,'published',
  CASE WHEN i=15 THEN 'nsfw' ELSE 'sfw' END,'active','community','2024-12-01Z','2021-01-01Z'::timestamptz+i*interval '1 day'
 FROM generate_series(1,15) i;
INSERT INTO site_localizations(site_id,locale,name,summary)
 SELECT id,'en','Native yearbook fixture '||slug,'' FROM sites WHERE public_id LIKE 'b005%';
INSERT INTO site_localizations(site_id,locale,name,summary)
 SELECT id,'en','Closed site fixture','' FROM sites WHERE public_id='b004000000000011';
UPDATE sites SET logo_asset_key='sites/logos/'||repeat('b',64)||'.webp' WHERE public_id='b004000000000011';
INSERT INTO site_interaction_days(site_id,utc_day,detail_views,outbound_clicks)
 SELECT id,'2024-02-29',CASE WHEN content_rating='sfw' THEN 3 ELSE 70 END,0
 FROM sites WHERE public_id IN ('b004000000000011','b004000000000012');
INSERT INTO site_operating_history(site_id,previous_status,operating_status,effective_on,confirmed_at,actor)
 SELECT id,'active','suspended','2021-12-31','2022-01-03Z','Native fixture'
 FROM sites WHERE public_id='b005000000000001';
WITH observed AS (
 SELECT s.id,a.id AS address_id,p.effective_from,a.url,sample.*,
  jsonb_build_object('origin',a.url,'hostname',split_part(a.url,'//',2),'verified',true,
   'not_before','2024-01-01T00:00:00Z','not_after','2024-03-03T00:00:00Z','certificate_sha256',repeat('c',64),
   'spki_sha256',repeat('d',64),'connection_tls_version','TLS 1.3') AS certificate
 FROM sites s JOIN site_addresses a ON a.site_id=s.id JOIN site_address_periods p ON p.address_id=a.id
 JOIN (VALUES ('old','c','tls','web.tls','2024-02-29 18:00Z'),('old','d','tls','web.tls','2024-02-29 02:00Z'),
 ('old','e','http','web.http','2024-02-29 09:00Z'),('old','f','rdap','web.rdap','2024-02-29 05:00Z'),
 ('second','1','http','web.http','2024-02-29 22:00Z'),('new','2','http','web.http','2025-02-10 02:00Z'))
 sample(host,scope,section,cap,day) ON a.url LIKE 'https://'||sample.host||'.%'
 WHERE s.public_id='b004000000000011'
)
INSERT INTO site_web_v2_coverage(site_id,address_id,address_from,source_key,capability,scope_key,month,day_mask,first_confirmed_at,last_confirmed_at,last_result)
 SELECT id,address_id,effective_from,CASE WHEN section='rdap' THEN split_part(url,'//',2) ELSE url END,cap,repeat(scope,64),
  date_trunc('month',day::timestamptz AT TIME ZONE 'UTC')::date,
  1::bigint<<(extract(day FROM day::timestamptz AT TIME ZONE 'UTC')::int-1),day::timestamptz,day::timestamptz,
  jsonb_build_object('observed_at',day::timestamptz,'scope',jsonb_build_object('egress_region',scope,'dimensions',jsonb_build_object('section',section)),
  'facts',CASE section WHEN 'tls' THEN jsonb_build_object('tls.certificate',CASE WHEN scope='c' THEN certificate ELSE certificate||'{"connection_tls_version":"TLS 1.2"}' END)
  WHEN 'rdap' THEN '{"rdap.registration":{"domain":"yearbook-fixture.example.com","source":"iana_bootstrap","registrar":{"iana_id":"9","name":"Fixture Registrar"}}}'::jsonb
  ELSE jsonb_build_object('http.response',jsonb_build_object('origin',url,'status',200),
   'tech.detected.'||CASE WHEN scope='e' THEN 'cloudflare' ELSE 'netlify' END,
   jsonb_build_object('id',CASE WHEN scope='e' THEN 'cloudflare' ELSE 'netlify' END,'category','edge_hosting','confidence','high','evidence',jsonb_build_array('verified')),
   'tech.detected.nginx', '{"id":"nginx","category":"server","confidence":"low","evidence":["verified"]}'::jsonb) END)
 FROM observed;
INSERT INTO site_web_v2_coverage(site_id,address_id,address_from,source_key,capability,scope_key,month,day_mask,first_confirmed_at,last_confirmed_at)
 SELECT a.site_id,a.id,p.effective_from,a.url,'web.http',repeat('9',64),'2024-02-01',1::bigint<<28,'2024-02-29 19:00Z','2024-02-29 19:00Z'
 FROM site_addresses a JOIN site_address_periods p ON p.address_id=a.id WHERE a.url='https://old.yearbook-fixture.example.com';
INSERT INTO site_web_v2_changes(id,site_id,address_id,address_from,purpose,source_key,capability,scope_key,scope,fact_key,event_kind,
 value,ruleset,prior_ruleset,observation_id,position,content_hash,observed_at,received_at)
 SELECT uuidv7(),a.site_id,a.id,p.effective_from,'primary',a.url,'web.http',repeat(q.scope,64),'{"egress_region":"jp","dimensions":{"section":"html"}}',
 'tech.detected.'||q.tech,'baseline',jsonb_build_object('id',q.tech,'category','cms','confidence','high','evidence',jsonb_build_array('verified')),
 'gofurry-evidence-1','',uuidv7(),1,repeat('a',64),'2023-12-27Z','2023-12-27Z'
 FROM site_addresses a JOIN site_address_periods p ON p.address_id=a.id CROSS JOIN (VALUES ('9','wordpress'),('8','ghost')) q(scope,tech)
 WHERE a.url='https://old.yearbook-fixture.example.com';
INSERT INTO site_web_v2_changes(id,site_id,address_id,address_from,purpose,source_key,capability,scope_key,scope,fact_key,event_kind,
 prior_value,value,ruleset,prior_ruleset,observation_id,position,content_hash,observed_at,received_at)
 SELECT uuidv7(),a.site_id,a.id,p.effective_from,'primary',a.url,'web.http',repeat('f',64),'{"egress_region":"jp","dimensions":{"section":"http"}}',
 'http.response','change',jsonb_build_object('origin',a.url,'status',200),jsonb_build_object('origin',a.url,'status',201),
 'gofurry-evidence-1','gofurry-evidence-1',uuidv7(),100+i,repeat('a',64),
 '2025-01-01Z'::timestamptz+i*interval '1 day','2025-01-01Z'::timestamptz+i*interval '1 day'
 FROM site_addresses a JOIN site_address_periods p ON p.address_id=a.id CROSS JOIN generate_series(0,13) i
 WHERE a.url='https://new.yearbook-fixture.example.com';`)
	siteMust(t, err)

	var overview catalog.SitesYearbook
	var entries struct {
		Total int
		After string
		Items []struct{ PublicID, Name, Operating, At string }
	}
	get("/sfw/sites/yearbook?year=2021", "NSFW", 200, &overview)
	get("/sfw/sites/yearbook/discoveries?year=2021&locale=zh", "NSFW", 200, &entries)
	if overview.Metrics.Added != 14 || entries.Total != 14 || len(entries.Items) != 12 ||
		entries.Items[0].PublicID != "b005000000000014" || entries.Items[0].Name == "" || !sameYearbookInstant(entries.Items[0].At, time.Date(2021, 1, 15, 0, 0, 0, 0, time.UTC)) || entries.After == "" {
		t.Fatalf("discoveries disagree with first-publication evidence: %+v %+v", overview.Metrics, entries)
	}
	next := "/sites/yearbook/discoveries?year=2021&locale=zh&after=" + entries.After
	get("/preview"+next, "NSFW", 400, nil)
	get("/sfw"+next+"&category=technical", "", 400, nil)
	entries.After = ""
	get("/sfw"+next, "SFW", 200, &entries)
	if len(entries.Items) != 2 || entries.After != "" || entries.Items[0].PublicID != "b005000000000002" {
		t.Fatalf("discoveries page overlap or lost rows: %+v", entries)
	}
	if cache := get("/preview/sites/yearbook/discoveries?year=2021", "NSFW", 200, &entries); cache != "private, no-store" || entries.Total != 15 {
		t.Fatalf("opt-in discoveries: %+v (%s)", entries, cache)
	}
	get("/sfw/sites/yearbook/discoveries?year=2024", "", 200, &entries)
	if entries.Total != 1 || entries.Items[0].Operating != "closed" {
		t.Fatalf("published closed archive absent from discoveries: %+v", entries)
	}
	var landscape struct {
		Sites                 int
		Categories, Operating map[string]int
	}
	get("/sfw/sites/yearbook/landscape?year=2021", "", 200, &landscape)
	if landscape.Sites != 14 || landscape.Categories["community"] != 14 || landscape.Operating[""] != 14 || landscape.Operating["active"] != 0 {
		t.Fatalf("landscape substituted current status or used a later confirmation: %+v", landscape)
	}
	landscape.Operating = nil
	get("/sfw/sites/yearbook/landscape?year=2024", "", 200, &landscape)
	if landscape.Sites != 1 || landscape.Operating["closed"] != 1 {
		t.Fatalf("landscape lost a confirmed historical state: %+v", landscape)
	}
	var infra struct {
		Sites, HTTPS, VerifiedTLS, TLSObserved, TechnologySites, RDAPSites int
		TLSVersions                                                        map[string]int
		Technologies                                                       map[string]map[string]int
		Registrars                                                         map[string]struct {
			Name  string
			Sites int
		}
	}
	get("/sfw/sites/yearbook/infrastructure?year=2024", "NSFW", 200, &infra)
	if infra.Sites != 1 || infra.HTTPS != 1 || infra.VerifiedTLS != 1 || infra.TLSObserved != 1 || infra.TLSVersions["TLS 1.3"] != 1 ||
		infra.TLSVersions["TLS 1.2"] != 0 || infra.TechnologySites != 1 || infra.Technologies["edge_hosting"]["cloudflare"] != 1 ||
		infra.Technologies["edge_hosting"]["netlify"] != 0 || infra.Technologies["server"]["nginx"] != 0 || infra.Technologies["cms"]["wordpress"] != 1 ||
		infra.Technologies["cms"]["ghost"] != 0 || infra.RDAPSites != 1 ||
		infra.Registrars["9"].Name != "Fixture Registrar" {
		t.Fatalf("infrastructure selected invalid or incompatible facts: %+v", infra)
	}
	get("/sfw/sites/yearbook/infrastructure?year=2022", "NSFW", 200, &infra)
	if infra.Sites != 0 || infra.VerifiedTLS != 0 || infra.RDAPSites != 0 {
		t.Fatalf("evidence leaked between years: %+v", infra)
	}
	var coverage map[string]struct {
		Sites         int
		SiteDays      int `json:"site_days"`
		From, Through string
	}
	get("/sfw/sites/yearbook/observation?year=2024", "", 200, &coverage)
	if http := coverage["web.http"]; http.Sites != 1 || http.SiteDays != 1 || http.From != "2024-02-29" || http.Through != http.From ||
		coverage["web.tls"].SiteDays != 1 || coverage["web.rdap"].SiteDays != 1 {
		t.Fatalf("capability coverage duplicated scope/address or lost leap day: %+v", coverage)
	}
	var changes struct {
		Total, Sites int
		After        string
		Items        []struct{ ID, At, Category, EffectiveOn, ConfirmedAt string }
	}
	get("/sfw/sites/yearbook/changes?year=2024", "", 200, &changes)
	if changes.Total != 2 || changes.Sites != 1 || changes.Items[0].Category != "address" || changes.Items[1].Category != "operating" ||
		changes.Items[1].EffectiveOn != "2024-02-29" || changes.Items[1].ConfirmedAt != "2024-03-15T00:00:00+00:00" &&
		!sameYearbookInstant(changes.Items[1].ConfirmedAt, time.Date(2024, 3, 15, 0, 0, 0, 0, time.UTC)) {
		t.Fatalf("operating/address chronology lost effective or confirmation time: %+v", changes)
	}
	get("/sfw/sites/yearbook/changes?year=2025&category=technical", "", 200, &changes)
	if changes.Total != 14 || changes.Sites != 1 || len(changes.Items) != 12 || changes.After == "" {
		t.Fatalf("technical changes were not bounded and counted: %+v", changes)
	}
	get("/sfw/sites/yearbook/changes?year=2025&category=address&after="+changes.After, "", 400, nil)
	get("/sfw/sites/yearbook/changes?year=2025&category=technical&after="+changes.After, "", 200, &changes)
	if len(changes.Items) != 2 || changes.Items[0].Category != "technical" {
		t.Fatalf("technical changes pagination lost rows: %+v", changes)
	}
	var attention struct {
		Views, Clicks *int
		ViewLeaders   []struct {
			LogoURL string `json:"logo_url"`
			LogoKey string `json:"logo_asset_key"`
		} `json:"view_leaders"`
	}
	get("/sfw/sites/yearbook/attention?year=2024", "NSFW", 200, &attention)
	if attention.Views == nil || *attention.Views != 3 || attention.Clicks == nil || *attention.Clicks != 0 {
		t.Fatalf("SFW attention or real zero clicks was lost: %+v", attention)
	}
	if len(attention.ViewLeaders) != 1 || attention.ViewLeaders[0].LogoKey != "" ||
		attention.ViewLeaders[0].LogoURL != "https://media.yearbook.test/sites/logos/"+strings.Repeat("b", 64)+".webp" {
		t.Fatalf("expected only the public logo URL for a ranked site: %+v", attention.ViewLeaders)
	}
	get("/preview/sites/yearbook/attention?year=2024", "NSFW", 200, &attention)
	if attention.Views == nil || *attention.Views != 73 {
		t.Fatalf("opt-in attention excluded published NSFW: %+v", attention)
	}
	get("/sfw/sites/yearbook/attention?year=2021", "", 200, &attention)
	if attention.Views != nil || attention.Clicks != nil {
		t.Fatalf("unrecorded attention was presented as zero: %+v", attention)
	}
	now := time.Now().UTC()
	get(fmt.Sprintf("/sfw/sites/yearbook?year=%d", now.Year()), "", 200, &overview)
	if !overview.Current || len(overview.Coverage.Days) != now.YearDay() || overview.Coverage.Days[len(overview.Coverage.Days)-1].Day != now.Format(time.DateOnly) {
		t.Fatalf("current coverage included future dates: %+v", overview.Metrics)
	}
	_, err = pool.Exec(ctx, `UPDATE sites SET status='archived',published_at=NULL,archived_at=now() WHERE public_id='b005000000000015'`)
	siteMust(t, err)
	get("/preview/sites/yearbook/discoveries?year=2021", "NSFW", 200, &entries)
	if entries.Total != 14 {
		t.Fatalf("archived site remained in historical discoveries: %+v", entries)
	}
}

func sameYearbookInstant(value string, expected time.Time) bool {
	actual, err := time.Parse(time.RFC3339, value)
	return err == nil && actual.Equal(expected)
}
