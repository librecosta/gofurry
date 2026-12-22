import { defineMiddleware } from 'nitro'
import template from 'virtual:start-html'
import { startDocument, startRedirect } from './start-document'

// Serve the built Vite document ahead of the main site's slash normalization.
// All other Start resources are Nitro public assets.
export default defineMiddleware((event) => {
  if (event.req.method !== 'GET' && event.req.method !== 'HEAD') return
  const url = event.url
  const redirect = startRedirect(url)
  if (redirect) return new Response(null, { status: 308, headers: redirect })
  if (url.pathname !== '/start/') return
  return new Response(startDocument(template, url), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  })
})
