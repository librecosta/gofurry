import decode, { init } from '@jsquash/webp/decode.js'
import decoder from '@jsquash/webp/codec/dec/webp_dec.wasm'

const ready = init(decoder, { printErr() {} })

// Simple stills, alpha and bounded Canvas colour profiles only. Bound both canvas and coded
// dimensions before letting libwebp allocate a pixel buffer.
export function staticWebP(buffer: ArrayBuffer, width: number, height: number) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const u32 = (i: number) => view.getUint32(i, true)
  const tag = (i: number) => String.fromCharCode(...bytes.subarray(i, i + 4))
  const end = bytes.length
  if (end < 26 || tag(0) !== 'RIFF' || u32(4) !== end - 8 || tag(8) !== 'WEBP') return false
  let flags = -1,
    profile = false,
    alpha = false,
    pixels = false
  for (let i = 12; i < end;) {
    if (i + 8 > end || pixels) return false
    const name = tag(i),
      n = u32(i + 4),
      at = i + 8
    i = at + n + (n & 1)
    if (!n || i > end || (n & 1 && bytes[i - 1] !== 0)) return false
    switch (name) {
      case 'VP8X':
        if (
          at !== 20 ||
          n !== 10 ||
          ![0x10, 0x20, 0x30].includes(u32(at)) ||
          (u32(at + 4) & 0xffffff) !== width - 1 ||
          u32(at + 6) >>> 8 !== height - 1
        )
          return false
        flags = bytes[at]
        break
      case 'ICCP': {
        // Chrome Canvas includes an RGB monitor profile even for sRGB.
        if (
          at !== 38 ||
          !(flags & 32) ||
          n < 132 ||
          n > 4096 ||
          view.getUint32(at) !== n ||
          tag(at + 12) !== 'mntr' ||
          tag(at + 16) !== 'RGB ' ||
          tag(at + 36) !== 'acsp'
        )
          return false
        const count = view.getUint32(at + 128)
        if (!count || count * 12 + 132 > n) return false
        for (let j = 0; j < count; j++) {
          const offset = at + 132 + j * 12
          const start = view.getUint32(offset + 4),
            length = view.getUint32(offset + 8)
          if (start < count * 12 + 132 || start % 4 || length < 8 || start + length > n) return false
        }
        profile = true
        break
      }
      case 'ALPH':
        if (
          flags < 0 ||
          !(flags & 16) ||
          alpha ||
          n < 2 ||
          bytes[at] & 0xc0 ||
          (bytes[at] & 3) > 1 ||
          (bytes[at] & 0x30) > 0x10 ||
          (!(bytes[at] & 3) && n !== 1 + width * height)
        )
          return false
        alpha = true
        break
      case 'VP8 ':
        if (
          (flags >= 0 && Boolean(flags & 16)) !== alpha ||
          n < 11 ||
          (bytes[at] & 0x11) !== 0x10 ||
          (u32(at + 3) & 0xffffff) !== 0x2a019d ||
          view.getUint16(at + 6, true) !== width ||
          view.getUint16(at + 8, true) !== height
        )
          return false
        pixels = true
        break
      case 'VP8L': {
        if (alpha || n < 6 || bytes[at] !== 0x2f) return false
        const bits = u32(at + 1)
        if (
          bits >>> 29 ||
          (flags >= 0 && Boolean(flags & 16) !== Boolean(bits & (1 << 28))) ||
          (bits & 0x3fff) !== width - 1 ||
          ((bits >>> 14) & 0x3fff) !== height - 1
        )
          return false
        pixels = true
        break
      }
      default:
        return false
    }
  }
  if (!pixels || (flags >= 0 && Boolean(flags & 32) !== profile)) return false
  return true
}

export async function decodeStill(buffer: ArrayBuffer, width: number, height: number) {
  if (!staticWebP(buffer, width, height)) return
  try {
    await ready
    const image = await decode(buffer)
    if (image.width === width && image.height === height) return image
  } catch { return }
}

export async function validWebP(buffer: ArrayBuffer, size: number): Promise<boolean> {
  return !!await decodeStill(buffer, size, size)
}
