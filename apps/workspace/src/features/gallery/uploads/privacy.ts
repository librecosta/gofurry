// Rewrite only metadata segments. A container we cannot safely rebuild never
// reaches the grant request. Entropy-coded scans and frames are copied verbatim.
export type Privacy = 'keep' | 'location' | 'clear'
type Block = Uint8Array<ArrayBuffer>
const encoder = new TextEncoder()
const name = (a: Block, p: number, n: number) => String.fromCharCode(...a.subarray(p, p + n))
const view = (a: Block) => new DataView(a.buffer, a.byteOffset, a.length)
function requireSafe(ok: unknown): asserts ok {
  if (!ok) throw Error('privacy_unsupported')
}
function join(...parts: Block[]) {
  const b = new Uint8Array(parts.reduce((n, x) => n + x.length, 0))
  let i = 0
  for (const part of parts) {
    b.set(part, i)
    i += part.length
  }
  return b
}

// Compact TIFF into fresh storage. Never leave unreachable GPS values,
// thumbnail bytes, offsets or entry padding in the output.
function exif(raw: Block, all: boolean): Block {
  const prefix = name(raw, 0, 6) === 'Exif\0\0' ? 6 : 0
  const b = raw.subarray(prefix),
    v = view(b),
    little = v.getUint16(0) === 0x4949
  const u16 = (i: number) => v.getUint16(i, little),
    u32 = (i: number) => v.getUint32(i, little)
  requireSafe((little || u16(0) === 0x4d4d) && u16(2) === 42 && b.length <= 1048576)
  const out = new Uint8Array(b.length + 65536),
    w = view(out)
  out.set(b.subarray(0, 4))
  w.setUint32(4, 8, little)
  let head = 8,
    modified = false
  const seen = new Set<number>()
  function copy(offset: number, depth: number): number {
    requireSafe(offset >= 8 && depth <= 2 && !seen.has(offset))
    seen.add(offset)
    const count = u16(offset),
      end = offset + 2 + 12 * count,
      entries: number[] = []
    requireSafe(count <= 4096 && end + 4 <= b.length)
    if (u32(end)) modified = true
    for (let p = offset + 2; p < end; p += 12) {
      const tag = u16(p)
      if (tag === 0x8825 || tag === 513 || tag === 514 || tag === 0x14a) {
        modified = true
        continue
      }
      if (all && !(depth === 0 && tag === 274)) {
        modified = true
        continue
      }
      if (all) {
        requireSafe(u16(p + 2) === 3 && u32(p + 4) === 1 && u16(p + 8) >= 1 && u16(p + 8) <= 8)
      }
      // Private maker offsets, embedded XMP, IPTC and geospatial TIFF
      // directories cannot be safely relocated without a vendor parser.
      requireSafe(![37500, 700, 33723, 34377, 34735, 34736, 34737, 273, 279, 324, 325].includes(tag))
      entries.push(p)
    }
    const start = head
    head += 6 + entries.length * 12
    w.setUint16(start, entries.length, little)
    for (const [i, p] of entries.entries()) {
      const q = start + 2 + 12 * i,
        tag = u16(p),
        type = u16(p + 2)
      out.set(b.subarray(p, p + 8), q)
      if (tag === 34665 || tag === 40965) {
        requireSafe(type === 4 && u32(p + 4) === 1)
        w.setUint32(q + 8, copy(u32(p + 8), depth + 1), little)
        continue
      }
      const size = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8][type] * u32(p + 4)
      requireSafe(size > 0 && size <= b.length)
      if (size <= 4) out.set(b.subarray(p + 8, p + 8 + size), q + 8)
      else {
        const src = u32(p + 8)
        requireSafe(src >= 8 && src + size <= b.length)
        w.setUint32(q + 8, head, little)
        out.set(b.subarray(src, src + size), head)
        head += size + (size % 2)
      }
    }
    return start
  }
  copy(u32(4), 0)
  if (!all && !modified) return raw
  return w.getUint16(8, little) ? join(raw.subarray(0, prefix), out.slice(0, head)) : new Uint8Array()
}
const geo =
  /gps|location|geotag|geolocation|latitude|longitude|altitude|country|province|state$|city|sublocation|placeName|address|postalCode|regionName|worldRegion|^geographicArea$/i
