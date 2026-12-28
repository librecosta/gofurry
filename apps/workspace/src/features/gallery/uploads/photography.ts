import { request } from '@gofurry/account/client'
import type { Picture, Link } from '../images/images'

// File bytes stay on the private Edge path. Bind both initial and renewed
// grants to the exact content seen by the user.
export async function readOriginal(image: Picture, tag: string, signal: AbortSignal, head = false) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { url } = await request<Link>(
      'gallery/images/' +
        image.id +
        '/access?variant=original&content_id=' +
        encodeURIComponent(image.content_id),
      { headers: { 'X-GoFurry-Session': tag }, signal },
    )
    const res = await fetch(url, {
      signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      redirect: 'error',
      headers: head ? { Range: 'bytes=0-1048575' } : {},
    })
    if (res.status === 403 && !attempt) {
      await res.body?.cancel()
      continue
    }
    if (!res.ok || (!head && res.status !== 200) || (head && image.bytes > 1048576 && res.status !== 206)) {
      await res.body?.cancel()
      throw Error('original_failed')
    }
    const blob = await res.blob()
    if (blob.size !== (head ? Math.min(image.bytes, 1048576) : image.bytes)) throw Error('original_failed')
    return new File([blob], image.original_filename, { type: image.mime })
  }
  throw Error('original_failed')
}

export async function readTags(file: Blob, full = false): Promise<Record<string, unknown>> {
  // exifr knows TIFF and ISO BMFF but does not demultiplex RIFF.
  // Seek past compressed frames without buffering the whole WebP.
  const signature = await file.slice(0, 4).text()
  if (signature === 'GIF8' || signature.startsWith('BM')) return {}
  if (signature === 'RIFF') return webpTags(file, full)
  const { parse } = await import('exifr')
  const result = await parse(file, {
    reviveValues: false,
    tiff: true,
    exif: true,
    gps: full,
    iptc: full,
    xmp: full,
    icc: full,
    jfif: full,
    ihdr: full,
    ...(full
      ? {}
      : {
          pick: [
            'DateTimeOriginal',
            'OffsetTimeOriginal',
            'Model',
            'LensModel',
            'FNumber',
            'ExposureTime',
            'ISO',
            'FocalLength',
            'ColorSpace',
          ],
        }),
  })
  return result ?? {}
}

async function webpTags(file: Blob, full: boolean) {
  const fields: Record<string, unknown> = {}
  let windowStart = -1,
    buffer = new Uint8Array()
  for (let p = 12, n = 0; p + 8 <= file.size && n < 16384; n++) {
    if (p + 8 > windowStart + buffer.length) {
      buffer = new Uint8Array(await file.slice(p, p + 8192).arrayBuffer())
      windowStart = p
    }
    const offset = p - windowStart
    const tag = String.fromCharCode(...buffer.subarray(offset, offset + 4))
    const size = new DataView(buffer.buffer).getUint32(offset + 4, true)
    p += 8
    if (p + size > file.size) break
    if (size <= 1048576 && tag === 'EXIF') {
      let segment = file.slice(p, p + size)
      if ((await segment.slice(0, 6).text()) === 'Exif\0\0') segment = segment.slice(6)
      const endian = await segment.slice(0, 2).text()
      if (endian === 'II' || endian === 'MM') Object.assign(fields, await readTags(segment, full))
    }
    if (full && size <= 1048576 && tag === 'XMP ') fields.XMP = await file.slice(p, p + size).text()
    p += size + (size % 2)
  }
  return fields
}

export function shootingTime(fields: Record<string, unknown>) {
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d\d:\d\d:\d\d)$/.exec(String(fields.DateTimeOriginal))
  if (!m || m[1] === '0000') return {}
  const raw = m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4]
  const t = Date.parse(raw + 'Z')
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 19) !== raw) return {}
  const zone = String(fields.OffsetTimeOriginal ?? '').trim()
  if (zone && !/^[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)$/.test(zone)) return {}
  return { taken_at: raw + (zone || 'Z'), camera_local: !zone }
}
