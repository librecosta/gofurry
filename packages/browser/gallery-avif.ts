// Static, directly coded AV1 items. Resolve the primary item's properties,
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
  const matches = list.filter((b) => b.type === kind)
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
function location(d: DataView, id: number, data: number[][]) {
  const v = d.getUint8(0),
    read = cursor(d, 4)
  const a = read(1),
    b = read(1),
    ids = v === 2 ? 4 : 2,
    count = read(ids)
  check(v <= 2 && count <= 1024)
  let found = false
  for (let i = 0; i < count; i++) {
    const item = read(ids),
      method = v ? read(2) : 0,
      reference = read(2),
      base = read(b >> 4),
      extents = read(2)
    check(extents <= 128)
    for (let j = 0; j < extents; j++) {
      if (v) read(b & 15)
      const start = base + read(a >> 4),
        length = read(a & 15)
      if (item === id) {
        check(
          !found &&
            !method &&
            !reference &&
            extents === 1 &&
            length > 2 &&
            data.some(([lo, hi]) => lo <= start && start + length <= hi),
        )
        found = true
      }
    }
  }
  check(found)
}

export function avifPrimary(meta: Uint8Array, data: number[][]) {
  const list = boxes(new DataView(meta.buffer, meta.byteOffset, meta.length), 4)
  const pitm = one(list, 'pitm'),
    iinf = one(list, 'iinf')
  const id = pitm.getUint8(0) ? pitm.getUint32(4) : pitm.getUint16(4)
  const items = boxes(iinf, iinf.getUint8(0) ? 8 : 6)
  check(
    items.filter(({ type, body }) => {
      const v = body.getUint8(0)
      return (
        type === 'infe' &&
        (v === 2 || v === 3) &&
        (v === 2 ? body.getUint16(4) : body.getUint32(4)) === id &&
        tag(body, v === 2 ? 8 : 10) === 'av01'
      )
    }).length === 1,
  )
  location(one(list, 'iloc'), id, data)
  const group = boxes(one(list, 'iprp')),
    props = boxes(one(group, 'ipco')),
    map = one(group, 'ipma')
  const read = cursor(map, 4),
    count = read(4),
    wide = map.getUint8(3) & 1
  check(count <= 1024)
  let width = 0,
    height = 0,
    rotation: number | undefined,
    codec = false
  for (let i = 0; i < count; i++) {
    const primary = read(map.getUint8(0) ? 4 : 2) === id,
      n = read(1)
    for (let j = 0; j < n; j++) {
      const index = read(wide ? 2 : 1) & (wide ? 32767 : 127)
      if (!primary || !index) continue
      const { type, body } = props[index - 1]
      if (type === 'ispe') {
        check(!width)
        width = body.getUint32(4)
        height = body.getUint32(8)
      } else if (type === 'irot') {
        check(rotation === undefined && body.getUint8(0) <= 3)
        rotation = body.getUint8(0)
      } else if (type === 'imir') check(body.getUint8(0) <= 1)
      else if (type === 'av1C') codec = body.byteLength >= 4 && body.getUint8(0) === 129
      else check(type !== 'clap')
    }
  }
  check(codec && width && height)
  return { width, height, swap: !!((rotation ?? 0) % 2) }
}
