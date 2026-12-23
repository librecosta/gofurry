import { isLoopbackHostname, webConfig } from '../src/web-config.server.ts'

export function startRedirect(url: URL) {
  if (!/^\/(?:start|(?:en|zh)\/start\/?|start\/index\.html)$/.test(url.pathname)) return
  const headers: Record<string, string> = { Location: '/start/' + url.search }
  if (url.pathname.startsWith('/zh/')) {
    // One navigation hint for old bookmarks. Explicit Start preferences win.
    headers['Set-Cookie'] = 'gf-start-zh=1; Path=/start/; Max-Age=60; SameSite=Lax'
    headers['Cache-Control'] = 'private, no-store'
  }
  return headers
}

export function startDocument(template: string, request: URL) {
  const { public_origin } = webConfig()
  const origin = public_origin ?? (isLoopbackHostname(request.hostname) ? request.origin : 'https://gofurry.com')
  // Rewrite SEO destinations only. The inline script must retain its build-time CSP hash.
  return template.replace(/https:\/\/gofurry\.com\/(?=start\/|brand\/|#website)/g, origin + '/')
}
