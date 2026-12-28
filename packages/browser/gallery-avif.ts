// Static AV1 / HEVC images and bounded grids. Resolve the primary item's properties,
// never the first ispe (which can describe an auxiliary image).
type Box = { type: string; body: DataView }
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('invalid_avif')
}
function tag(d: DataView, i: number) {
  return String.fromCharCode(d.getUint8(i), d.getUint8(i + 1), d.getUint8(i + 2), d.getUint8(i + 3))
}
function boxes(d: DataView, i = 0) {
  const list: Box[] = []
  while (i < d.byteLength) {
    const n = d.getUint32(i)
    check(n >= 8 && i + n <= d.byteLength && list.length < 1024)
    list.push({ type: tag(d, i + 4), body: new DataView(d.buffer, d.byteOffset + i + 8, n - 8) })
    i += n
  }
  return list
}
function one(list: Box[], kind: string) {
  const matches = list.filter(b => b.type === kind)
  check(matches.length === 1)
  return matches[0].body
}
function cursor(d: DataView, i: number) {
  return (size: number) => {
    check(size >= 0 && size <= 8)
    let n = 0
    while (size-- > 0) n = n * 256 + d.getUint8(i++)
    check(Number.isSafeInteger(n))
    return n
  }
}
function locations(d: DataView, data: number[][], inline: number) {
  const v = d.getUint8(0),
    read = cursor(d, 4)
  const a = read(1),
    b = read(1),
    ids = v === 2 ? 4 : 2,
    count = read(ids)
  check(v <= 2 && count <= 1024)
  const found = new Set<number>()
  for (let i = 0; i < count; i++) {
    const item = read(ids),
      method = v ? read(2) : 0,
      reference = read(2),
      base = read(b >> 4),
      extents = read(2)
    let valid = true
    check(extents <= 128 && !found.has(item))
    for (let j = 0; j < extents; j++) {
      if (v) read(b & 15)
      const start = base + read(a >> 4),
        length = read(a & 15)
      if (
        reference ||
        !length ||
        !(method === 1
          ? start + length <= inline
          : method === 0 && data.some(([lo, hi]) => lo <= start && start + length <= hi))
      )
        valid = false
    }
    if (valid && extents) found.add(item)
  }
  return found
}

export function avifPrimary(meta: Uint8Array, data: number[][], heic = false) {
  const list = boxes(new DataView(meta.buffer, meta.byteOffset, meta.length), 4)
  const pitm = one(list, 'pitm'),
    iinf = one(list, 'iinf')
  const id = pitm.getUint8(0) ? pitm.getUint32(4) : pitm.getUint16(4)
  const items = boxes(iinf, iinf.getUint8(0) ? 8 : 6)
  const coded = heic ? 'hvc1' : 'av01'
  const types = new Map<number, string>()
  for (const { type, body } of items) {
    const v = body.getUint8(0)
    check(type === 'infe' && (v === 2 || v === 3))
    const key = v === 2 ? body.getUint16(4) : body.getUint32(4)
    check(!types.has(key))
    types.set(key, tag(body, v === 2 ? 8 : 10))
  }
  const valid = locations(one(list, 'iloc'), data, list.find(b => b.type === 'idat')?.body.byteLength ?? 0)
  const grid = types.get(id) === 'grid'
  check(valid.has(id) && (grid || types.get(id) === coded))
  const tiles = new Set<number>()
  if (grid) {
    const refs = one(list, 'iref'),
      size = refs.getUint8(0) ? 4 : 2
    for (const ref of boxes(refs, 4)) {
      if (ref.type !== 'dimg') continue
      const read = cursor(ref.body, 0)
      if (read(size) !== id) continue
      const count = read(2)
      check(count && count <= 1024 && !tiles.size)
      for (let i = 0; i < count; i++) {
        const tile = read(size)
        check(valid.has(tile) && types.get(tile) === coded && !tiles.has(tile))
        tiles.add(tile)
      }
    }
    check(tiles.size)
  }
  const group = boxes(one(list, 'iprp')),
    props = boxes(one(group, 'ipco')),
    map = one(group, 'ipma')
  const read = cursor(map, 4),
    count = read(4),
    wide = map.getUint8(3) & 1
  check(count <= 1024)
  let crop: DataView | undefined,
    pixels = 0
  let width = 0,
    height = 0,
    rotation: number | undefined,
    codec = false
  for (let i = 0; i < count; i++) {
    const key = read(map.getUint8(0) ? 4 : 2),
      primary = key === id,
      n = read(1)
    let hasCodec = false,
      area = 0
    for (let j = 0; j < n; j++) {
      const index = read(wide ? 2 : 1) & (wide ? 32767 : 127)
      if (!index) continue
      const { type, body } = props[index - 1]
      if (type === (heic ? 'hvcC' : 'av1C'))
        hasCodec = body.byteLength >= (heic ? 23 : 4) && body.getUint8(0) === (heic ? 1 : 129)
      if (!primary) {
        if (type === 'ispe' && tiles.has(key)) area = body.getUint32(4) * body.getUint32(8)
        continue
      }
      if (type === 'ispe') {
        check(!width)
        width = body.getUint32(4)
        height = body.getUint32(8)
      } else if (type === 'irot') {
        check(rotation === undefined && body.getUint8(0) <= 3)
        rotation = body.getUint8(0)
      } else if (type === 'imir') check(body.getUint8(0) <= 1)
      else if (type === 'clap') {
        check(!crop && body.byteLength === 32)
        crop = body
      }
    }
    if (primary) codec = hasCodec
    if (tiles.delete(key)) {
      check(hasCodec && area)
      pixels += area
    }
  }
  check(
    !tiles.size &&
      pixels <= 120000000 &&
      (grid || codec) &&
      width &&
      height &&
      width <= 32768 &&
      height <= 32768 &&
      width * height <= 100000000,
  )
  if (crop) {
    const edge = (at: number, limit: number) => {
      const c = crop!,
        length = c.getUint32(at) / c.getUint32(at + 4),
        delta = c.getInt32(at + 16) / c.getUint32(at + 20)
      check(Number.isInteger(length) && length > 0 && length + Math.abs(delta) * 2 <= limit)
      return length
    }
    width = edge(0, width)
    height = edge(8, height)
  }
  return { width, height, swap: !!((rotation ?? 0) % 2) }
}
