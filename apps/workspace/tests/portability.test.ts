import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'
import { Volume, segment, volumeLimit, volumeEnd } from '../src/features/resources/volume.ts'
import { remaining } from '../src/features/gallery/uploads/bytes.ts'

test('weekly availability subtracts both counters once and clamps after a downgrade', () => {
  for (const limit of [2000, 500e9]) {
    assert.equal(remaining(limit, 0, 0), limit)
    assert.equal(remaining(limit, 1, 1), limit - 2)
    assert.equal(remaining(limit, limit - 1, 1), 0)
    assert.equal(remaining(limit, limit + 1, 20), 0)
  }
})
test('portable path components cannot escape or collide', () => {
  for (const name of [
    '..',
    '中文/写真',
    'C:\\temp',
    'COM1.jpeg',
    'con.txt',
    'NUL. ',
    'a'.repeat(300) + '.jpg',
    '\u202etxt',
  ]) {
    const part = segment({ name, id: '123' }, true)
    assert.ok(!/[<>:"/\\|?*\u202e]/.test(part))
    assert.ok(!/^(con|nul|com1)\./i.test(part))
    assert.ok(Buffer.byteLength(part) < 256)
    assert.notEqual(part, segment({ name, id: '124' }, true))
  }
})
test('independent UTF-8 STORE volume with an empty folder and chunked original', async () => {
  const volume = new Volume()
  await volume.add('雪/イベント/', [])
  const raw = Buffer.from([0, 1, 2, 255, 254, 123])
  await volume.add('雪/イベント/🌊.gif', [raw.subarray(0, 3), raw.subarray(3)])
  const data = Buffer.from(await volume.finish().arrayBuffer())
  assert.equal(data.readUInt32LE(data.length - 22), 0x06054b50)
  assert.equal(data.readUInt16LE(data.length - 12), 2)
  const first = data.readUInt32LE(data.length - 6)
  assert.equal(data.readUInt32LE(first), 0x02014b50)
  const second = first + 46 + data.readUInt16LE(first + 28)
  const local = data.readUInt32LE(second + 42)
  assert.equal(data.readUInt32LE(local), 0x04034b50)
  assert.equal(data.readUInt16LE(local + 6), 0x800)
  assert.equal(data.readUInt32LE(local + 14), crc32(raw))
  assert.equal(data.readUInt32LE(local + 18), raw.length)
  const start = local + 30 + data.readUInt16LE(local + 26)
  assert.equal(data.subarray(local + 30, start).toString(), '雪/イベント/🌊.gif')
  assert.deepEqual(data.subarray(start, first), raw)
  assert.ok(volumeLimit < 2 ** 32)
})

test('partition a synthetic 100 GB account without allocating any file bodies', () => {
  const page = Array.from({ length: 100 }, () => ({ bytes: 50_000_000 }))
  let parts = 0,
    bytes = 0
  for (let i = 0; i < 20; i++) {
    let offset = 0
    while (offset < page.length) {
      const end = volumeEnd(page, offset)
      assert.equal(end - offset, 2)
      bytes += (end - offset) * page[0].bytes
      parts++
      offset = end
    }
  }
  assert.equal(parts, 1000)
  assert.equal(bytes, 100e9)
  assert.equal(volumeEnd([{ bytes: volumeLimit }, { bytes: 1 }], 0), 1)
  assert.equal(
    volumeEnd(
      Array.from({ length: 200 }, () => ({ bytes: 1 })),
      0,
    ),
    100,
  )
  assert.throws(() => volumeEnd([{ bytes: volumeLimit + 1 }], 0))
})
