import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { Miniflare } from 'miniflare'
import vector from './vector.json' with { type: 'json' }
import gallery from './gallery-vector.json' with { type: 'json' }
import samples from './samples.json' with { type: 'json' }

const origin = 'https://web.example.org',
  url = 'https://edge.example.org/v1/uploads/avatar'
const key = Buffer.from(vector.key, 'base64url')
const wasm = readdirSync('dist').filter(f => f.endsWith('.wasm'))
const runtime = new Miniflare({
  cf: false,
  workers: [
    {
      config: {
        name: 'avatar',
        compatibilityDate: '2026-12-16',
        manifest: {
          mainModule: 'test.mjs',
          modules: {
            'test.mjs': {
              type: 'esm',
              contents: `
      import worker from './dist/index.js'
      export default {
        async fetch(request, env) {
          let now = 1760000000000
          Date.now = () => now
          const fault = request.headers.get('Test-Fault')
          if (!fault) return worker.fetch(request, env)
          if (fault.startsWith('length:')) {
            const headers = new Headers(request.headers)
            headers.delete('Content-Length')
            if (fault !== 'length:') headers.set('Content-Length', fault.slice(7))
            return worker.fetch({ url: request.url, method: request.method, body: request.body, headers }, env)
          }
          const store = env.GALLERY
          const GALLERY = { async put(path, bytes, opts) {
            if (fault === 'down' || path.endsWith('/256.webp')) throw Error('injected')
            const result = await store.put(path, bytes, opts)
            if (fault === 'late') now += 300000
            return result
          }}
          return worker.fetch(request, { ...env, GALLERY })
        }
      }`,
            },
            'dist/index.js': { type: 'esm', contents: readFileSync('dist/index.js', 'utf8') },
            ...Object.fromEntries(wasm.map(file => ['dist/' + file, { type: 'wasm', contents: readFileSync('dist/' + file) }])),
          },
        },
        env: {
          ENVIRONMENT: { type: 'text', value: 'development' },
          UPLOAD_SIGNING_KEY: { type: 'text', value: vector.key },
          ALLOWED_ORIGINS: { type: 'text', value: origin },
          GALLERY: { type: 'r2', name: 'test-private' },
          AVATARS: { type: 'r2', name: 'test-avatars' },
        },
      },
    },
  ],
})
after(() => runtime.dispose())
const names = ['small', 'medium', 'large']
const sample = (format, index) => Buffer.from(samples[format][index], 'base64')
function body(format = 'alpha', edit = () => {}) {
  const form = new FormData()
  names.forEach((name, index) =>
    form.append(name, new Blob([sample(format, index)], { type: 'image/webp' }), 'avatar.webp'),
  )
  edit(form)
  return form
}
function token({
  id = vector.id,
  uid = vector.uid,
  env = 'development',
  issued = vector.issued,
  seconds = 300,
  version = 'v1',
} = {}) {
  const raw = [version, 'avatar-upload', env, id, uid, issued, issued + seconds].join('.')
  return raw + '.' + createHmac('sha256', key).update(raw).digest('base64url')
}
async function send(data = body(), auth = vector.upload, headers = {}) {
  // Serialize through Fetch so the runtime receives real multipart bytes.
  const req = new Request(url, { method: 'POST', body: data })
  return runtime.dispatchFetch(url, {
    method: 'POST',
    headers: {
      Origin: origin,
      Authorization: 'Bearer ' + auth,
      'Content-Type': req.headers.get('Content-Type'),
      ...headers,
    },
    body: await req.arrayBuffer(),
  })
}
test('shared Go proof, static alpha, immutable R2 metadata and replay', async () => {
  const r = await send()
  assert.equal(r.status, 200)
  assert.equal((await r.json()).receipt, vector.receipt)
  assert.equal(r.headers.get('access-control-allow-origin'), origin)
  assert.equal(r.headers.get('vary'), 'Origin')
  assert.equal(r.headers.get('access-control-allow-credentials'), null)
  assert.equal((await send(body('opaque'))).status, 409)
  const bucket = await runtime.getR2Bucket('GALLERY')
  for (const [i, size] of [64, 256, 512].entries()) {
    const obj = await bucket.get('staging/' + vector.uid + '/avatar/' + vector.id + '/' + size + '.webp')
    assert.equal(obj.httpMetadata.contentType, 'image/webp')
    assert.equal(obj.httpMetadata.cacheControl, 'private, no-store')
    assert.deepEqual(Buffer.from(await obj.arrayBuffer()), sample('alpha', i))
  }
  const published = await runtime.getR2Bucket('AVATARS')
  const prefix = vector.uid + '/avatar/' + vector.id + '/'
  assert.equal(await published.head(prefix + '64.webp'), null)
  const payload = ['v1', 'avatar-publish', 'development', vector.id, vector.uid, vector.issued, vector.issued + 30].join('.')
  const proof = payload + '.' + createHmac('sha256', key).update(payload).digest('base64url')
  const promote = (auth) => runtime.dispatchFetch('https://edge.example.org/v1/cover', {
    method: 'POST', headers: { Authorization: 'Bearer ' + auth },
  })
  assert.equal((await promote(vector.receipt)).status, 403)
  assert.equal((await promote(proof)).status, 204)
  assert.equal((await promote(proof)).status, 204)
  for (const size of [64, 256, 512]) {
    const name = prefix + size + '.webp'
    assert.equal(await bucket.head('staging/' + name), null)
    assert.equal((await published.head(name)).httpMetadata.cacheControl, 'public, max-age=3600, s-maxage=86400')
  }
  assert.equal((await send()).status, 409)
})
test('only signed cover crops are public, and deleting the version retires both stores', async () => {
  const prefix = vector.uid + '/cover/' + vector.id + '/'
  const privateStore = await runtime.getR2Bucket('GALLERY')
  const publicStore = await runtime.getR2Bucket('AVATARS')
  const proof = (purpose, seconds) => {
    const raw = ['v1', purpose, 'development', vector.id, vector.uid, vector.issued, vector.issued + seconds].join('.')
    return 'Bearer ' + raw + '.' + createHmac('sha256', key).update(raw).digest('base64url')
  }
  const response = await runtime.dispatchFetch('https://edge.example.org/v1/uploads/cover', {
    method: 'POST', body: sample('opaque', 2),
    headers: { Origin: origin, Authorization: proof('cover-upload', 300), 'Content-Type': 'image/webp' },
  })
  assert.equal(response.status, 200)
  const source = prefix + '2560.webp'
  assert.ok(await privateStore.head(source))
  assert.equal(await publicStore.head(source), null)
  const command = (purpose) => runtime.dispatchFetch('https://edge.example.org/v1/cover', {
    method: 'POST', headers: { Authorization: proof(purpose, 30) },
  })
  const layout = Buffer.from(JSON.stringify({
    version: 1, desktop: { x: 0, y: 1, zoom: 1 }, mobile: { x: 1, y: 0, zoom: 2 },
  })).toString('base64url')
  for (const revision of [1, 2]) {
    assert.equal((await command('cover-publish-' + revision + '-512x512-' + layout)).status, 204)
    for (const name of ['desktop.webp', 'mobile.webp']) {
      assert.ok(await publicStore.head(prefix + revision + '/' + name))
      assert.equal(await publicStore.head(prefix + (revision - 1) + '/' + name), null)
    }
  }
  assert.equal(await publicStore.head(source), null)
  assert.equal((await command('cover-delete')).status, 204)
  assert.equal((await privateStore.list({ prefix })).objects.length, 0)
  assert.equal((await publicStore.list({ prefix })).objects.length, 0)
})
test('unsupported origins, preflight, methods and paths', async () => {
  const pre = {
    Origin: origin,
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'authorization,content-type',
  }
  assert.equal((await runtime.dispatchFetch(url, { method: 'OPTIONS', headers: pre })).status, 204)
  assert.equal(
    (
      await runtime.dispatchFetch(url, {
        method: 'OPTIONS',
        headers: { ...pre, 'Access-Control-Request-Headers': 'x-other' },
      })
    ).status,
    403,
  )
  assert.equal((await runtime.dispatchFetch(url, { headers: pre })).status, 405)
  assert.equal((await runtime.dispatchFetch(url + '/x')).status, 404)
  assert.equal((await send(body(), '', { Origin: 'https://elsewhere.example.org' })).status, 403)
  assert.equal((await runtime.dispatchFetch(url, { method: 'POST', headers: { Origin: origin } })).status, 401)
})
test('reject altered, foreign, future, expired and malformed grants', async () => {
  for (const auth of [
    vector.receipt,
    ...Object.values(gallery.tokens),
    vector.upload.slice(0, -2) + 'ZZ',
    token({ id: 'bad' }),
    token({ uid: 2 }),
    token({ env: 'production' }),
    token({ issued: vector.issued + 1 }),
    token({ issued: vector.issued - 300 }),
    token({ seconds: 301 }),
    token({ version: 'v2' }),
  ]) {
    const r = await send(body(), auth)
    assert.equal(r.status, 401)
    assert.ok(!(await r.text()).includes(auth))
  }
})
test('concurrent opaque / lossless uploads cannot mix versions', async () => {
  const auth = token({ uid: 1 })
  const responses = await Promise.all(['opaque', 'lossless'].map(kind => send(body(kind), auth)))
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409])
  const bucket = await runtime.getR2Bucket('GALLERY')
  for (const [i, size] of [64, 256, 512].entries()) {
    const obj = await bucket.get('staging/1/avatar/' + vector.id + '/' + size + '.webp')
    assert.deepEqual(Buffer.from(await obj.arrayBuffer()), sample(responses[0].ok ? 'opaque' : 'lossless', i))
  }
})

