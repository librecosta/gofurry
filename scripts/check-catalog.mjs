import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer as createHTTPServer, request as proxyRequest } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { sitesFixtureSQL } from './sites-fixture.mjs'
import { profileFixtureSQL, profileID } from './site-profile-fixture.mjs'
import { collectionGame, gamesFixtureSQL, memberTwo } from './game-channel-fixture.mjs'
import { gameProfileFixtureSQL } from './game-profile-fixture.mjs'
import { gameCalendarFixtureSQL } from './game-calendar-fixture.mjs'

const serverOnly = process.argv.includes('--server-only')
const root = fileURLToPath(new URL('../', import.meta.url))
const webDir = join(root, 'apps', 'web')
const scratch = await mkdtemp(join(tmpdir(), 'gofurry-d1-'))
const name = 'gofurry-d1-' + randomUUID()
const processes = []
const edges = []
let container
let valkeyContainer
let cacheContainer
let paused = false
let valkeyPaused = false

function run(command, args, cwd = root, env = process.env, capture = false) {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit' })
  if (result.error || result.status !== 0) throw new Error(`${command} ${args[0]} failed`, { cause: result.error })
  return result.stdout?.trim()
}

function runAsync(command, args, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: 'inherit' })
    child.once('error', reject)
    child.once('close', code => code === 0 ? resolve() : reject(new Error(`${command} ${args[0]} failed`)))
  })
}

function launch(command, args, cwd, env) {
  const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'inherit', 'inherit'] })
  const exit = new Promise(resolve => { child.once('exit', resolve); child.once('error', resolve) })
  processes.push({ child, exit })
}

async function availablePort() {
  const listener = createServer()
  await new Promise((resolve, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolve))
  const { port } = listener.address()
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()))
  return port
}

async function waitFor(check, label, timeout = 25000) {
  const end = Date.now() + timeout
  do {
    try { if (await check()) return } catch { /* Service may still be starting. */ }
    await delay(250)
  } while (Date.now() < end)
  throw new Error(label + ' did not become ready')
}

async function status(url, expected) {
  const response = await fetch(url, { signal: AbortSignal.timeout(6500), redirect: 'manual' })
  await response.body?.cancel()
  return response.status === expected
}

// The fixture mimics the same-origin edge and replaces browser forwarding headers.
async function fixtureEdge(port, fixture) {
  const edge = createHTTPServer((incoming, response) => {
    const isInteraction = /^\/api\/v1\/sites\/[^/]+\/interactions(?:\?|$)/.test(incoming.url ?? '')
    const base = isInteraction ? fixture.api : fixture.web
    const headers = { ...incoming.headers }
    delete headers.forwarded
    delete headers['x-real-ip']
    delete headers['x-forwarded-for']
    if (isInteraction) headers['x-forwarded-for'] = incoming.socket.remoteAddress
    const upstream = proxyRequest(base, { path: incoming.url, method: incoming.method, headers }, result => {
      response.writeHead(result.statusCode, result.headers)
      result.pipe(response)
    })
    upstream.on('error', () => { if (!response.headersSent) response.writeHead(503); response.end() })
    incoming.pipe(upstream)
  })
  await new Promise((resolve, reject) => edge.once('error', reject).listen(port, '127.0.0.1', resolve))
  edges.push(edge)
}

async function observedAPI(port, fixture) {
  const listener = createHTTPServer((incoming, response) => {
    fixture.ssrPaths?.push(incoming.url?.split('?')[0])
    if (fixture.failPromotions && ['/api/v1/games/showcase', '/api/v1/advertising'].includes(incoming.url?.split('?')[0])) {
      response.writeHead(503)
      response.end()
      return
    }
    const headers = { ...incoming.headers }
    if (fixture.ssrClient) headers['x-gofurry-read-client'] = fixture.ssrClient
    const upstream = proxyRequest(fixture.api, { path: incoming.url, method: incoming.method, headers }, result => {
      response.writeHead(result.statusCode, result.headers)
      result.pipe(response)
    })
    upstream.on('error', () => { if (!response.headersSent) response.writeHead(503); response.end() })
    response.on('close', () => upstream.destroy())
    incoming.pipe(upstream)
  })
  await new Promise((resolve, reject) => listener.once('error', reject).listen(port, '127.0.0.1', resolve))
  edges.push(listener)
  return 'http://127.0.0.1:' + port
}

function yaml(database, databasePort, apiPort, user = 'postgres', webReadToken) {
  return `server:
  address: 127.0.0.1:${apiPort}
  trusted_proxies: [127.0.0.1]
${webReadToken ? `  web_read_token: ${webReadToken}
` : ''}logging:
  slow_request: 1s
search_suggestions:
  enabled: false
database:
  host: 127.0.0.1
  port: ${databasePort}
  name: ${database}
  user: ${user}
  password: ''
  ssl_mode: disable
  connect_timeout: 1s
  max_connections: 5
  min_connections: 0
  max_connection_lifetime: 30m
  max_connection_idle_time: 5m
`
}

