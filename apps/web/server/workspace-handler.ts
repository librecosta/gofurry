import { createHash } from 'node:crypto'
import { defineMiddleware } from 'nitro'
import { webConfig } from '../src/web-config.server'
import template, { guides } from 'virtual:workspace-html'
import {
  guideDocument,
  guideHeaders,
  guideOrigin,
  guideNotFound,
  missingGuide,
  resolveArticle,
  isWorkspacePage,
  workspaceHeaders,
  workspaceRedirect,
} from './workspace-document'

const bootstrap = template.match(/<script>([\s\S]+?)<\/script>/)?.[1]
if (!bootstrap) throw new Error('Workspace theme bootstrap missing')
const digest = createHash('sha256').update(bootstrap).digest('base64')

export default defineMiddleware(event => {
  if (event.req.method !== 'GET' && event.req.method !== 'HEAD') return
  const redirect = workspaceRedirect(event.url)
  if (redirect) return new Response(null, { status: 308, headers: redirect })
  const { pathname } = event.url
  const article = resolveArticle(pathname)
  if (missingGuide(pathname))
    return new Response(guideNotFound(pathname), { status: 404, headers: workspaceHeaders })
  if (!article && !pathname.startsWith('/workspace/')) return
  if (pathname.startsWith('/workspace/assets/')) return
  if (!isWorkspacePage(pathname))
    return new Response(null, {
      status: 404,
      headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    })
  const origin = webConfig().public_origin ?? guideOrigin
  const html = article
    ? guideDocument(template, pathname, guides[pathname], origin)
    : template.replace('<html lang="en"', '<html lang="en" data-origin="' + origin + '"')
  return new Response(html, {
    headers: {
      ...(article ? guideHeaders : workspaceHeaders),
      'Content-Security-Policy': `default-src 'self'; script-src 'self' 'sha256-${digest}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; worker-src 'self'; connect-src 'self' https://edge-dev.gofurry.com https://edge.gofurry.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
    },
  })
})
