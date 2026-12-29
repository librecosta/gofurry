import { createMiddleware, createStart } from '@tanstack/react-start'
import { isPublicMainPath } from './locale-path'
import { readContentConfirmation } from './content-preference.server'

const catalogVisibility = createMiddleware().server(async ({ request, next }) => {
  const path = new URL(request.url).pathname
  const varies = isPublicMainPath(path) ||
    path.startsWith('/_serverFn/') || /^\/api\/v1\/(?:sites|games|advertising|search)(?:\/|$)/.test(path)
  const confirmation = varies ? readContentConfirmation() : undefined
  const result = await next()
  const headers = result.response.headers
  if (path.startsWith('/s/') || path.startsWith('/shared-')) {
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
    headers.set('Cache-Control', 'private, no-store')
    headers.set('Referrer-Policy', 'no-referrer')
  }
  if (result.response.status === 404) headers.set('Cache-Control', 'no-store')
  // HTML indexing is owned by the route head. Relays and server functions have no document head.
  if (path.startsWith('/api/') || path.startsWith('/_serverFn/') || path === '/search/suggestions') {
    headers.set('X-Robots-Tag', 'noindex')
  }
  if (headers.has('Set-Cookie')) headers.set('Cache-Control', 'private, no-store')
  if (!varies) return result
  if (!headers.get('Vary')?.split(',').some(name => name.trim().toLowerCase() === 'cookie')) headers.append('Vary', 'Cookie')
  if (confirmation?.expiresAt || confirmation?.renewalExpiresAt) headers.set('Cache-Control', 'private, no-store')
  return result
})

export const startInstance = createStart(() => ({ requestMiddleware: [catalogVisibility] }))
