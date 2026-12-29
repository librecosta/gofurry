import { geo, requireSafe, encoder, rewriteImage, type Privacy } from '@gofurry/browser/gallery-privacy'
export type { Privacy }
type Block = Uint8Array<ArrayBuffer>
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

export function cleanFile(file: File, mode: Privacy, signal: AbortSignal) {
  return rewriteImage(file, mode, signal, xmp)
}
