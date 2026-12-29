import { webConfig, isLoopbackHostname } from './web-config.server'
import { catalogRequestVisitor } from './catalog/read-api.server'
import { readContentConfirmation } from './content-preference.server'
import { shareMedia } from '@gofurry/browser/share-media'
export async function devDelivery(request: Request) {
  if (!import.meta.env.DEV || !isLoopbackHostname(new URL(request.url).hostname))
    return new Response(null, { status: 404 })
  return shareMedia(request, new Headers(), webConfig().web_read_token, true, key =>
    fetch(key, { redirect: 'error', signal: request.signal }),
  )
}
export async function guestAccess(request: Request) {
  const cfg = webConfig()
  const bytes = Number(request.headers.get('content-length'))
  if (
    !bytes ||
    bytes > 2048 ||
    request.headers.get('content-type') !== 'application/json' ||
    request.headers.get('sec-fetch-site') === 'cross-site'
  )
    return new Response(null, { status: 400 })
  const headers = new Headers({
    'content-type': 'application/json',
    Authorization: 'Bearer ' + cfg.web_read_token,
    'X-GoFurry-Content-Mode': readContentConfirmation().mode,
  })
  const visitor = catalogRequestVisitor(request)
  if (visitor) headers.set('X-GoFurry-Read-Client', visitor)
  const res = await fetch(new URL('/api/v1/shared', cfg.api_origin), {
    method: 'POST',
    body: await request.text(),
    headers,
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(9000)]),
    redirect: 'error',
  })
  const outgoing = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' })
  const retry = res.headers.get('Retry-After')
  if (res.status === 429 && retry) outgoing.set('Retry-After', retry)
  return new Response(res.ok ? res.body : null, {
    status: res.status,
    headers: outgoing,
  })
}
