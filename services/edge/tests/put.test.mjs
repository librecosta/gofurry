import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'
import {createCipheriv, createDecipheriv, randomBytes, createHash, createHmac, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { Miniflare } from 'miniflare'
import vector from './gallery-vector.json' with { type: 'json' }
import avatar from './vector.json' with { type: 'json' }

const origin = 'https://web.example.org',
  url = 'https://edge.example.org/v1/uploads/gallery'
const wasm = readdirSync('dist').filter(f => f.endsWith('.wasm'))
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
 if(fault==='read-down')return worker.fetch(request,{...env,GALLERY:{get(){throw Error()}}})
 if(fault==='expiry'){now+=300000;return worker.fetch(request,env)}
 if(fault==='near'){now+=599000;return worker.fetch(request,env)}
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
            ...Object.fromEntries(wasm.map(file => ['dist/' + file, { type: 'wasm', contents: readFileSync('dist/' + file) }])),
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
const file = name => readFileSync('tests/images/' + name)
const sign = parts => {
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
    ['still.heic',64,32],['still.bmp',64,32],['still.gif',64,32],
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
    const original = await reader(g, true).get()
    assert.equal(original.headers.get('Content-Type'), g.fields[8])
    assert.deepEqual(Buffer.from(await original.arrayBuffer()), data)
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
test('animated originals bind measured frame budgets to the receipt', async () => {
  for (const ext of ['gif', 'png', 'webp']) {
    const g = grant(file('motion.' + ext), ext)
    g.fields.push('2,200,' + (ext === 'gif' ? 1 : 0))
    const wrong = [...g.fields]
    wrong[15] = '1,100,0'
    assert.equal((await g.send('', undefined, sign(wrong))).status, 422)
    const result = await g.send()
    assert.equal(result.status, 200, ext)
    const parts = [...g.fields]
    parts[1] = 'gallery-complete'
    parts[14] = vector.confirm_before
    assert.equal((await result.json()).receipt, sign(parts))
    const download = await reader(g, true).get()
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), file('motion.' + ext))
    const cut = file('motion.' + ext).subarray(0, -2)
    const bad = grant(cut, ext)
    bad.fields.push(g.fields[15])
    assert.equal((await bad.send()).status, 422)
  }
})
test('reject undeclared motion, wrong dimensions, bad checksum and short or oversized streams', async () => {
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
  assert.ok(results.some(r => r.status === 200))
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

function reader(g, download = false) {
  const f = g.fields
  const fields = [
    'v1',
    'gallery-read',
    f[2],
    f[5],
    f[4],
    f[6],
    download ? 'download' : 'inline',
    f[7],
    f[8],
    f[9],
    f[12],
    download ? Buffer.from('海岸 (写生).png').toString('base64url') : '-',
    vector.issued,
    vector.issued + (f[6] === 'original' ? 300 : 600),
    'A'.repeat(26),
  ]
  const path = 'https://edge.example.org/v1/gallery/' + f[4] + '/' + f[6]
  return {
    fields,
    path,
    get: (headers = {}, token = sign(fields), base = path, method = 'GET') =>
      runtime.dispatchFetch(base + '?token=' + token, { headers, method }),
  }
}
test('private read, download, ranges and missing objects', async () => {
  const d = file('still.png'),
    g = grant(d, 'png'),
    r = reader(g)
  assert.equal((await r.get()).status, 404)
  assert.equal((await g.send()).status, 200)
  const res = await r.get()
  assert.equal(res.status, 200)
  for (const [h, v] of Object.entries({
    'Content-Type': 'image/png',
    'Content-Disposition': 'inline',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'private, no-store',
    'Accept-Ranges': 'bytes',
  }))
    assert.equal(res.headers.get(h), v)
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), d)
  const download = await reader(g, true).get()
  assert.ok(
    download.headers
      .get('Content-Disposition')
      .includes("filename*=UTF-8''%E6%B5%B7%E5%B2%B8%20%28%E5%86%99%E7%94%9F%29.png"),
  )
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), d)
  for (const [value, start, end] of [
    ['0-3', 0, 3],
    ['-7', d.length - 7, d.length - 1],
    ['23-', 23, d.length - 1],
    ['0-9999', 0, d.length - 1],
  ]) {
    const part = await r.get({ Range: 'bytes=' + value })
    assert.equal(part.status, 206)
    assert.equal(part.headers.get('X-Content-SHA256'), createHash('sha256').update(d).digest('hex'))
    assert.equal(part.headers.get('Content-Range'), 'bytes ' + start + '-' + end + '/' + d.length)
    assert.deepEqual(Buffer.from(await part.arrayBuffer()), d.subarray(start, end + 1))
  }
  for (const bad of ['bytes=3-1', 'bytes=0-1,3-4', 'bytes=-0', 'bytes=999-']) {
    const part = await r.get({ Range: bad })
    assert.equal(part.status, 416)
    assert.equal(part.headers.get('Content-Range'), 'bytes */' + d.length)
  }
  assert.equal((await r.get({ 'Test-Fault': 'read-down' })).status, 503)
  assert.equal((await r.get({ 'Test-Fault': 'expiry' })).status, 403)
})
test('read grants are path, environment, purpose and variant specific', async () => {
  const g = grant(file('still.webp'), 'webp', 64, 32, 'thumbnail'),
    r = reader(g)
  assert.equal((await g.send()).status, 200)
  const fresh = await r.get({ Origin: origin })
  assert.equal(fresh.headers.get('Cache-Control'), 'private, max-age=300, must-revalidate')
  assert.equal(fresh.headers.get('Access-Control-Allow-Origin'), origin)
  assert.match(fresh.headers.get('Access-Control-Expose-Headers'), /Content-Range/)
  assert.equal(
    (await r.get({ 'Test-Fault': 'near' })).headers.get('Cache-Control'),
    'private, max-age=1, must-revalidate',
  )
  for (const token of [
    sign(g.fields),
    vector.receipts.thumbnail,
    avatar.upload,
    avatar.receipt,
    sign(r.fields) + 'a',
    '',
  ]) {
    assert.equal((await r.get({}, token)).status, 403)
  }
  for (const [index, v] of [
    [2, 'production'],
    [3, vector.account_id.replace(/.$/, '9')],
    [6, 'download'],
    [7, 'other'],
    [8, 'image/png'],
    [12, vector.issued + 1],
    [13, vector.issued + 601],
  ]) {
    const parts = [...r.fields]
    parts[index] = v
    assert.equal((await r.get({}, sign(parts))).status, 403)
  }
  assert.equal((await r.get({}, undefined, r.path.replace('thumbnail', 'preview'))).status, 403)
  assert.equal((await r.get({}, undefined, r.path.replace(g.fields[4], vector.image_id))).status, 403)
  assert.equal((await r.get({ Origin: 'https://other.example.org' })).status, 403)
  assert.equal((await g.send('', undefined, sign(r.fields))).status, 401)
})