try {
  container = run('docker', ['run', '--detach', '--name', name, '--label', 'gofurry-test=d1-catalog',
    '--env', 'POSTGRES_HOST_AUTH_METHOD=trust', '--publish', '127.0.0.1::5432',
    'postgres:18.7-trixie@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328'], root, process.env, true)
  const portText = run('docker', ['port', container, '5432/tcp'], root, process.env, true)
  const databasePort = Number(/^127\.0\.0\.1:(\d+)$/.exec(portText)?.[1])
  if (!databasePort) throw new Error('PostgreSQL fixture must be published on loopback only')
  await waitFor(() => spawnSync('docker', ['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], { stdio: 'ignore' }).status === 0, 'PostgreSQL fixture')
  const startValkey = role => run('docker', ['run', '--detach', '--name', name + '-valkey-' + role, '--label', 'gofurry-test=d2-navigation',
    '--publish', '127.0.0.1::6379', 'valkey/valkey:9.2.2@sha256:4f4df4329a2987d49cc51196136f523cbba2f8bd331cca23a7d85ca058e2d28d',
    'valkey-server', '--protected-mode', 'no', '--save', '', '--appendonly', 'no'], root, process.env, true)
  valkeyContainer = startValkey('state')
  cacheContainer = startValkey('cache')
  const cacheAddress = run('docker', ['port', cacheContainer, '6379/tcp'], root, process.env, true)
  if (!/^127\.0\.0\.1:\d+$/.test(cacheAddress)) throw new Error('Cache fixture must be published on loopback only')
  const valkeyAddress = run('docker', ['port', valkeyContainer, '6379/tcp'], root, process.env, true)
  if (!/^127\.0\.0\.1:\d+$/.test(valkeyAddress)) throw new Error('Valkey fixture must be published on loopback only')
  const valkeyPassword = randomBytes(32).toString('base64url')
  const [directive, valkeyUser, ...acl] = (await readFile(join(root, 'deploy', 'database', 'valkey.acl.example'), 'utf8')).trim().split(/\s+/)
  if (directive !== 'user') throw new Error('Invalid production Valkey ACL template')
  for (const instance of [cacheContainer, valkeyContainer]) {
    await waitFor(() => spawnSync('docker', ['exec', instance, 'valkey-cli', 'ping'], { stdio: 'ignore' }).status === 0, 'Valkey ready')
    const valkeyCLI = (...args) => run('docker', ['exec', instance, 'valkey-cli', ...args], root, process.env, true)
    if (valkeyCLI('ACL', 'SETUSER', valkeyUser, ...acl.map(rule => rule === '>REPLACE_WITH_PRIVATE_PASSWORD' ? '#' + createHash('sha256').update(valkeyPassword).digest('hex') : rule),
      '~gofurry:v1:{catalog-sfw}:*', '~gofurry:v1:{catalog-preview}:*') !== 'OK') throw new Error('Cannot install the production Valkey ACL')
    if (valkeyCLI('ACL', 'DRYRUN', valkeyUser, 'GET', 'gofurry:v1:{gofurry}:fixture') !== 'OK' ||
        valkeyCLI('ACL', 'DRYRUN', valkeyUser, 'GET', 'other-service:key') === 'OK' ||
        valkeyCLI('ACL', 'DRYRUN', valkeyUser, 'FLUSHALL') === 'OK') throw new Error('Unexpected production Valkey ACL scope')
  }
  const fixtures = {}
  const used = new Set([databasePort])
  async function port() {
    for (;;) {
      const candidate = await availablePort()
      if (!used.has(candidate)) { used.add(candidate); return candidate }
    }
  }
  for (const mode of ['SFW', 'PREVIEW']) {
    const database = 'gofurry_d1_' + mode.toLowerCase() + '_test'
    run('docker', ['exec', container, 'createdb', '-U', 'postgres', database])
    const apiPort = await port()
    const webPort = await port()
    const edgePort = await port()
    const config = join(scratch, mode + '.yaml')
    const webReadToken = randomBytes(32).toString('base64url')
    await writeFile(config, yaml(database, databasePort, apiPort, 'postgres', webReadToken), { mode: 0o600 })
    const confirmationKey = randomBytes(32).toString('base64url')
    fixtures[mode] = { apiPort, webPort, edgePort, config, webReadToken, confirmationKey, api: 'http://127.0.0.1:' + apiPort,
      web: 'http://127.0.0.1:' + webPort, edge: 'http://127.0.0.1:' + edgePort }
  }
  run('go', ['-C', 'services/api', 'test', '-count=1', '-v', '-tags=integration', './internal/catalog',
    '-args', '-catalog-sfw-config', fixtures.SFW.config, '-catalog-preview-config', fixtures.PREVIEW.config])
  run('docker', ['exec', container, 'createdb', '-U', 'postgres', 'gofurry_d1_forward_test'])
  const assetDatabase = 'gofurry_d4_assets_test'
  run('docker', ['exec', container, 'createdb', '-U', 'postgres', assetDatabase])
  const assetConfig = join(scratch, 'management-assets.yaml')
  await writeFile(assetConfig, yaml(assetDatabase, databasePort, await port()), { mode: 0o600 })
  run('go', ['-C', 'services/api', 'test', '-count=1', '-v', '-tags=integration', './internal/management',
    '-args', '-management-asset-config', assetConfig])
  const forwardConfig = join(scratch, 'forward.yaml')
  await writeFile(forwardConfig, yaml('gofurry_d1_forward_test', databasePort, await port()), { mode: 0o600 })
  run('go', ['-C', 'services/api', 'test', '-count=1', '-v',
    ...(process.env.YEARBOOK_RACE === '1' ? ['-race'] : []), '-tags=integration', './internal/yearbook',
    '-args', '-yearbook-sfw-config', fixtures.SFW.config, '-yearbook-preview-config', fixtures.PREVIEW.config,
    '-yearbook-forward-config', forwardConfig, ...(process.env.YEARBOOK_MEASURE === '1' ? ['-yearbook-measure'] : [])])
  run('docker', ['exec', container, 'createdb', '-U', 'postgres', 'gofurry_d2_navigation_test'])
  const navigationConfig = join(scratch, 'navigation.yaml')
  await writeFile(navigationConfig, yaml('gofurry_d2_navigation_test', databasePort, await port()), { mode: 0o600 })
  run('go', ['-C', 'services/api', 'test', '-count=1', '-v',
    ...(process.env.NAVIGATION_RACE === '1' ? ['-race'] : []), '-tags=integration', './internal/navigation',
    '-args', '-navigation-config', navigationConfig, '-navigation-valkey', valkeyAddress,
    ...(process.env.NAVIGATION_MEASURE === '1' ? ['-navigation-measure'] : [])])
  const binary = join(scratch, process.platform === 'win32' ? 'api.exe' : 'api')
  run('go', ['-C', 'services/api', 'build', '-o', binary, './cmd/api'])

  // Apply the actual deployment scripts before renaming the disposable database for tests.
  const psql = (user, database, ...args) => run('docker', ['exec', container, 'psql', '-Xq',
    '-v', 'ON_ERROR_STOP=1', '-U', user, '-d', database, ...args])
  for (const file of ['provision.sql', 'grants.sql']) {
    run('docker', ['cp', 'deploy/database/' + file, container + ':/tmp/' + file])
  }
  psql('postgres', 'postgres', '-f', '/tmp/provision.sql')
  const migrator = join(scratch, 'migrator.yaml')
  await writeFile(migrator, yaml('gofurry', databasePort, await port(), 'gofurry_migrator'), { mode: 0o600 })
  run(binary, ['migrate', 'up', '--config', migrator, '--dir', 'services/api/migrations'])
  psql('gofurry_migrator', 'gofurry', '-f', '/tmp/grants.sql')
  psql('postgres', 'postgres', '-c', 'ALTER DATABASE gofurry RENAME TO gofurry_runtime_test')
  const runtime = join(scratch, 'runtime.yaml')
  await writeFile(runtime, yaml('gofurry_runtime_test', databasePort, await port(), 'gofurry_runtime'), { mode: 0o600 })
  run('go', ['-C', 'services/api', 'test', '-count=1', '-v', '-tags=integration', './internal/navigation',
    '-run', '^TestRuntimeInteractions$', '-args', '-runtime-config', runtime])

  for (const [mode, fixture] of Object.entries(fixtures)) {
    run('docker', ['exec', container, 'psql', '-Xq', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres',
      '-d', 'gofurry_d1_' + mode.toLowerCase() + '_test', '-c', gamesFixtureSQL(mode) + gameProfileFixtureSQL])
    if (mode === 'SFW') run('docker', ['exec', container, 'psql', '-Xq', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres',
      '-d', 'gofurry_d1_sfw_test', '-c', `INSERT INTO site_interaction_days(site_id,utc_day,detail_views,outbound_clicks)
      SELECT id,(now() AT TIME ZONE 'UTC')::date-back.days,12,4
      FROM sites CROSS JOIN (VALUES (2),(3)) back(days) WHERE public_id='000000000000000a'`])
    const editor = join(scratch, mode + '-collection.json')
    const members = join(scratch, mode + '-members.json')
    await writeFile(editor, JSON.stringify({ slug: 'fox-volumes', localizations: [
      { locale: 'en', name: 'Fox Volumes', summary: 'An editorial collection of fox stories.' },
      ...(mode === 'SFW' ? [{ locale: 'zh', name: '狐狸故事集', summary: '一次策展。' }] : []),
    ] }))
    await writeFile(members, JSON.stringify([memberTwo, collectionGame, '2000000000000029']))
    const channel = (args, capture = true) => run(binary, ['--config', fixture.config, 'game-channel', ...args], root, process.env, capture)
    const created = JSON.parse(channel(['create', editor]))
    const numbered = JSON.parse(channel(['members', created.public_id, String(created.revision), members]))
    const published = JSON.parse(channel(['status', created.public_id, String(numbered.revision), 'published']))
    fixture.gameCollection = published.public_id
    if (mode === 'SFW') {
      channel(['feature', 'collection_1', '1', published.public_id])
      const conflict = spawnSync(binary, ['--config', fixture.config, 'game-channel', 'members', created.public_id, '1', members], { cwd: root, encoding: 'utf8' })
      if (conflict.status !== 1 || !conflict.stderr.includes('revision or source conflict')) throw new Error('Stale collection edit was accepted')
    }
    // The existing wallpaper read model uses this base to format URLs. Its
    // PostgreSQL query does not contact object storage.
    await appendFile(fixture.config, `storage:
  endpoint: https://objects.catalog.example
  region: auto
  bucket: fixture
  access_key_id: fixture
  secret_access_key: fixture
  public_base_url: https://wallpapers.catalog.example
yearbook:
  enabled: true
valkey:
  cache:
    address: ${cacheAddress}
    username: ${valkeyUser}
    password: "${valkeyPassword}"
    key_prefix: "gofurry:v1:{catalog-${mode.toLowerCase()}}:"
  state:
    address: ${valkeyAddress}
    username: ${valkeyUser}
    password: "${valkeyPassword}"
    key_prefix: "gofurry:v1:{catalog-${mode.toLowerCase()}}:"
navigation:
  heat_enabled: ${mode === 'SFW'}
`)
    if (mode === 'SFW') await appendFile(fixture.config, `  interaction_origin: ${fixture.edge}
  interaction_hmac_key: ${randomBytes(32).toString('base64url')}
`)
    if (mode === 'SFW') {
      const managementPort = await port()
      fixture.management = 'http://127.0.0.1:' + managementPort
      fixture.managementToken = randomBytes(32).toString('base64url')
      await appendFile(fixture.config, `management:
  address: "127.0.0.1:${managementPort}"
  token: ${fixture.managementToken}
`)
    }
    launch(binary, ['--config', fixture.config], root, process.env)
    await waitFor(() => status(fixture.api + '/readyz', 200), mode + ' API')
    await waitFor(() => status(fixture.api + '/api/v1/sites/000000000000000a/yearbooks/2025', 200), mode + ' automatic yearbook publication')
    if (mode === 'SFW') {
      const options = ['--config', fixture.config, 'yearbook']
      const read = args => JSON.parse(run(binary, [...options, ...args], root, process.env, true))
      const preview = read(['preview', '000000000000000a', '2025'])
      const reconcile = read(['reconcile', '--dry-run', '--year', '2025', '--site', '000000000000000a'])
      const audit = read(['audit'])
      if (!preview.eligible || reconcile.digest !== preview.digest || !audit.length || audit.some(row => row.mismatches !== 0)) {
        throw new Error('Yearbook CLI preview/reconcile/audit did not match the fixture')
      }
      const nav = ['--config', fixture.config, 'navigation']
      const profile = JSON.parse(run(binary, [...nav, 'inspect', '000000000000000a'], root, process.env, true))
      if (profile.rating !== 'sfw') throw new Error('Approved Site fixture lost its review')
      const featurePath = fixture.management + '/internal/v1/ops/sites/features'
      const actor = { Authorization: 'Bearer ' + fixture.managementToken, 'X-LC-Actor-ID': randomUUID(),
        'X-LC-Actor-Name': 'Fixture operator', 'X-LC-Actor-Role': 'operator' }
      const current = await fetch(featurePath, { headers: { ...actor, 'X-Request-ID': randomUUID() } })
      if (!current.ok) throw new Error('Could not read fixture editorial: ' + current.status)
      const { revision } = await current.json()
      const changed = await fetch(featurePath, {
        method: 'PUT', headers: { ...actor, 'X-Request-ID': randomUUID(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, featured_sites: [profile.public_id] }),
      })
      if (!changed.ok) throw new Error('Could not set fixture editorial: ' + changed.status)
      await waitFor(async () => (await (await fetch(fixture.api + '/api/v1/sites/discovery')).json()).heat?.status === 'ready',
        'automatic navigation heat')
    }
    const webConfigFile = join(scratch, 'web-' + mode + '.yaml')
    fixture.origin = mode === 'PREVIEW' ? fixture.web : 'https://sfw.catalog.example'
    await writeFile(webConfigFile, JSON.stringify({
      api_origin: await observedAPI(await port(), fixture),
      public_origin: fixture.origin,
      web_read_token: fixture.webReadToken, nsfw_confirmation_key: fixture.confirmationKey,
    }), { mode: 0o600 })
    launch(process.execPath, ['.output/server/index.mjs'], webDir, {
      ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(fixture.webPort),
      GOFURRY_WEB_CONFIG_FILE: webConfigFile,
    })
    await waitFor(() => status(fixture.web + '/readyz', 200), mode + ' Web')
    await fixtureEdge(fixture.edgePort, fixture)
    // Exercise the release Valkey ACL and public route, including the Web's
    // optional dependencies. Check the actual rebuild before claiming a hit.
    if (mode === 'SFW') {
      const cacheURL = fixture.management + '/internal/v1/ops/content-cache'
      const actor = { Authorization: 'Bearer ' + fixture.managementToken, 'X-LC-Actor-ID': randomUUID(),
        'X-LC-Actor-Name': 'Cache acceptance', 'X-LC-Actor-Role': 'operator' }
      const stats = async () => {
        const response = await fetch(cacheURL, { headers: { ...actor, 'X-Request-ID': randomUUID() } })
        if (!response.ok) throw new Error('Cache diagnostics unavailable')
        return (await response.json()).stats
      }
      const discovery = fixture.api + '/api/v1/games/discovery?locale=zh'
      const before = await stats()
      if (!await status(discovery, 200) || !await status(discovery, 200)) throw new Error('Discovery unavailable')
      const warm = await stats()
      if (warm.hits <= before.hits || warm.redis_errors !== before.redis_errors) throw new Error('Public cache missed with the deployed Valkey ACL')
      const invalidate = await fetch(cacheURL + '/invalidate', { method: 'POST', headers: {
        ...actor, 'X-Request-ID': randomUUID(), 'Content-Type': 'application/json',
      }, body: JSON.stringify({ scope: 'games' }) })
      if (!invalidate.ok || (await invalidate.json()).target !== 'games' || !await status(discovery, 200) ||
          (await stats()).rebuilds <= warm.rebuilds) throw new Error('Manual invalidation failed')
      fixture.failPromotions = true
      const page = await fetch(fixture.web + '/zh/games')
      const html = await page.text()
      fixture.failPromotions = false
      if (page.status !== 200 || !html.includes('狐狸图册')) throw new Error('Optional promotions blocked discovery')
    }
  }
  if (process.env.YEARBOOK_MEASURE === '1') {
    const workers = () => run('docker', ['exec', container, 'psql', '-XAt', '-U', 'postgres', '-d', 'postgres', '-c',
      "SELECT datname,state,query_start FROM pg_stat_activity WHERE application_name='gofurry-yearbook' ORDER BY datname"], root, process.env, true)
    await waitFor(() => workers().split('\n').filter(row => row.includes('|idle|')).length === 2, 'Yearbook maintenance connections')
    const before = workers()
    await delay(1500)
    if (workers() !== before) throw new Error('Yearbook maintenance did work between scheduled runs')
    console.log('Yearbook idle sample: one idle maintenance connection per fixture, no SQL activity over 1.5 seconds.')
  }
  if (!serverOnly) {
    // The full sitemap crawl and interactive browsing represent different visitors.
    // Give the crawler its own test address without changing production rate limits.
    const catalogEnv = {
      ...process.env, CATALOG_SFW_WEB: fixtures.SFW.web, CATALOG_PREVIEW_WEB: fixtures.PREVIEW.web,
      CATALOG_PREVIEW_CONFIRMATION_KEY: fixtures.PREVIEW.confirmationKey,
      CATALOG_SFW_API: fixtures.SFW.api, CATALOG_PREVIEW_API: fixtures.PREVIEW.api,
      CATALOG_SFW_EDGE: fixtures.SFW.edge,
      GAME_COLLECTION_SFW: fixtures.SFW.gameCollection, GAME_COLLECTION_PREVIEW: fixtures.PREVIEW.gameCollection,
    }
    const catalogArgs = ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.catalog.config.ts']
    const crawl = 'sitemap, canonical metadata and robots'
    fixtures.SFW.ssrClient = '192.0.2.46'
    await runAsync(process.execPath, [...catalogArgs, '--grep', crawl, '--output', 'playwright-report/sitemap'], webDir, catalogEnv)
    fixtures.SFW.ssrClient = undefined
    await runAsync(process.execPath, [...catalogArgs, '--grep-invert', crawl], webDir, catalogEnv)
  }

  const apiDetail = fixtures.SFW.api + '/api/v1/sites/000000000000000a'
  const webDetail = fixtures.SFW.web + '/sites/000000000000000a/example-community'
  const apiYearbook = apiDetail + '/yearbooks/2025'
  const webYearbook = webDetail + '/yearbook/2025'
  async function event(type, { spoofedIP, siteID = '000000000000000a' } = {}) {
    const url = fixtures.SFW.edge + '/api/v1/sites/' + siteID + '/interactions'
    const response = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(5000), body: JSON.stringify({ type }),
      headers: { 'Content-Type': 'application/json', Origin: fixtures.SFW.edge, 'Sec-Fetch-Site': 'same-origin',
        ...(spoofedIP ? { 'X-Forwarded-For': spoofedIP } : {}) } })
    await response.body?.cancel()
    return response.status
  }
  function totals() {
    return run('docker', ['exec', container, 'psql', '-XAt', '-U', 'postgres', '-d', 'gofurry_d1_sfw_test', '-c',
      "SELECT sum(detail_views),sum(outbound_clicks) FROM site_interaction_days WHERE utc_day=(now() AT TIME ZONE 'UTC')::date"],
    root, process.env, true)
  }
  // The browser normally submits this view after a real dwell. Exercise the same edge
  // endpoint directly in the release job, independently of browser timing.
  if (serverOnly && await event('detail_view') !== 204) throw new Error('Initial detail view was not accepted')
  if (totals() !== '1|0' || await event('detail_view', { spoofedIP: '192.0.2.33' }) !== 202) throw new Error('Edge identity or browser interaction count was wrong')
  run('docker', ['pause', cacheContainer])
  try {
    if (!(await status(fixtures.SFW.api + '/api/v1/games/directory', 200))) throw new Error('Cache failure blocked browsing')
  } finally {
    run('docker', ['unpause', cacheContainer])
  }
  run('docker', ['pause', valkeyContainer])
  valkeyPaused = true
  // A Valkey command can complete after its client times out. Use a different
  // Site for this probe so it cannot reserve the PostgreSQL failure probe.
  if (await event('outbound_click', { siteID: '000000000000000d' }) !== 503 || !await status(fixtures.SFW.api + '/api/v1/sites/directory', 503)) {
    throw new Error('State outage bypassed admission')
  }
  if (!(await status(fixtures.SFW.api + '/api/v1/games/directory', 503))) throw new Error('State outage bypassed the game read limit')
  run('docker', ['unpause', valkeyContainer])
  valkeyPaused = false
  await waitFor(async () => await event('detail_view') === 202, 'Shared Valkey reservations')
  if (totals() !== '1|0') throw new Error('Valkey outage wrote an interaction')
  run('docker', ['pause', container])
  paused = true
  if (await event('outbound_click') !== 503) throw new Error('Database outage accepted an event')
  await waitFor(() => status(apiDetail, 503), 'API database-outage status')
  await waitFor(() => status(webDetail, 503), 'SSR database-outage status')
  await waitFor(() => status(apiYearbook, 503), 'Yearbook API database-outage status')
  await waitFor(() => status(webYearbook, 503), 'Yearbook SSR database-outage status')
  await waitFor(() => status(fixtures.SFW.api + '/api/v1/sites/directory', 503), 'Navigation database-outage status')
  await waitFor(() => status(fixtures.SFW.web + '/sites', 503), 'Discovery SSR database-outage status')
  await waitFor(() => status(fixtures.SFW.web + '/sites/directory?category=community', 503), 'Directory SSR database-outage status')
  await waitFor(() => status(fixtures.SFW.web + '/games/directory', 503), 'Game directory SSR database-outage status')
  await waitFor(() => status(fixtures.SFW.web + '/games/' + collectionGame + '/game-0', 503), 'Game profile SSR database-outage status')
  await waitFor(() => status(fixtures.SFW.web + '/games/collections/' + fixtures.SFW.gameCollection + '/fox-volumes', 503), 'Collection SSR database-outage status')
  const sitemap = await fetch(fixtures.SFW.web + '/sitemap.xml')
  if (sitemap.status !== 503 || (await sitemap.text()).includes('<urlset')) throw new Error('Incomplete sitemap during database outage')
  if (!(await status(fixtures.SFW.web + '/start', 308))) throw new Error('Database outage affected the Start redirect')
  if (!(await status(fixtures.SFW.web + '/start/', 200))) throw new Error('Database outage affected the Start document')
  run('docker', ['unpause', container])
  paused = false
  await waitFor(() => status(apiDetail, 200), 'API database recovery')
  await waitFor(() => status(webDetail, 200), 'SSR database recovery')
  await waitFor(() => status(apiYearbook, 200), 'Yearbook API database recovery')
  await waitFor(() => status(webYearbook, 200), 'Yearbook SSR database recovery')
  await waitFor(() => status(fixtures.SFW.api + '/api/v1/sites/directory', 200), 'Navigation database recovery')
  await waitFor(() => status(fixtures.SFW.web + '/games', 200), 'Game discovery database recovery')
  await waitFor(() => status(fixtures.SFW.web + '/sitemap.xml', 200), 'Sitemap database recovery')
  // A request paused in flight may already have reached PostgreSQL before its
  // client deadline. Either commit outcome is valid; replay must add nothing.
  const committed = totals()
  if (!['1|0', '1|1'].includes(committed) || await event('outbound_click') !== 202 || totals() !== committed) {
    throw new Error('An ambiguous aggregate write was incorrectly retried')
  }
  console.log('PostgreSQL outage returned API/SSR 503 for Site and Yearbook, Start remained 200, and both recovered.')
  const fixtureSQL = (mode, sql) => run('docker', ['exec', container, 'psql', '-Xq', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres',
    '-d', 'gofurry_d1_' + mode.toLowerCase() + '_test', '-c', sql])
  async function catalogProjection(mode, fixture) {
    const categorized = '000000000000000a'
    const almanacID = '000000000000000j'
    const game = '000000000000000g'
    const api = fixture.api + '/api/v1'
    const read = async path => {
      const response = await fetch(api + path, { headers: { 'X-Forwarded-For': fixture.ssrClient } })
      if (!response.ok) throw new Error(mode + ' ' + path + ': ' + response.status)
      return response.json()
    }
    const [site, almanac, games, sites, directory, annual] = await Promise.all([
      read('/sites/' + categorized), read('/sites/' + almanacID), read('/games/directory?q=Fixture%20Starlight'),
      read('/sites/directory'), read('/sites/directory?sort=heat_7d'), read('/sites/' + categorized + '/yearbooks/2025'),
    ])
    for (const id of [categorized, almanacID]) {
      if (![sites, directory].every(page => page.items.some(row => row.public_id === id))) throw new Error('Site missing from catalog')
    }
    const listing = games.items.find(row => row.public_id === game)
    if (!listing || !site.primary_category || almanac.primary_category !== 'knowledge') throw new Error('Catalog taxonomy or Game identity changed')
    const presentation = await read('/games/' + game)
    const english = ''
    const chinese = '/zh'
    const details = [
      [site, 'sites', english, 'Example Community - GoFurry', 'A curated English summary.'],
      [almanac, 'sites', chinese, '无类手册 - GoFurry', '双语索引。'],
      [presentation, 'games', english, 'Fixture Starlight - GoFurry', 'Collected English synopsis.'],
    ]
    for (const [row, kind, prefix, title, summary] of details) {
      const path = prefix + '/' + kind + '/' + row.public_id + '/' + row.slug
      const response = await fetch(fixture.web + path, { redirect: 'manual' })
      const html = await response.text()
      const canonical = fixture.origin + path
      if (response.status !== 200 || !html.includes('<title>' + title + '</title>') ||
          !html.includes('content="' + summary + '"') || !html.includes('rel="canonical" href="' + canonical + '"')) {
        throw new Error('Time-forward SSR changed identity, locale or content at ' + path)
      }
    }
    if (!await status(fixture.web + english + '/sites/' + categorized + '/example-community/yearbook/2025', 200)) {
      throw new Error('Published yearbook lost its URL')
    }
    const publicSiteContent = ({ first_published_at, stats, related, ...content }) => {
      const { heat_score, ...totals } = stats ?? {}
      const recommendations = related?.map(({ first_published_at, ...card }) => card)
      return { ...content, totals, recommendations }
    }
    return {
      directory,
      firstPublished: [site.first_published_at, almanac.first_published_at],
      heatScore: site.stats?.heat_score,
      gameIdentity: { public_id: listing.public_id, slug: listing.slug, localizations: listing.localizations,
        first_published_at: listing.first_published_at, editorial_tags: listing.editorial_tags, profile: presentation.localizations },
      stable: [publicSiteContent(site), publicSiteContent(almanac), listing, presentation.localizations, annual],
    }
  }
  for (const [mode, fixture] of Object.entries(fixtures)) {
    // A separate simulated client keeps the time-forward batch and browser
    // suite within their normal per-client catalog budgets.
    fixture.ssrClient = '192.0.2.43'
    const baseline = await catalogProjection(mode, fixture)
    for (const days of [31, 181, 365]) {
      const published = new Date(Date.now() - days * 86_400_000)
      published.setUTCMilliseconds(0)
      const age = "TIMESTAMPTZ '" + published.toISOString() + "'"
      fixtureSQL(mode, "UPDATE sites SET published_at=" + age + ", first_published_at=" + age +
        " WHERE public_id IN ('000000000000000a','000000000000000j'); UPDATE games SET published_at=" + age +
        " WHERE public_id='000000000000000g'; UPDATE game_intake_candidates SET profile_at=" + age +
        " WHERE external_key='40001'; UPDATE site_navigation_heat_state SET computed_at=" + age)
      const result = await catalogProjection(mode, fixture)
      if (result.firstPublished.some(at => Date.parse(at) !== published.getTime()) ||
          JSON.stringify(result.stable) !== JSON.stringify(baseline.stable) || result.directory.effective_sort === 'heat_7d' || result.heatScore !== undefined) {
        throw new Error(mode + ' published content or Heat fallback changed at day ' + days)
      }
    }
    fixtureSQL(mode, "UPDATE game_sources SET active=false WHERE external_key='40001'; DELETE FROM game_intake_candidates WHERE external_key='40001'")
    const after = await catalogProjection(mode, fixture)
    if (JSON.stringify(after.gameIdentity) !== JSON.stringify(baseline.gameIdentity)) throw new Error('Game publication depended on an active source or Candidate')
    fixture.ssrClient = undefined
  }
  console.log('Catalog, SSR, canonical URLs and published yearbook survive 31/181/365 days; Game survives disabled source and removed Candidate.')
  {
    // Exercise a published profile with real cover and source evidence before changing its rating.
    const profileURL = fixtures.PREVIEW.api + '/api/v1/games/' + collectionGame
    const original = await (await fetch(profileURL)).json()
    if (!original.gallery_presentation?.cover) throw new Error('Missing published cover fixture')
    fixtureSQL('PREVIEW', `UPDATE games SET content_rating='nsfw' WHERE public_id='${collectionGame}'`)
    const limited = await (await fetch(profileURL)).json()
    if (!limited.restricted || limited.gallery_presentation || limited.news.items.length ||
        JSON.stringify(limited).includes('/header.jpg')) throw new Error('Restricted profile exposed source media')
    fixtureSQL('PREVIEW', `UPDATE games SET content_rating='sfw' WHERE public_id='${collectionGame}'`)
  }

  const gofurry = fixtures.SFW
  const reviewID = '000000000000000g'
  const gameBase = '/games/' + reviewID + '/'
  const managementGame = gofurry.management + '/internal/v1/ops/games/' + reviewID
  const reviewActor = randomUUID()
  async function reviewRequest(suffix = '', method = 'GET', data) {
    const response = await fetch(managementGame + suffix, { method, headers: {
      Authorization: 'Bearer ' + gofurry.managementToken,
      'X-LC-Actor-ID': reviewActor, 'X-LC-Actor-Name': 'SSR fixture operator', 'X-LC-Actor-Role': 'operator',
      'X-Request-ID': randomUUID(), 'Content-Type': 'application/json',
    }, body: data ? JSON.stringify(data) : undefined })
    if (!response.ok) throw new Error('Game fixture management ' + method + ' ' + suffix + ' returned ' + response.status)
    return response.json()
  }
  async function assertGamePage(slug, name) {
    const response = await fetch(gofurry.web + gameBase + slug, { redirect: 'manual' })
    const html = await response.text()
    const canonical = 'https://sfw.catalog.example' + gameBase + slug
    if (response.status !== 200 || !html.includes('<title>' + name + ' - GoFurry</title>') ||
        !html.includes('rel="canonical" href="' + canonical + '"') ||
        !html.match(/<link rel="alternate"[^>]+>/g)?.some(link => link.includes('href="' + canonical + '"'))) {
      throw new Error('Game SSR title, canonical or alternate URL is inconsistent')
    }
    const listing = await fetch(gofurry.api + '/api/v1/games/directory?q=' + encodeURIComponent(name))
    if (!listing.ok || !(await listing.json()).items.some(game => game.public_id === reviewID && game.slug === slug)) {
      throw new Error('Published Game listing does not match the public slug')
    }
  }
  async function assertGameRedirect(from, to) {
    const redirect = await fetch(gofurry.web + gameBase + from, { redirect: 'manual' })
    if (redirect.status !== 301 || redirect.headers.get('location') !== gameBase + to) throw new Error('Game canonical redirect did not follow the public slug')
  }
  const original = await reviewRequest()
  const editedSlug = 'editorial-starlight'
  await reviewRequest('', 'PATCH', { revision: original.revision, slug: editedSlug,
    localizations: [{ locale: 'en', name: 'Editorial Starlight', summary: 'Released by a fixture operator.' }] })
  await assertGamePage(original.slug, 'Fixture Starlight')
  await assertGameRedirect(editedSlug, original.slug)
  const draft = await reviewRequest()
  await reviewRequest('/publish-changes', 'POST', { revision: draft.revision, content_rating: 'sfw' })
  await assertGamePage(editedSlug, 'Editorial Starlight')
  await assertGameRedirect(original.slug, editedSlug)
  console.log('R1-B1: saved draft preserves the public title, canonical and 301 target until Management publishes changes.')
  fixtureSQL('SFW', "UPDATE sites SET content_rating='unreviewed' WHERE public_id='000000000000000a'")
  if (!await status(webDetail, 404) || !await status(apiYearbook, 404)) {
    throw new Error('Unreviewed Site or its yearbook is public')
  }
  fixtureSQL('SFW', "UPDATE sites SET content_rating='sfw' WHERE public_id='000000000000000a'")
  for (const [mode, fixture] of Object.entries(fixtures)) {
    const nav = ['--config', fixture.config, 'navigation']
    const id = '000000000000000a'
    const profile = JSON.parse(run(binary, [...nav, 'inspect', id], root, process.env, true))
    const withdrawn = JSON.parse(run(binary, [...nav, 'review', id, String(profile.revision), '--rating', 'nsfw', '--keep-taxonomy',
      '--actor', 'fixture', '--reason', 'Withdraw public visibility'], root, process.env, true))
    const base = fixture.api + '/api/v1/sites/'
    const limited = await fetch(base + id)
    if (!limited.ok || !(await limited.json()).restricted) throw new Error(mode + ' missing restricted site profile')
    for (const path of [id + '/yearbooks', id + '/yearbooks/2025']) {
      if (!await status(base + path, 404)) throw new Error(mode + ' rating withdrawal leaked through an API')
    }
    const page = '/sites/000000000000000a/example-community'
    if (!await status(fixture.web + page, 200) || !await status(fixture.web + page + '/yearbook/2025', 404)) {
      throw new Error(mode + ' restricted profile and yearbook have different access rules')
    }
    const sitemap = await fetch(fixture.web + '/sitemap.xml')
    const xml = await sitemap.text()
    if (!sitemap.ok || !xml.includes(page) || xml.includes(page + '/yearbook/')) throw new Error(mode + ' invalid restricted sitemap entry')
    const discovery = await (await fetch(base + 'discovery')).json()
    const listing = await (await fetch(base + 'directory')).json()
    if (JSON.stringify(discovery).includes(id) || JSON.stringify(listing).includes(id)) {
      throw new Error(mode + ' rating withdrawal leaked through discovery or directory')
    }
    run(binary, [...nav, 'review', id, String(withdrawn.revision), '--rating', 'sfw', '--keep-taxonomy',
      '--actor', 'fixture', '--reason', 'Reverse fixture policy disposition'], root, process.env, true)
    if (!await status(fixture.web + page, 200) || !await status(base + id + '/yearbooks/2025', 200)) {
      throw new Error(mode + ' explicit reversal lost the original identity or yearbook')
    }
    const restored = await fetch(fixture.web + '/sitemap.xml')
    if (!restored.ok || !(await restored.text()).includes(page + '/yearbook/2025</loc>')) {
      throw new Error(mode + ' restored yearbook was missing from sitemap')
    }
    if (mode === 'SFW' && (await (await fetch(base + 'discovery')).json()).featured[0]?.public_id !== id) {
      throw new Error('Rating disposition erased the editorial assignment')
    }
  }
  console.log('Navigation: trusted edge dedup, failed-write reservation, Valkey/PG outage and withdrawal under both visibility configurations verified.')
  const siteAsset = (kind, file) => JSON.parse(run(binary, [
    '--config', fixtures.SFW.config, 'site-assets', 'import', kind,
    join(root, 'services', 'api', 'internal', 'storage', 'testdata', file), '--preflight',
  ], root, process.env, true)).key
  const logo = siteAsset('logo', 'site-logo.webp')
  // The fixture represents an already stored AVIF cover. New cover imports use WebP.
  const legacyCover = await readFile(join(root, 'services', 'api', 'internal', 'storage', 'testdata', 'site-cover.avif'))
  const cover = 'sites/covers/' + createHash('sha256').update(legacyCover).digest('hex') + '.avif'
  for (const mode of ['SFW', 'PREVIEW']) {
    fixtureSQL(mode, sitesFixtureSQL(mode, logo, cover) + profileFixtureSQL(mode))
  }
  const sfw = fixtures.SFW
  const profileURL = sfw.api + '/api/v1/sites/' + profileID
  const readProfile = async () => {
    const response = await fetch(profileURL, { headers: { 'X-Forwarded-For': '192.0.2.44' } })
    if (!response.ok) throw new Error('Site profile returned ' + response.status)
    return response.json()
  }
  const before = await readProfile()
  const observations = before.technology ?? []
  if (observations.length !== 7 || observations.find(fact => fact.kind === 'tls')?.connection_tls_version !== 'TLS 1.3' ||
      observations.find(fact => fact.technology === 'astro')?.category !== 'framework' ||
      observations.some(fact => fact.technology === 'ghost')) throw new Error('Site profile lost public observations or exposed low confidence')
  const options = ['--config', sfw.config]
  const op = ['site-profile', 'set-description', profileID]
  const revision = JSON.parse(run(binary, [...options, 'navigation', 'inspect', profileID], root, process.env, true)).revision
  const enText = join(scratch, 'description.en.txt')
  const zhText = join(scratch, 'description.zh.txt')
  await writeFile(enText, 'Pinewood Commons is a meeting place for artists, makers, and friends. Its project forum makes room for works in progress and thoughtful feedback.\n\nMembers share event plans, technique notes, and invitations to collaborate on costumes and stories.', { mode: 0o600 })
  await writeFile(zhText, '松林兽圈是创作者、手工爱好者和朋友们的交流空间。项目论坛欢迎大家分享未完成的作品，交流具体的修改建议。\n\n成员会分享活动计划、制作笔记，也会邀请同好一起完成兽装和故事。', { mode: 0o600 })
  const en = JSON.parse(run(binary, [...options, ...op, 'en', String(revision), enText, '--confirm-reviewed'], root, process.env, true))
  const rejected = args => spawnSync(binary, [...options, ...op, ...args], { cwd: root, stdio: 'ignore' }).status === 1
  if (!rejected(['zh', String(revision), zhText, '--confirm-reviewed']) || !rejected(['zh', String(en.revision), zhText])) {
    throw new Error('Site profile CLI accepted a stale revision or missing review confirmation')
  }
  const zh = JSON.parse(run(binary, [...options, ...op, 'zh', String(en.revision), zhText, '--confirm-reviewed'], root, process.env, true))
  const after = await readProfile()
  if (zh.revision !== revision + 2 || after.localizations.filter(x => x.body?.includes('\n\n')).length !== 2 ||
      ['addresses', 'tags', 'primary_category', 'logo_url'].some(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]))) {
    throw new Error('Site profile CLI changed unrelated fields or lost one language')
  }
  sfw.ssrPaths = []
  const begin = performance.now()
  const ssr = await fetch(sfw.web + '/sites/' + profileID + '/field-guide-1')
  const bytes = (await ssr.arrayBuffer()).byteLength
  const actual = sfw.ssrPaths
  sfw.ssrPaths = undefined
  if (!ssr.ok || actual.length !== 1 || actual[0] !== '/api/v1/sites/' + profileID) throw new Error('Unexpected detail SSR API fan-out: ' + actual)
  console.log(`Site profile: ${bytes} B SSR HTML, ${(performance.now() - begin).toFixed(1)} ms local, 1 API read; bilingual CLI CAS verified.`)
  run(binary, ['--config', fixtures.SFW.config, 'navigation', 'refresh-heat'])
  sfw.ssrClient = '192.0.2.45'
  if (!serverOnly) await runAsync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.sites.config.ts'], webDir, {
    ...process.env, CATALOG_SFW_WEB: fixtures.SFW.web, CATALOG_PREVIEW_WEB: fixtures.PREVIEW.web,
    CATALOG_SFW_API: fixtures.SFW.api, CATALOG_PREVIEW_API: fixtures.PREVIEW.api, CATALOG_SFW_EDGE: fixtures.SFW.edge,
  })
  sfw.ssrClient = '192.0.2.44'
  const profileOwner = " FROM sites s WHERE s.id=c.site_id AND s.public_id='" + profileID + "'"
  fixtureSQL('SFW', "UPDATE site_web_v2_current c SET ruleset='web-passive-2'" + profileOwner + " AND c.section='html'")
  const revised = (await readProfile()).technology
  if (!revised?.some(fact => fact.technology === 'astro' && fact.ruleset === 'web-passive-2')) {
    throw new Error('A detector version change hid an understood technology fact')
  }
  fixtureSQL('SFW', "UPDATE site_address_periods p SET effective_from=now()-interval '400 days' FROM site_addresses a, sites s" +
    " WHERE p.address_id=a.id AND a.site_id=s.id AND s.public_id='" + profileID + "' AND p.effective_until IS NULL")
  fixtureSQL('SFW', "UPDATE site_web_v2_current c SET facts='{}'" + profileOwner + " AND c.section IN ('html','tls')")
  for (const days of [31, 181, 365]) {
    const observed = new Date(Date.now() - days * 86_400_000)
    observed.setUTCHours(0, 0, 0, 0)
    fixtureSQL('SFW', "UPDATE site_web_v2_current c SET observed_at=TIMESTAMPTZ '" + observed.toISOString() + "'" +
      profileOwner + " AND c.section='http'")
    const historical = (await readProfile()).technology
    const fact = historical?.[0]
    if (historical?.length !== 1 || fact?.kind !== 'http' || fact.observation_state !== 'last_observed' ||
        Date.parse(fact.last_observed_at) !== observed.getTime() ||
        fact.source !== 'field-guide.example.com' || fact.http_status !== 200) throw new Error('Historical evidence lost attribution or claimed freshness')
  }
  const historicalHTML = await (await fetch(sfw.web + '/sites/' + profileID + '/field-guide-1')).text()
  if (!historicalHTML.includes('Historical observation')) throw new Error('Site SSR failed to label old evidence')
  console.log('Site profile: attributed 31/181/365-day HTTP history; detector upgrade and fact withdrawals verified.')
  for (const mode of Object.keys(fixtures)) fixtureSQL(mode, gameCalendarFixtureSQL)
  if (!serverOnly) await runAsync(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.catalog.config.ts',
    '--output', 'playwright-report/calendar'], webDir, {
    ...process.env, CATALOG_CALENDAR_ONLY: '1', CATALOG_SFW_WEB: fixtures.SFW.web, CATALOG_PREVIEW_WEB: fixtures.PREVIEW.web,
    CATALOG_PREVIEW_API: fixtures.PREVIEW.api,
  })
} finally {
  if (container && paused) run('docker', ['unpause', container])
  if (valkeyContainer && valkeyPaused) run('docker', ['unpause', valkeyContainer])
  for (const edge of edges) { edge.closeAllConnections(); edge.close() }
  for (const { child } of processes.reverse()) child.kill()
  await Promise.all(processes.map(({ exit }) => exit))
  if (container) run('docker', ['rm', '--force', '--volumes', container])
  if (cacheContainer) run('docker', ['rm', '--force', '--volumes', cacheContainer])
  if (valkeyContainer) run('docker', ['rm', '--force', '--volumes', valkeyContainer])
  await rm(scratch, { recursive: true, force: true })
}