test('multipart count, type and size limits are enforced before writing', async () => {
  for (const edit of [
    f => f.delete('large'),
    f => f.append('medium', 'again'),
    f => f.append('extra', new Blob(['extra'])),
    f => f.set('large', 'text'),
    f => f.set('small', new Blob([sample('alpha', 0)], { type: 'image/png' })),
  ]) {
    assert.equal((await send(body('alpha', edit))).status, 400)
  }
  const large = n => new Blob([new Uint8Array(n)], { type: 'image/webp' })
  for (const [i, n] of [32, 128, 512].entries()) {
    assert.equal((await send(body('alpha', f => f.set(names[i], large(n * 1024 + 1))))).status, 413)
  }
  assert.equal((await send(body('alpha', f => f.set('small', large(1024 * 1024))))).status, 413)
  assert.equal((await send('not multipart')).status, 400)
})
test('reject fake, malformed, animated, oversized and undecodable WebP', async () => {
  const original = sample('alpha', 0)
  const mutated = edit => {
    const copy = Buffer.from(original)
    edit(copy)
    return copy
  }
  const damaged = original.subarray(0, original.indexOf('VP8 ') + 8 + 11)
  const truncated = Buffer.concat([damaged, Buffer.from([0])])
  truncated.writeUInt32LE(truncated.length - 8, 4)
  truncated.writeUInt32LE(11, truncated.indexOf('VP8 ') + 4)
  const bad = [
    Buffer.from('ffd8ffe0', 'hex'),
    Buffer.from('89504e470d0a1a0a', 'hex'),
    Buffer.from('GIF89a'),
    Buffer.from('<svg/>'),
    sample('opaque', 1),
    mutated(b => (b[20] |= 2)),
    mutated(b => b[24]++),
    mutated(b => b[4]++),
    mutated(b => b.write('EXIF', 30)),
    mutated(b => b.write('ANIM', 30)),
    mutated(b => b.write('XMP ', 30)),
    mutated(b => b.writeUInt32LE(0xffffffff, 34)),
    mutated(b => b[b.indexOf('VP8 ') + 14]++),
    Buffer.concat([original, Buffer.from('tail')]),
    truncated,
    // Same structurally valid header as the gallery receipt test.
    Buffer.from('524946461800000057454250565038200b0000001000009d012a400040000000', 'hex'),
  ]
  for (const [index, bytes] of bad.entries()) {
    const invalid = body('alpha', f => f.set('small', new Blob([bytes], { type: 'image/webp' })))
    assert.equal((await send(invalid)).status, 422, 'case ' + index)
  }
})
test('partial failure, timeout and storage loss never return a receipt', async () => {
  const bucket = await runtime.getR2Bucket('GALLERY')
  for (const [i, fault] of ['down', 'partial', 'late'].entries()) {
    const uid = 18000000 + i
    const auth = token({ uid })
    const response = await send(body(), auth, { 'Test-Fault': fault })
    assert.equal(response.status, fault === 'late' ? 408 : 503)
    const message = await response.text()
    assert.ok(!message.includes(auth) && !message.includes('receipt') && !message.includes('injected'))
    const prefix = 'staging/' + uid + '/avatar/' + vector.id + '/'
    assert.equal(Boolean(await bucket.head(prefix + '64.webp')), fault !== 'down')
    assert.equal(await bucket.head(prefix + '256.webp'), null)
    if (fault !== 'down') assert.equal((await send(body(), auth)).status, 409)
  }
})

