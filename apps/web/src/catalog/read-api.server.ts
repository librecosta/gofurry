import { getRequest, getRequestIP } from '@tanstack/react-start/server'
import { readMainContentPreference } from '../preferences'
import { catalogVisitor, devReadClientHeader, readClientIP, webConfig } from '../web-config.server'

export function catalogRequestVisitor(request: Request) {
  return import.meta.env.DEV
    ? readClientIP(request.headers.get(devReadClientHeader))
    : catalogVisitor(getRequestIP(), request.headers.get('x-forwarded-for'))
}

export async function readCatalogAPI(url: URL, signal: AbortSignal) {
  const { region, web_read_token: token } = webConfig()
  const mode = readMainContentPreference(region)
  const headers = new Headers()
  if (mode === 'NSFW') headers.set('X-GoFurry-Content-Mode', mode)
  if (token) {
    const visitor = catalogRequestVisitor(getRequest())
    headers.set('Authorization', `Bearer ${token}`)
    if (visitor) headers.set('X-GoFurry-Read-Client', visitor)
  }
  const response = await fetch(url, { headers, signal, redirect: 'error' })
  if (response.headers.get('x-gofurry-region') !== region || response.headers.get('x-gofurry-content-mode') !== mode) {
    await response.body?.cancel()
    throw new Error('Catalog API region or visibility mismatch')
  }
  return response
}
