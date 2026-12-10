import { webConfig } from '../web-config.server'
import { readMainContentPreference } from '../preferences'
import { catalogRequestVisitor } from './read-api.server'

export async function relayInteraction(request: Request) {
  const { pathname, search } = new URL(request.url)
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  const reject = (status: number) => new Response(null, { status, headers })
  if (search) return reject(400)
  const reader = request.body?.getReader()
  if (!reader) return reject(400)
  const payload = new Uint8Array(512)
  let length = 0
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      if (length + chunk.value.length > payload.length) return reject(413)
      payload.set(chunk.value, length)
      length += chunk.value.length
    }
    const { api_origin, region, trusted_proxies, web_read_token } = webConfig()
    const upstream = new Headers()
    for (const name of ['Origin', 'Sec-Fetch-Site', 'Content-Type', 'Content-Encoding']) {
      const value = request.headers.get(name)
      if (value) upstream.set(name, value)
    }
    if (trusted_proxies.length) {
      const visitor = catalogRequestVisitor(request)
      if (visitor) upstream.set('X-Forwarded-For', visitor)
    }
    if (web_read_token && readMainContentPreference(region) === 'NSFW') {
      upstream.set('X-GoFurry-Content-Mode', 'NSFW')
      upstream.set('Authorization', `Bearer ${web_read_token}`)
    }
    const response = await fetch(new URL(pathname, api_origin), {
      method: 'POST', headers: upstream, body: payload.subarray(0, length), redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(2500)]),
    })
    await response.body?.cancel()
    const retry = response.headers.get('Retry-After')
    if (retry) headers.set('Retry-After', retry)
    return reject(response.status)
  } catch {
    return reject(503)
  } finally {
    await reader.cancel().catch(() => {})
  }
}
