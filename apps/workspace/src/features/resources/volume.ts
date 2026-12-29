// Independent UTF-8 STORE archives, well below ZIP64 size and entry limits.
export const volumeLimit = 128 * 1024 * 1024
export function volumeEnd(entries: readonly { bytes?: number }[], start: number) {
  let offset = start,
    bytes = 0
  while (offset < entries.length && offset - start < 100) {
    const size = entries[offset].bytes ?? 0
    if (size > volumeLimit || !Number.isSafeInteger(size) || size < 0) throw new Error('Invalid size')
    if (bytes + size > volumeLimit) break
    bytes += size
    offset++
  }
  return offset
}

const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n
})

export function segment({ name, id }: { name: string; id: string }, file = false) {
  const clean = name
    .normalize('NFC')
    .replace(/[\p{Cc}<>:"/\\|?*\u202a-\u202e\u2066-\u2069]/gu, '_')
    .trim()
    .replace(/[. ]+$/g, '')
  const extension = file ? (clean.match(/\.[a-z0-9]{1,12}$/i)?.[0] ?? '') : ''
  let stem =
    Array.from(clean.slice(0, clean.length - extension.length))
      .slice(0, 48)
      .join('') || '_'
  if (/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]) *(\.|$)/i.test(stem)) stem = '_' + stem
  if (!/^[a-z0-9-]+$/i.test(id)) throw new Error('Invalid resource ID')
  return stem + '~' + id + extension
}

export class Volume {
  private parts: BlobPart[] = []
  private directory: Uint8Array<ArrayBuffer>[] = []
  private offset = 0
  async add(path: string, chunks: AsyncIterable<Uint8Array> | Uint8Array[]) {
    const name = new TextEncoder().encode(path)
    if (name.length > 65535 || this.directory.length >= 1024) throw new Error('ZIP entry limit')
    const local = new Uint8Array(30 + name.length)
    const central = new Uint8Array(46 + name.length)
    let crc = 0xffffffff,
      size = 0
    this.parts.push(local)
    for await (const chunk of chunks) {
      size += chunk.length
      if (size + this.offset > volumeLimit + 16 * 1024 * 1024) throw new Error('ZIP size limit')
      for (let i = 0; i < chunk.length; i++) crc = (crc >>> 8) ^ table[(crc ^ chunk[i]) & 255]
      // Snapshot each stream chunk in Blob storage, outside the JS heap.
      this.parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>]))
    }
    for (const header of [local, central]) {
      const main = header === local
      const view = new DataView(header.buffer)
      view.setUint32(0, main ? 0x04034b50 : 0x02014b50, true)
      const start = main ? 4 : 6
      if (!main) {
        view.setUint16(4, 20, true)
        view.setUint32(42, this.offset, true)
        if (path.endsWith('/')) view.setUint32(38, 16, true)
      }
      view.setUint16(start, 20, true)
      view.setUint16(start + 2, 0x800, true)
      view.setUint16(start + 8, 33, true)
      view.setUint32(start + 10, ~crc, true)
      view.setUint32(start + 14, size, true)
      view.setUint32(start + 18, size, true)
      view.setUint16(start + 22, name.length, true)
      header.set(name, header.length - name.length)
    }
    this.offset += local.length + size
    this.directory.push(central)
  }
  finish() {
    const end = new Uint8Array(22),
      view = new DataView(end.buffer)
    view.setUint32(0, 0x06054b50, true)
    view.setUint16(8, this.directory.length, true)
    view.setUint16(10, this.directory.length, true)
    view.setUint32(
      12,
      this.directory.reduce((n, r) => n + r.length, 0),
      true,
    )
    view.setUint32(16, this.offset, true)
    return new Blob([...this.parts, ...this.directory, end], { type: 'application/zip' })
  }
}
