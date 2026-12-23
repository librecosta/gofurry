export function workspaceRedirect(url: URL) {
  if (url.pathname === '/workspace' || url.pathname === '/workspace/index.html') {
    return { Location: '/workspace/' + url.search, 'Cache-Control': 'private, no-store' }
  }
}

export const workspaceHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
}
