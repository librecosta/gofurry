import { getRequest, getRequestIP } from '@tanstack/react-start/server'
import { catalogVisitor, devReadClientHeader, readClientIP, webConfig } from '../web-config.server'

export function readCatalogAPI(url: URL, signal: AbortSignal, requestHeaders?: HeadersInit) {
  const { web_read_token: token } = webConfig()
  const headers = new Headers(requestHeaders)
  if (token) {
    const request = getRequest()
    const visitor = import.meta.env.DEV
      ? readClientIP(request.headers.get(devReadClientHeader))
      : catalogVisitor(getRequestIP(), request.headers.get('x-forwarded-for'))
    headers.set('Authorization', `Bearer ${token}`)
    if (visitor) headers.set('X-GoFurry-Read-Client', visitor)
  }
  return fetch(url, { headers, signal, redirect: 'error' })
}