test('missing, malformed and misleading lengths never bypass the stream cap', async () => {
  const headers = length => ({ 'Test-Fault': 'length:' + length })
  const auth = token({ uid: 20000000 })
  assert.equal((await send(body(), auth, headers('no'))).status, 400)
  assert.equal((await send(body(), auth, headers('12'))).status, 413)
  assert.equal((await send(body(), auth, headers('999999'))).status, 400)
  const big = body('alpha', f => f.set('large', new Blob([new Uint8Array(1024 * 1024)])))
  assert.equal((await send(big, auth, headers(''))).status, 413)
  assert.equal((await send(body(), auth, headers(''))).status, 200)
})

test('simple VP8 and VP8L without a profile also decode', async () => {
  for (const [i, kind] of ['opaque', 'lossless'].entries()) {
    const data = new FormData()
    for (const [index, field] of names.entries()) {
      const source = sample(kind, index)
      const coded = source.subarray(source.indexOf(i ? 'VP8L' : 'VP8 '))
      const bytes = Buffer.concat([source.subarray(0, 12), coded])
      bytes.writeUInt32LE(bytes.length - 8, 4)
      data.append(field, new Blob([bytes], { type: 'image/webp' }), 'simple.webp')
    }
    assert.equal((await send(data, token({ uid: 23000000 + i }))).status, 200)
  }
})
