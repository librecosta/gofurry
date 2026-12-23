import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { Miniflare } from 'miniflare'
import vector from './gallery-vector.json' with { type: 'json' }
import avatar from './vector.json' with { type: 'json' }

const origin = 'https://web.example.org',
  url = 'https://edge.example.org/v1/uploads/gallery'
const wasm = readdirSync('dist').find((f) => f.endsWith('.wasm'))
const runtime = new Miniflare({
  cf: false,
  workers: [
    {
      config: {
        name: 'gallery',
        compatibilityDate: '2026-12-16',
        manifest: {
          mainModule: 'test.mjs',
          modules: {
            'test.mjs': {
              type: 'esm',
              contents: `
import worker from './dist/index.js'
export default {fetch(request,env){
 let now=1760000000000
 Date.now=()=>now
 const fault=request.headers.get('Test-Fault')
 if(!fault)return worker.fetch(request,env)
 const store=env.GALLERY
 const GALLERY={head:key=>store.head(key),async put(...args){
 if(fault==='down')throw Error()
 const result=await store.put(...args)
 if(fault==='late')now+=900000
 if(fault==='ambiguous')throw Error()
 return result
 }}
 const headers=new Headers(request.headers)
 headers.delete('Content-Length')
 if(fault==='length')headers.set('Content-Length','1000')
 let body=request.body
 if(fault==='broken')body=new ReadableStream({start(c){c.error(Error())}})
 return worker.fetch({url:request.url,method:request.method,body,headers},{...env,GALLERY})
}}`,
            },
            'dist/index.js': { type: 'esm', contents: readFileSync('dist/index.js', 'utf8') },
            ['dist/' + wasm]: { type: 'wasm', contents: readFileSync('dist/' + wasm) },
          },
        },
        env: {
          ENVIRONMENT: { type: 'text', value: 'development' },
          GALLERY_SIGNING_KEY: { type: 'text', value: vector.key },
          ALLOWED_ORIGINS: { type: 'text', value: origin },
          GALLERY: { type: 'r2', name: 'private' },
        },
      },
    },
  ],
})
after(() => runtime.dispose())
const file = (name) => readFileSync('tests/images/' + name)
const sign = (parts) => {
  const payload = parts.join('.')
  return (
    payload +
    '.' +
    createHmac('sha256', Buffer.from(vector.key, 'base64url')).update(payload).digest('base64url')
  )
}
function grant(data, ext = 'webp', width = 64, height = 32, variant = 'original') {
  const id = randomUUID().replace(/^(.{14})./, (_, prefix) => prefix + '7')
  const key = ['gallery', vector.account_id, id, variant + '.' + ext].join('/')
  const mime = 'image/' + (ext === 'jpg' ? 'jpeg' : ext)
  const fields = [
    'v1',
    'gallery-upload',
    'development',
    vector.upload_id,
    id,
    vector.account_id,
    variant,
    Buffer.from(key).toString('base64url'),
    mime,
    data.length,
    width,
    height,
    createHash('sha256').update(data).digest('hex'),
    vector.issued,
    vector.expires,
  ]
  return {
    key,
    fields,
    send: (fault = '', body = data, token = sign(fields)) =>
      runtime.dispatchFetch(url, {
        method: 'PUT',
        body,
        headers: {
          Origin: origin,
          'Content-Type': mime,
          Authorization: 'Bearer ' + token,
          'Test-Fault': fault,
        },
      }),
  }
}
test('real static containers, dimensions, conditional storage and receipts', async () => {
  for (const [name, w, h] of [
    ['still.webp', 64, 32],
    ['still.png', 64, 32],
    ['exif6.jpg', 32, 64],
    ['exif2.jpg', 64, 32],
    ['still.avif', 64, 32],
    ['rotated.avif', 32, 64],
    ['thin.png', 16384, 1],
  ]) {
    const data = file(name)
    const g = grant(data, name.split('.')[1], w, h)
    const res = await g.send()
    assert.equal(res.status, 200, name)
    const parts = [...g.fields]
    parts[1] = 'gallery-complete'
    parts[14] = vector.confirm_before
    assert.equal((await res.json()).receipt, sign(parts))
    const bucket = await runtime.getR2Bucket('GALLERY')
    const obj = await bucket.get(g.key)
    assert.equal(obj.httpMetadata.cacheControl, 'private, no-store')
    assert.deepEqual(Buffer.from(await obj.arrayBuffer()), data)
    assert.equal((await g.send('missing')).status, 200)
    assert.equal((await bucket.head(g.key)).version, obj.version)
  }
})
test('bad signatures, purposes, variants, paths, expiry, claims and origin', async () => {
  const d = file('still.webp')
  const g = grant(d)
  for (const token of [avatar.upload, avatar.receipt, sign(g.fields) + 'x', vector.receipts.original]) {
    assert.equal((await g.send('', d, token)).status, 401)
  }
  for (const [i, v] of [
    [0, 'v2'],
    [1, 'gallery-complete'],
    [2, 'production'],
    [3, 'bad'],
    [4, 'bad'],
    [5, 'bad'],
    [6, 'fake'],
    [7, 'bad'],
    [8, 'image/jpeg'],
    [10, 65536],
    [14, vector.expires + 1],
  ]) {
    const parts = [...g.fields]
    parts[i] = v
    assert.equal((await g.send('', d, sign(parts))).status, 401)
  }
  const past = [...g.fields]
  past[13] -= 900
  past[14] -= 900
  assert.equal((await g.send('', d, sign(past))).status, 401)
  for (const o of [origin, 'https://other.example.org']) {
    assert.equal(
      (
        await runtime.dispatchFetch(url, {
          method: 'OPTIONS',
          headers: {
            Origin: o,
            'Access-Control-Request-Method': 'PUT',
            'Access-Control-Request-Headers': 'content-type, authorization',
          },
        })
      ).status,
      o === origin ? 204 : 403,
    )
  }
})
test('reject motion, wrong dimensions, bad checksum and short or oversized streams', async () => {
  const d = file('still.webp'),
    bucket = await runtime.getR2Bucket('GALLERY')
  for (const ext of ['avif', 'webp', 'png', 'gif']) {
    const g = grant(file('motion.' + ext), ext === 'gif' ? 'png' : ext)
    assert.equal((await g.send()).status, 422)
    assert.equal(await bucket.head(g.key), null)
  }
  assert.equal((await grant(d, 'webp', 63).send()).status, 422)
  const g = grant(d)
  for (const data of [Buffer.concat([d, d]), d.subarray(1), Buffer.from(d).fill(1, d.length - 5)]) {
    assert.equal((await g.send('missing', data)).status, 422)
    assert.equal(await bucket.head(g.key), null)
  }
  for (const fault of ['broken', 'length', 'down']) {
    assert.ok((await g.send(fault)).status >= 400)
    assert.equal(await bucket.head(g.key), null)
  }
  await bucket.put(g.key, d)
  assert.equal((await g.send()).status, 409)
})
test('ambiguous and late writes need a verified retry', async () => {
  for (const fault of ['ambiguous', 'late']) {
    const g = grant(file('still.webp'), 'webp', 64, 32, 'preview')
    assert.equal((await g.send(fault)).status, fault === 'late' ? 408 : 503)
    assert.equal((await g.send()).status, 200)
  }
})
test('multi-chunk original', async () => {
  const png = file('still.png')
  const extra = Buffer.alloc(12 + 12 * 1024 * 1024)
  extra.writeUInt32BE(extra.length - 12)
  extra.write('tEXtNote\0', 4)
  extra.fill(65, 13, extra.length - 4)
  extra.writeUInt32BE(crc32(extra.subarray(4, -4)), extra.length - 4)
  const d = Buffer.concat([png.subarray(0, 33), extra, png.subarray(33)])
  assert.equal((await grant(d, 'png').send()).status, 200)
})

test('concurrent attempts cannot overwrite and late checksum failure cannot publish any object', async () => {
  const bytes = file('still.webp')
  const g = grant(bytes, 'webp', 64, 32, 'thumbnail')
  const results = await Promise.all([g.send(), g.send()])
  assert.ok(results.some((r) => r.status === 200))
  const bucket = await runtime.getR2Bucket('GALLERY')
  const obj = await bucket.get(g.key)
  assert.deepEqual(Buffer.from(await obj.arrayBuffer()), bytes)
  const large = Buffer.alloc(2 * 1024 * 1024)
  large.writeUInt32BE(large.length - 12)
  large.write('tEXtNote\0', 4)
  large.fill(65, 13, large.length - 4)
  large.writeUInt32BE(crc32(large.subarray(4, -4)), large.length - 4)
  const png = file('still.png')
  const image = Buffer.concat([png.subarray(0, 33), large, png.subarray(33)])
  const attempt = grant(image, 'png')
  attempt.fields[12] = '0'.repeat(64)
  assert.equal((await attempt.send()).status, 422)
  assert.equal(await bucket.head(attempt.key), null)
})
