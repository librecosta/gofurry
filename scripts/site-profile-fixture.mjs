export const profileID = '0000000000001001'

export function profileFixtureSQL(mode) {
  if (mode !== 'SFW' && mode !== 'PREVIEW') throw new Error('Invalid profile fixture mode')
  const fixtures = `
UPDATE sites SET secondary_categories=ARRAY['knowledge'],navigation_tags=ARRAY['forum','wiki'] WHERE public_id='${profileID}';
INSERT INTO site_addresses (id,site_id,kind,url)
 SELECT uuidv7(),id,'alternate','https://mirror.field-guide.example.com/browse?view=community' FROM sites WHERE public_id='${profileID}';
INSERT INTO site_addresses (id,site_id,kind,url)
 SELECT uuidv7(),id,'alternate','https://backup.field-guide.example.com/archives' FROM sites WHERE public_id='${profileID}';
INSERT INTO site_addresses (id,site_id,kind,url)
 SELECT uuidv7(),id,'alternate','https://field-guide.example.com/private?token=PRIVATE-FIXTURE' FROM sites WHERE public_id='${profileID}';
`
  if (mode === 'PREVIEW') return fixtures
  return fixtures + `
UPDATE sites SET content_rating='unreviewed' WHERE public_id='0000000000001027';
UPDATE site_localizations SET body='PRIVATE-LEGACY-BODY'
 WHERE site_id=(SELECT id FROM sites WHERE public_id='0000000000001027');
WITH target AS (
 SELECT s.id AS site_id,a.id AS address_id FROM sites s JOIN site_addresses a ON a.site_id=s.id AND a.kind='primary'
 WHERE s.public_id='${profileID}'
), facts(section,facts,ruleset) AS (
 VALUES ('http','{"http.response":{"origin":"https://field-guide.example.com","status":200,"final_url":"https://other.example/?secret=PRIVATE-FIXTURE"}}'::jsonb,'web-passive-1'),
 ('html','{
  "tech.detected.astro":{"id":"astro","category":"framework","confidence":"high","evidence":["generator:astro"]},
  "tech.detected.cloudflare":{"id":"cloudflare","category":"edge_hosting","confidence":"high","evidence":["header.cf-ray"]},
  "tech.detected.vercel":{"id":"vercel","category":"edge_hosting","confidence":"high","evidence":["header.x-vercel-id"]},
  "tech.detected.wordpress":{"id":"wordpress","category":"cms","confidence":"medium","evidence":["generator:wordpress"]},
  "tech.detected.nginx":{"id":"nginx","category":"server","confidence":"medium","evidence":["header.server"]},
  "tech.detected.ghost":{"id":"ghost","category":"cms","confidence":"low","evidence":["generator:ghost"]},
  "rdap.registration":{"contact":"PRIVATE-FIXTURE"}
 }'::jsonb,'web-passive-1'),
 ('tls',jsonb_build_object('tls.certificate',jsonb_build_object('origin','https://field-guide.example.com','hostname','field-guide.example.com',
  'verified',true,'certificate_sha256',repeat('a',64),'spki_sha256',repeat('b',64),'not_before',now()-interval '10 days',
  'not_after',now()+interval '30 days','connection_tls_version','TLS 1.3','issuer','PRIVATE-FIXTURE')),'gofurry-evidence-1')
), current AS (
 INSERT INTO site_web_v2_current(site_id,address_id,source_key,section,condition_key,position,observation_id,observed_at,ruleset,facts)
 SELECT t.site_id,t.address_id,'https://field-guide.example.com',f.section,'{}',1,uuidv7(),now(),f.ruleset,f.facts
 FROM target t CROSS JOIN facts f RETURNING *
)
INSERT INTO site_web_v2_changes(id,site_id,address_id,address_from,purpose,source_key,capability,scope_key,scope,
 fact_key,event_kind,value,ruleset,prior_ruleset,observation_id,position,content_hash,observed_at,received_at)
SELECT uuidv7(),c.site_id,c.address_id,p.effective_from,'primary',c.source_key,'web.http',repeat('b',64),
 '{"egress_region":"cn","dimensions":{"section":"html"}}','tech.detected.astro','baseline',c.facts->'tech.detected.astro',
 c.ruleset,'',c.observation_id,c.position,repeat('a',64),c.observed_at,c.observed_at
FROM current c JOIN site_address_periods p ON p.address_id=c.address_id AND p.effective_until IS NULL
WHERE c.facts ? 'tech.detected.astro';
`
}
