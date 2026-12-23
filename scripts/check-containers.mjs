import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const project = `gofurry-smoke-${process.pid}`
const fixtures = resolve('scripts/fixtures')
const options = { encoding: 'utf8', env: {
  ...process.env, WEB_PORT: '0', API_PORT: '0', API_DATA_DIR: fixtures,
  GOFURRY_WEB_IMAGE: 'gofurry-web:local', GOFURRY_API_IMAGE: 'gofurry-api:local',
  WEB_CONFIG_FILE: resolve(fixtures, 'container-web.yaml'), API_CONFIG_FILE: resolve(fixtures, 'container-api.yaml'),
}, timeout: 60_000 }
const backend = `${project}-backend`
const docker = (...args) => execFileSync('docker', args, options).trim()
const compose = (...args) => execFileSync('docker', ['compose', '-p', project, '-f', 'deploy/compose/compose.yaml', '-f', '-', ...args], {
  ...options,
  input: `networks:\n  backend:\n    name: ${backend}\n`,
}).trim()
docker('network', 'create', '--internal', backend)
try {
  assert.deepEqual(compose('config', '--services').split(/\r?\n/).sort(), ['api', 'web'])
  console.log(compose('up', '--no-build', '--wait', '--wait-timeout', '45'))
  for (const [service, port] of [['web', '3000'], ['api', '8080']]) {
    const address = compose('port', service, port)
    const base = `http://${address}`
    for (const path of ['/livez', '/readyz']) assert.equal((await fetch(base + path)).status, 200)
    const res = await fetch(base + (service === 'api' ? '/api/v1/status' : '/'))
    assert.equal(res.status, 200)
    assert.ok(res.headers.get('x-request-id'))
    if (service === 'web') {
      const start = await fetch(base + '/start/')
      assert.equal(start.status, 200)
      const html = await start.text()
      assert.match(html, /<title>GoFurry Start<\/title>/)
      const entry = html.match(/src="(\/start\/assets\/index-[\w-]+\.js)"/)
      assert.ok(entry)
      const script = await fetch(base + entry[1], { method: 'HEAD' })
      assert.equal(script.status, 200)
      assert.match(script.headers.get('content-type'), /javascript/)
      assert.match(script.headers.get('cache-control'), /immutable/)
      assert.equal((await fetch(base + '/start/lab/ui/')).status, 404)
    }
    if (service === 'api') {
      assert.equal(res.headers.get('x-gofurry-region'), null)
      assert.equal(res.headers.get('x-gofurry-content-mode'), 'SFW')
    }
    assert.equal((await fetch(base + '/does-not-exist')).status, 404)
    const id = compose('ps', '-q', service)
    const [container] = JSON.parse(docker('inspect', id))
    assert.equal(container.State.Health.Status, 'healthy')
    assert.ok(container.NetworkSettings.Networks[`${project}_default`])
    assert.equal(Object.hasOwn(container.NetworkSettings.Networks, backend), service === 'api')
    assert.ok(!container.HostConfig.NetworkMode.startsWith('container:'))
    assert.deepEqual(container.HostConfig.LogConfig, { Type: 'local', Config: { compress: 'true', 'max-file': '3', 'max-size': '5m' } })
    if (service === 'api') {
      assert.ok(container.Mounts.some((m) => m.Destination === '/etc/gofurry/config.yaml' && m.RW === false))
      assert.ok(container.Mounts.some((m) => m.Destination === '/etc/gofurry/data' && m.RW === false))
      assert.deepEqual(Object.keys(container.HostConfig.PortBindings), ['8080/tcp'])
      assert.ok(!container.Config.Env.some((v) => v.startsWith('APP_ENV=') || v.startsWith('API_ADDR=')))
    }
    assert.notEqual(container.Config.User, 'root')
    console.log(`${service}: probes, runtime, non-root user and log rotation OK (${address})`)
  }
  compose('exec', '-T', 'web', 'node', '-e', "fetch('http://gofurry-api:8080/api/v1/status').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))")
  compose('stop', '--timeout', '20')
  for (const service of ['web', 'api']) {
    const id = compose('ps', '-aq', service)
    const [container] = JSON.parse(docker('inspect', id))
    assert.equal(container.State.ExitCode, 0, `${service} must handle SIGTERM`)
    const logs = compose('logs', '--no-log-prefix', service)
    assert.ok(logs.includes('shutdown complete'), `${service} close hook must finish`)
    const entries = logs.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    assert.ok(entries.some((entry) => entry.service === `gofurry-${service}` && entry.request_id))
    assert.ok(!entries.some((entry) => entry.status >= 200 && entry.status < 400 && (entry.route === '/livez' || entry.route === '/readyz') && (entry.duration_ms ?? 0) < 1000))
    console.log(`${service}: SIGTERM exited 0, close hook and structured request logs OK`)
  }
} finally {
  try {
    compose('down', '--remove-orphans')
  } finally {
    docker('network', 'rm', backend)
  }
}
