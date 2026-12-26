import { createHash } from 'node:crypto'
import { defineMiddleware } from 'nitro'
import template from 'virtual:workspace-html'
import { isWorkspacePage, workspaceHeaders, workspaceRedirect } from './workspace-document'

const bootstrap = template.match(/<script>([\s\S]+?)<\/script>/)?.[1]
if (!bootstrap) throw new Error('Workspace theme bootstrap missing')
const digest = createHash('sha256').update(bootstrap).digest('base64')

export default defineMiddleware(event => {
  if (event.req.method !== 'GET' && event.req.method !== 'HEAD') return
  const redirect = workspaceRedirect(event.url)
  if (redirect) return new Response(null, { status: 308, headers: redirect })
  const { pathname } = event.url
  if (!pathname.startsWith('/workspace/') || pathname.startsWith('/workspace/assets/')) return
  if (!isWorkspacePage(pathname)) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  return new Response(template, {
    headers: {
      ...workspaceHeaders,
      'Content-Security-Policy': `default-src 'self'; script-src 'self' 'sha256-${digest}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; worker-src 'self'; connect-src 'self' https://edge-dev.gofurry.com https://edge.gofurry.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
    },
  })
})
