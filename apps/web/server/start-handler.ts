import { createHash } from 'node:crypto'
import { defineMiddleware } from 'nitro'
import template from 'virtual:start-html'
import { startDocument, startRedirect } from './start-document'

// Authorize the exact pre-paint script emitted by Vite, even on a cold load.
const bootstrap = template.match(/<script>([\s\S]+?)<\/script>/)?.[1]
if (!bootstrap) throw new Error('Start bootstrap missing')
const digest = createHash('sha256').update(bootstrap).digest('base64')
const scriptPolicy = `script-src 'self' 'sha256-${digest}'`

// Serve the built Vite document ahead of the main site's slash normalization.
// All other Start resources are Nitro public assets.
export default defineMiddleware((event) => {
  if (event.req.method !== 'GET' && event.req.method !== 'HEAD') return
  const url = event.url
  const redirect = startRedirect(url)
  if (redirect) return new Response(null, { status: 308, headers: redirect })
  if (url.pathname !== '/start/') return
  return new Response(startDocument(template, url), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', Vary: 'Cookie',
      'Content-Security-Policy': scriptPolicy,
    },
  })
})