function isPosition(field: Element | Attr) {
  return (
    geo.test(field.localName) ||
    (field.namespaceURI === 'http://www.w3.org/2003/01/geo/wgs84_pos#' &&
      /^(lat|long|alt|lat_long|point)$/i.test(field.localName))
  )
}
function xmp(data: Block) {
  requireSafe(data.length <= 1048576)
  const xml = new TextDecoder('utf-8', { fatal: true }).decode(data)
  requireSafe(!/<!DOCTYPE|<!ENTITY|ExtendedXMP|<[^>]*:Thumbnails/i.test(xml))
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  requireSafe(!doc.querySelector('parsererror'))
  let changed = false
  for (const node of Array.from(doc.getElementsByTagName('*'))) {
    if (isPosition(node)) {
      node.remove()
      changed = true
      continue
    }
    for (const a of Array.from(node.attributes))
      if (!a.name.startsWith('xmlns') && isPosition(a)) {
        node.removeAttributeNode(a)
        changed = true
      }
  }
  return changed ? encoder.encode(new XMLSerializer().serializeToString(doc)) : data
}
function photoshop(data: Block) {
  requireSafe(name(data, 0, 14) === 'Photoshop 3.0\0')
  const parts = [data.subarray(0, 14)]
  for (let p = 14; p < data.length;) {
    const start = p
    requireSafe(name(data, p, 4) === '8BIM')
    const id = view(data).getUint16(p + 4)
    p += 6
    p += (data[p] + 2) & ~1
    const size = view(data).getUint32(p)
    p += 4
    const end = p + size
    requireSafe(end <= data.length)
    if (id === 1028) {
      const fields: Block[] = []
      while (p < end) {
        requireSafe(data[p] === 28)
        const n = view(data).getUint16(p + 3)
        requireSafe(n < 32768 && p + 5 + n <= end)
        if (!(data[p + 1] === 2 && [26, 27, 90, 92, 95, 100, 101].includes(data[p + 2])))
          fields.push(data.subarray(p, p + 5 + n))
        p += 5 + n
      }
      const body = join(...fields),
        prefix = data.slice(start, end - size)
      view(prefix).setUint32(prefix.length - 4, body.length)
      parts.push(prefix, body, new Uint8Array(body.length % 2))
    } else if (![1033, 1036, 1061].includes(id)) {
      requireSafe([1005, 1006, 1024, 1039, 1049, 1050, 1057, 1062, 1064].includes(id))
      parts.push(data.subarray(start, end + (size % 2)))
    }
    p = end + (size % 2)
  }
  return join(...parts)
}

