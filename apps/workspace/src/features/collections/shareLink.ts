// Workspace and the visitor route are served on the same Web origin.
export function shareURL(slug: unknown, origin = location.origin) {
  if (typeof slug !== 'string' || !/^[0-9a-f]{52}$/.test(slug)) return undefined
  try {
    const site = new URL(origin)
    if (site.protocol === 'https:' || site.protocol === 'http:') return site.origin + '/s/' + slug
  } catch {
    return undefined
  }
}

export function qrFilename(title: string, id: string, zh: boolean) {
  const suffix = typeof id === 'string' && /[a-f0-9]{8}$/i.test(id) ? id.slice(-8) : 'share'
  const cleaned = title
    .normalize('NFC')
    .replace(/[0-9a-f]{52}/gi, '')
    .replace(/[\p{Cc}<>:"/\\|?*\u202a-\u202e\u2066-\u2069]+/gu, '-')
    .replace(/\s+/gu, ' ')
    .replace(/(?:\s*-\s*)+/g, '-')
    .replace(/^[. -]+|[. -]+$/g, '')
  let name = ''
  const encoder = new TextEncoder()
  const segments =
    typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(cleaned)
      : Array.from(cleaned, segment => ({ segment }))
  for (const { segment } of segments) {
    if (encoder.encode(name + segment).length > 160) break
    name += segment
  }
  name = name.replace(/[. -]+$/g, '')
  if (!name || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = zh ? '分享' : 'Share'
  return `GoFurry-${name}-${zh ? '二维码' : 'QR'}-${suffix}.png`
}