test('read and download grants cannot follow a different content prefix', async () => {
  const first = grant(file('still.png'), 'png')
  const next = grant(file('still.png'), 'png')
  for (const item of [first, next]) assert.equal((await item.send()).status, 200)
  const oldRead = reader(first)
  const nextRead = reader(next)
  assert.equal((await oldRead.get({}, sign(oldRead.fields), nextRead.path)).status, 403)
  const bucket = await runtime.getR2Bucket('GALLERY')
  await bucket.delete(first.key)
  assert.equal((await oldRead.get()).status, 404)
  assert.equal((await nextRead.get()).status, 200)
  assert.equal((await reader(next, true).get()).status, 200)
})
test('encrypted share grants strip metadata, bind imports and reject token substitution or expiry',async()=>{
 const key=createHash('sha256').update('gofurry-share-v1:').update(Buffer.from(vector.key,'base64url')).digest()
 const path='gallery/'+randomUUID()+'/'+randomUUID()+'/original.jpg'
 const photo=file('exif6.jpg')
 const secret=Buffer.from('Copyright, Artist, GPS')
 const jpeg=Buffer.concat([photo.subarray(0,2),Buffer.from([255,254,0,secret.length+2]),secret,photo.subarray(2)])
 const bucket=await runtime.getR2Bucket('GALLERY')
 await bucket.put(path,jpeg)
 const issue=options=>{
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
 const payload={action:'save',variant:'original',width:32,height:64,until:1760000090,key:path,strip:true,mime:'image/jpeg',bytes:jpeg.length,
 hash:createHash('sha256').update(jpeg).digest('hex'),...options}
 return Buffer.concat([iv,cipher.update(JSON.stringify(payload)),cipher.final(),cipher.getAuthTag()]).toString('base64url')
 }
 const read=token=>runtime.dispatchFetch('https://edge.example.org/v1/shared',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token}})
 for(const t of [issue({until:1760000000}),issue({})+'AA',vector.tokens.original])assert.equal((await read(t)).status,403)
 const clean=await read(issue({adult:true}))
 assert.equal(clean.status,200)
 assert.match(clean.headers.get('Cache-Control'),/no-store/)
 assert.ok(clean.headers.get('X-Import-Receipt'))
 const receipt=Buffer.from(clean.headers.get('X-Import-Receipt'),'base64url')
 const decipher=createDecipheriv('aes-256-gcm',key,receipt.subarray(0,12))
 decipher.setAuthTag(receipt.subarray(-16))
 const decision=JSON.parse(Buffer.concat([decipher.update(receipt.subarray(12,-16)),decipher.final()]))
 assert.equal(decision.adult,true)
 const cleaned=Buffer.from(await clean.arrayBuffer())
 assert.ok(cleaned.length>0&&!cleaned.includes(secret))
 assert.equal((await read(issue({variant:'preview'}))).status,422)
 assert.equal((await read(issue({variant:'preview',strip:false}))).status,403)
 const raw=await read(issue({action:'download',strip:false}))
 assert.equal(raw.headers.get('X-Import-Receipt'),null)
 assert.deepEqual(Buffer.from(await raw.arrayBuffer()),jpeg)
})