// Keep only rendering transforms in an RGB matrix profile. Rebuild the
// directory to remove descriptions, rights, device IDs and unused padding.
function profile(b: Block) {
  requireSafe(b.length <= 1048576)
  const v = view(b)
  requireSafe(name(b, 36, 4) === 'acsp' && name(b, 16, 4) === 'RGB ' && v.getUint32(0) === b.length)
  const count = v.getUint32(128),
    tags: Block[] = [],
    values: Block[] = []
  requireSafe(count <= 128)
  for (let i = 0; i < count; i++) {
    const p = 132 + i * 12,
      t = name(b, p, 4)
    if (['desc', 'cprt', 'dmnd', 'dmdd', 'vued', 'meta', 'tech', 'chrm', 'lumi', 'view', 'meas'].includes(t))
      continue
    requireSafe(/^(rXYZ|gXYZ|bXYZ|wtpt|bkpt|[rgb]TRC|chad)$/.test(t))
    const start = v.getUint32(p + 4),
      len = v.getUint32(p + 8)
    requireSafe(
      start + len <= b.length && len >= 12 && ['XYZ ', 'curv', 'para', 'sf32'].includes(name(b, start, 4)),
    )
    const signature = name(b, start, 4)
    const expected =
      signature === 'XYZ '
        ? 20
        : signature === 'sf32'
          ? 44
          : signature === 'curv'
            ? 12 + v.getUint32(start + 8) * 2
            : 12 + 4 * [1, 3, 4, 5, 7][v.getUint16(start + 8)]
    requireSafe(len === expected && v.getUint32(start + 4) === 0)
    tags.push(b.slice(p, p + 12))
    values.push(b.subarray(start, start + len), new Uint8Array((4 - (len % 4)) % 4))
  }
  requireSafe(tags.length >= 7)
  const h = b.slice(0, 132)
  h.fill(0, 4, 8)
  h.fill(0, 24, 36)
  h.fill(0, 40, 64)
  h.fill(0, 80, 128)
  view(h).setUint32(128, tags.length)
  let n = 132 + tags.length * 12
  tags.forEach((tag, i) => {
    view(tag).setUint32(4, n)
    n += values[i * 2].length + values[i * 2 + 1].length
  })
  requireSafe(n <= 1048576)
  view(h).setUint32(0, n)
  return join(h, ...tags, ...values)
}
function jpeg(b: Block, all: boolean) {
  const out = [b.subarray(0, 2)]
  let p = 2
  while (p < b.length) {
    requireSafe(b[p++] === 255)
    while (b[p] === 255) p++
    const m = b[p++]
    if (m === 217) {
      requireSafe(p === b.length)
      out.push(b.subarray(p - 2))
      break
    }
    const n = view(b).getUint16(p)
    requireSafe(n >= 2 && p + n <= b.length)
    let part = b.subarray(p + 2, p + n)
    p += n
    if (m === 225 && name(part, 0, 6) === 'Exif\0\0') part = exif(part, all)
    else if (m === 226 && name(part, 0, 12) === 'ICC_PROFILE\0') {
      if (all) {
        requireSafe(part[12] === 1 && part[13] === 1)
        part = join(part.subarray(0, 14), profile(part.subarray(14)))
      }
    } else if (m === 238 && name(part, 0, 5) === 'Adobe' && part.length === 12) {
      // APP14 specifies the JPEG component transform.
    } else if (m === 224 && name(part, 0, 5) === 'JFIF\0') {
      requireSafe(part.length >= 14)
      part = part.slice(0, 14)
      part.fill(0, 12)
      if (all) part.set([0, 0, 1, 0, 1], 7) // JFIF has no need for the source DPI.
    } else if ((m >= 224 && m <= 239) || m === 254) {
      if (all) continue
      if (m === 225 && name(part, 0, 29) === 'http://ns.adobe.com/xap/1.0/\0')
        part = join(part.subarray(0, 29), xmp(part.subarray(29)))
      else if (m === 237) part = photoshop(part)
      else if (m === 224 && name(part, 0, 5) === 'JFXX\0') continue
      else requireSafe(m === 254)
    }
    if (!part.length) continue
    requireSafe(part.length <= 65533)
    out.push(new Uint8Array([255, m, (part.length + 2) >> 8, part.length + 2]), part)
    if (m === 218) {
      const start = p
      for (;;) {
        p = b.indexOf(255, p)
        requireSafe(p !== -1)
        if (b[p + 1] !== 0 && (b[p + 1] < 208 || b[p + 1] > 215)) break
        p += 2
      }
      out.push(b.subarray(start, p))
    }
  }
  return out
}
function chunk(kind: string, body: Block, png: boolean) {
  const h = new Uint8Array(8)
  h.set(encoder.encode(kind), png ? 4 : 0)
  view(h).setUint32(png ? 0 : 4, body.length, !png)
  if (!png) return join(h, body, new Uint8Array(body.length % 2))
  let crc = -1
  for (const x of [h.subarray(4), body])
    for (const v of x) {
      crc ^= v
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  const end = new Uint8Array(4)
  view(end).setUint32(0, ~crc)
  return join(h, body, end)
}
function chunks(b: Block, all: boolean, png: boolean) {
  const h = b.slice(0, png ? 8 : 12),
    out = [h]
  let flags: Block | undefined,
    hasExif = false,
    hasXMP = false
  for (let p = h.length; p < b.length;) {
    const n = view(b).getUint32(p + (png ? 0 : 4), !png),
      tag = name(b, p + (png ? 4 : 0), 4)
    const end = p + 8 + n + (png ? 4 : n % 2)
    requireSafe(end <= b.length)
    const body = b.subarray(p + 8, p + 8 + n),
      original = b.subarray(p, end)
    p = end
    let next: Block | undefined
    if (png ? tag === 'eXIf' : tag === 'EXIF') {
      next = exif(body, all)
      hasExif = !!next.length
    } else if (png) {
      if (
        [
          'IHDR',
          'PLTE',
          'IDAT',
          'IEND',
          'acTL',
          'fcTL',
          'fdAT',
          'tRNS',
          'gAMA',
          'cHRM',
          'sRGB',
          'sBIT',
          'bKGD',
          'cICP',
        ].includes(tag)
      )
        out.push(original)
      else if (tag === 'iCCP') {
        requireSafe(!all)
        out.push(original)
      } else if (!all) {
        if (tag === 'iTXt' && name(body, 0, 17) === 'XML:com.adobe.xmp') {
          requireSafe(body[18] === 0 && body[19] === 0 && body[20] === 0 && body[21] === 0)
          next = join(body.subarray(0, 22), xmp(body.subarray(22)))
        } else if (tag === 'tEXt' || tag === 'iTXt') {
          const key = name(body, 0, Math.min(body.indexOf(0), 80))
          if (geo.test(key)) continue
          requireSafe(
            /^(Title|Author|Copyright|Software|Description|Creation Time|Comment|Disclaimer|Source|Warning)$/i.test(
              key,
            ),
          )
          out.push(original)
        } else {
          requireSafe(['pHYs', 'tIME', 'hIST'].includes(tag))
          out.push(original)
        }
      }
    } else if (tag === 'VP8X') {
      flags = original.slice()
      out.push(flags)
    } else if (tag === 'XMP ') {
      if (!all) {
        next = xmp(body)
        hasXMP = true
      }
    } else if (tag === 'ICCP') {
      next = all ? profile(body) : body
    } else if (['VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF'].includes(tag)) out.push(original)
    else requireSafe(all)
    if (next?.length) out.push(chunk(tag, next, png))
  }
  if (!png) {
    if (flags) {
      if (!hasExif) flags[8] &= ~8
      if (!hasXMP) flags[8] &= ~4
    }
    view(h).setUint32(4, out.reduce((s, x) => s + x.length, 0) - 8, true)
  }
  return out
}
function gif(b: Block, all: boolean) {
  const table = (i: number) => (b[i] & 128 ? 6 << (b[i] & 7) : 0)
  let p = 13 + table(10)
  const out = [b.subarray(0, p)]
  while (p < b.length) {
    const start = p,
      code = b[p++]
    if (code === 59) {
      out.push(b.subarray(start))
      break
    }
    let keep = true
    if (code === 44) p += 10 + table(start + 9)
    else {
      requireSafe(code === 33)
      const label = b[p++]
      requireSafe(label !== 1) // Plain Text is a graphic rendering block.
      keep = label === 249 || (label === 255 && ['NETSCAPE2.0', 'ANIMEXTS1.0'].includes(name(b, p + 1, 11)))
      if (!keep && !all) {
        requireSafe(label === 254)
        keep = true
      }
    }
    while (b[p]) p += b[p] + 1
    requireSafe(++p <= b.length)
    if (keep) out.push(b.subarray(start, p))
  }
  return out
}

// Validate both sides and require a fixed point. Never fall back to input
// bytes when the requested operation fails.
export async function cleanFile(file: File, mode: Privacy, signal: AbortSignal) {
  if (mode === 'keep') return file
  const { inspect } = await import('@gofurry/browser/gallery-image')
  const old = await inspect(file.stream(), file.size, undefined, undefined, signal)
  const all = mode === 'clear'
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(old.mime))
    throw Error('privacy_unsupported')
  const transform = (b: Block) => {
    switch (old.mime) {
      case 'image/jpeg':
        return jpeg(b, all)
      case 'image/png':
        return chunks(b, all, true)
      case 'image/webp':
        return chunks(b, all, false)
      case 'image/gif':
        return gif(b, all)
      default:
        throw Error('privacy_unsupported')
    }
  }
  try {
    const b = new Uint8Array(await file.arrayBuffer())
    signal.throwIfAborted()
    const parts = transform(b)
    const equal = (data: Block, blocks: Block[]) => {
      let p = 0
      for (const block of blocks) {
        if (block.buffer !== data.buffer || block.byteOffset !== p) {
          for (let i = 0; i < block.length; i++) if (data[p + i] !== block[i]) return false
        }
        p += block.length
      }
      return p === data.length
    }
    if (equal(b, parts)) return file
    const result = new File(parts, file.name, { type: old.mime })
    const next = await inspect(result.stream(), result.size, undefined, undefined, signal)
    requireSafe(JSON.stringify(old) === JSON.stringify(next))
    const clean = new Uint8Array(await result.arrayBuffer())
    requireSafe(equal(clean, transform(clean)))
    return result
  } catch {
    throw Error('privacy_unsupported')
  }
}
