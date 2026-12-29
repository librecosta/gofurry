import { definePlugin } from 'nitro'
import { webConfig } from '../../src/web-config.server'
import { resolveArticle } from '../workspace-document'

const information = /^\/(?:zh\/)?(?:about|advertising|contact|legal|privacy|terms)$/
const brand = /^\/brand\/(?:gofurry-horizontal|gofurry-symbol|gofurry-og-master|librecosta-monochrome-cutout|tool4furry-symbol)\.svg$/
const bypass = ['cookie', 'authorization', 'proxy-authorization', 'range', 'x-tsr-serverfn', 'x-tsr-redirect',
  'x-gofurry-content-mode', 'x-http-method-override', 'x-original-url', 'x-rewrite-url', 'forwarded']

function lifetime(path: string, type: string) {
  if (type === 'text/html') {
    if (information.test(path)) return 21_600
    if (resolveArticle(path)) return 86_400
  }
  if (type === 'text/plain' && (path === '/robots.txt' || path === '/llms.txt')) return 21_600
  if (type === 'image/png' && (path === '/brand/gofurry-favicon.png' || path === '/brand/gofurry-og.png')) return 86_400
  if (type === 'image/svg+xml' && brand.test(path)) return 86_400
}

function anonymous(request: Request, url: URL) {
  const origin = webConfig().public_origin
  if (!origin || (request.method !== 'GET' && request.method !== 'HEAD') || url.search || url.hash) return false
  const site = new URL(origin)
  const headers = request.headers
  return url.host === site.host && headers.get('host') === site.host &&
    (!headers.has('x-forwarded-host') || headers.get('x-forwarded-host') === site.host) &&
    (!headers.has('x-forwarded-proto') || headers.get('x-forwarded-proto') === site.protocol.slice(0, -1)) &&
    !bypass.some(name => headers.has(name))
}

// Inspect the final response, including cookies and errors added after Start middleware.
// Editorial documents (even sitemap.xml) need publication-aware purge before sharing.
export default definePlugin(app => {
  app.hooks.hook('response', (response, event) => {
    const url = new URL(event.req.url)
    const path = url.pathname
    if (/^\/(?:assets|start|weather|License)(?:\/|$)/.test(path)) return
    if (/^\/(?:zh\/)?workspace(?:\/|$)/.test(path) && !resolveArticle(path)) return
    const headers = response.headers
    const type = headers.get('content-type')?.split(';')[0]
    const ttl = response.status === 200 && type && lifetime(path, type)
    const shared = ttl && anonymous(event.req, url) && !headers.has('set-cookie') && !headers.has('location') &&
      !headers.has('content-range') && !/private|no-store|no-cache/i.test(headers.get('cache-control') ?? '') &&
      !headers.get('vary')?.split(',').some(field => !/^(accept-encoding|cookie)$/i.test(field.trim()))
    if (shared) headers.set('Cache-Control', 'public, max-age=0, must-revalidate')
    if (path.startsWith('/_serverFn/')) headers.set('Cache-Control', 'private, no-store')
    const policy = shared ? 'public, max-age=' + ttl + ', must-revalidate' : 'no-store'
    // Only the explicitly configured edge may share these responses.
    headers.set('CDN-Cache-Control', 'no-store')
    headers.set('Cloudflare-CDN-Cache-Control', policy)
  })
})
