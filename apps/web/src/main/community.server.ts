import { webConfig } from '../web-config.server'
import { readContentConfirmation } from '../content-preference.server'
import { catalogRequestVisitor } from '../catalog/read-api.server'

export async function communityData(request: Request) {
  const cfg = webConfig()
  const headers = new Headers({
    'Content-Type': 'application/json',
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex',
  })
  const fail = (status: number) => new Response(null, { headers, status })
  const size = Number(request.headers.get('content-length'))
  const origin = request.headers.get('origin')
  if (
    !origin ||
    origin !== (cfg.public_origin ?? new URL(request.url).origin) ||
    request.headers.get('host') !== new URL(origin).host ||
    !['same-origin', null].includes(request.headers.get('sec-fetch-site'))
  )
    return fail(403)
  if (
    !size ||
    size > 32768 ||
    request.headers.get('content-type') !== 'application/json' ||
    request.headers.has('content-encoding')
  )
    return fail(400)
  const outgoing = new Headers({
    'Content-Type': 'application/json',
    Origin: origin,
    Authorization: 'Bearer ' + cfg.web_read_token,
    'X-GoFurry-Content-Mode': readContentConfirmation().mode,
    'X-GoFurry-Read-Client': catalogRequestVisitor(request) ?? '',
    'X-GoFurry-Session': request.headers.get('x-gofurry-session') ?? '',
  })
  const session = request.headers
    .get('cookie')
    ?.split(/;\s*/)
    .filter(v => /^(?:__Host-)?gf_session=/.test(v))
    .join('; ')
  if (session) outgoing.set('cookie', session)
  try {
    const response = await fetch(new URL('/api/v1/community', cfg.api_origin), {
      method: 'POST',
      headers: outgoing,
      body: await request.text(),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
      redirect: 'error',
    })
    return new Response(response.body, { headers, status: response.status })
  } catch {
    return fail(503)
  }
}

// Public, default SFW projection only. Never forward a cookie or viewer tag into SSR.
export async function anonymousProfile(request: Request, uid: number, locale: string, origin: string) {
  if (
    new URL(request.url).search ||
    /(?:^|;\s*)(?:__Host-)?gf_session=/.test(request.headers.get('cookie') ?? '') ||
    readContentConfirmation().mode !== 'SFW'
  )
    return
  const cfg = webConfig()
  try {
    const response = await fetch(new URL('/api/v1/community', cfg.api_origin), {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      headers: {
        Origin: origin,
        Authorization: 'Bearer ' + cfg.web_read_token,
        'Content-Type': 'application/json',
        'X-GoFurry-Content-Mode': 'SFW',
        'X-GoFurry-Read-Client': catalogRequestVisitor(request) ?? '',
      },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(2000)]),
      body: JSON.stringify({ action: 'profile', uid, locale }),
    })
    if (!response.ok) {
      await response.body?.cancel()
      return
    }
    return (await response.json()) as import('./profile/public-page').Feed
  } catch {
    return
  }
}
