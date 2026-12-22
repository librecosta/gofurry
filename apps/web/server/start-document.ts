import { isLoopbackHostname, webConfig } from '../src/web-config.server.ts'

// The extra search targets are for an explicitly configured loopback preview only.
const restricted = [
  { id: 'e621', category: 'furry', name: { en: 'e621', zh: 'e621' }, template: 'https://e621.net/posts?tags={kw}' },
  { id: 'yiffparty', category: 'furry', name: { en: 'YiffParty', zh: 'YiffParty' }, template: 'https://yiff-party.com/search/?q={kw}' },
]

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
  const { public_origin, api_origin } = webConfig()
  const origin = public_origin ?? (isLoopbackHostname(request.hostname) ? request.origin : 'https://gofurry.com')
  const html = template.replaceAll('https://gofurry.com/', origin + '/')
  const preview = public_origin && [new URL(public_origin), new URL(api_origin), request].every(url => isLoopbackHostname(url.hostname))
  return preview ? html.replace('</head>', '<script type="application/json" id="start-preview">' + JSON.stringify(restricted) + '</script></head>') : html
}
