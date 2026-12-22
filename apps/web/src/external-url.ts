export const goFurryOrigin = 'https://gofurry.com/'
export const tool4furryOrigin = 'https://tool4furry.com/'
export const libreCostaOrigin = 'https://librecosta.com/'

const productHosts = new Set([goFurryOrigin, libreCostaOrigin, tool4furryOrigin].map(origin => new URL(origin).hostname))
productHosts.add('www.gofurry.com')

export function isProductURL(url: URL) {
  return !url.port && productHosts.has(url.hostname)
}

export function isLocalPath(raw: string) {
  return raw.startsWith('/') && !raw.startsWith('//') && !/[\\\p{Cc}]/u.test(raw)
}

export function parseURL(value: string, base?: string | URL): URL | null {
  try {
    return base === undefined ? new URL(value) : new URL(value, base)
  } catch {
    return null
  }
}

export function externalURL(raw: string) {
  if (!/^https?:\/\/[^/?#]/i.test(raw) || /[\\\s\p{Cc}\p{Cf}]/u.test(raw) || /^https?:\/\/[^/?#]*@/i.test(raw)) return null
  const url = parseURL(raw)
  return url && !url.username && !url.password ? url : null
}