// A complete 64x64 VP8 container header with no decodable pixel payload.
// Same specimen as the avatar and browser rejection tests.
test('gallery receipts attest bytes and structure, not raster decoding', async () => {
  const header = Buffer.from('524946461800000057454250565038200b0000001000009d012a400040000000', 'hex')
  const preview = grant(header, 'webp', 64, 64, 'preview')
  assert.equal((await preview.send()).status, 200)
  assert.equal((await grant(header, 'webp', 63, 64, 'preview').send()).status, 422)
})

test('preflight reuse never authorizes a private media request', async () => {
  for (const [path, method] of [['/v1/shared', 'POST'], ['/v1/uploads/gallery', 'PUT']]) {
    const endpoint = new URL(path, url).href
    const preflight = (Origin, requested = 'authorization,content-type') =>
      runtime.dispatchFetch(endpoint, {
        method: 'OPTIONS',
        headers: { Origin, 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': requested },
      })
    const ok = await preflight(origin)
    assert.equal(ok.status, 204)
    assert.equal(ok.headers.get('Access-Control-Max-Age'), '60')
    assert.equal(ok.headers.get('Access-Control-Allow-Origin'), origin)
    assert.equal(ok.headers.get('Access-Control-Allow-Credentials'), null)
    assert.equal(ok.headers.get('Vary'), 'Origin')
    assert.equal((await preflight('https://other.example.org')).status, 403)
    assert.equal((await preflight(origin, 'authorization,x-other')).status, 403)
    const denied = await runtime.dispatchFetch(endpoint, { method, headers: { Origin: origin } })
    assert.equal(denied.status, method === 'PUT' ? 401 : 403)
    assert.match(denied.headers.get('Cache-Control'), /no-store/)
  }
})
