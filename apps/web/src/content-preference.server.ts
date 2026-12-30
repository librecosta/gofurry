import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { deleteCookie, getCookie, getRequestUrl, setCookie } from '@tanstack/react-start/server'
import type { MainContentPreference } from './content-preference'
import { contentAccessVersion, renewalWindowSeconds } from './content-preference'
import { isLoopbackHostname, webConfig } from './web-config.server'

const confirmationCookie = 'gf-nsfw-confirmation'
const day = 24 * 60 * 60
const maxAge = 365 * day

type Acceptance = { mode: MainContentPreference; issuedAt: number; expiresAt: number }
type Confirmation = { mode: MainContentPreference; expiresAt?: number; renewalExpiresAt?: number }

function requestOrigin() {
  const request = getRequestUrl({ xForwardedHost: false, xForwardedProto: false })
  const configured = webConfig().public_origin
  if (!configured) return isLoopbackHostname(request.hostname) ? request.origin : undefined
  // TLS terminates at the gateway. Bind to the configured scheme and the actual Host.
  return request.host === new URL(configured).host ? configured : undefined
}

// A new generation can demote the mode only. It never grants or destroys acceptance.
function browserScope(origin: string) {
  const prefix = origin.startsWith('https://') ? '__Host-' : ''
  const name = prefix + 'gf_content_scope'
  const raw = getCookie(name)
  const session = !!getCookie(prefix + 'gf_session')
  const expired = raw?.startsWith('u') && !session
  const scope = raw && /^[ug][\w-]{42}$/.test(raw) ? raw.slice(1) : '0'.repeat(42)
  return { name, scope, session, expired }
}

function nowSeconds() { return Math.floor(Date.now() / 1000) }

function sign(payload: string, origin: string) {
  const key = webConfig().nsfw_confirmation_key
  return createHmac('sha256', Buffer.from(key, 'base64url')).update(origin).update('\n').update(payload).digest('base64url')
}

function verify(origin: string): (Acceptance & { termsID: string; demoted: boolean }) | undefined {
  const cookie = getCookie(confirmationCookie)
  if (!cookie || cookie.length > 512) return
  const [payload, signature, extra] = cookie.split('.')
  if (!payload || extra !== undefined || !/^[\w-]+$/.test(payload) || !signature || !/^[\w-]{43}$/.test(signature)) return
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload, origin)))) return
  try {
    const { mode, ageConfirmed, termsAccepted, termsID, issuedAt, expiresAt, signedIn, scope = '0'.repeat(42) } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    const now = nowSeconds()
    if ((mode === 'NSFW' || mode === 'SFW') && ageConfirmed === true && termsAccepted === true && typeof termsID === 'string' && termsID.length > 0 &&
        Number.isSafeInteger(issuedAt) && issuedAt <= now && Number.isSafeInteger(expiresAt) &&
        expiresAt <= issuedAt + maxAge && expiresAt > now) {
      const current = browserScope(origin)
      const demoted = mode === 'NSFW' && (current.expired || (signedIn && !current.session) || scope !== current.scope)
      return { mode: demoted ? 'SFW' : mode, issuedAt, expiresAt, termsID, demoted }
    }
  } catch {
    // Malformed credentials always use the default visibility.
  }
}

function save(origin: string, mode: MainContentPreference, accepted?: Acceptance, scope = browserScope(origin).scope) {
  const now = nowSeconds()
  const { issuedAt, expiresAt } = accepted && accepted.expiresAt - now > renewalWindowSeconds
    ? accepted : { issuedAt: now, expiresAt: now + maxAge }
  const payload = Buffer.from(JSON.stringify({
    mode, scope, signedIn: browserScope(origin).session, ageConfirmed: true, termsAccepted: true, termsID: contentAccessVersion, issuedAt, expiresAt,
  })).toString('base64url')
  setCookie(confirmationCookie, payload + '.' + sign(payload, origin), {
    path: '/', httpOnly: true, secure: origin.startsWith('https://'), sameSite: 'lax', maxAge: expiresAt - now,
  })
  return expiresAt
}

export function readContentConfirmation(renew = false): Confirmation {
  const origin = requestOrigin()
  if (!origin) return { mode: 'SFW' }
  const accepted = verify(origin)
  if (!accepted) return { mode: 'SFW' }
  const { mode, expiresAt } = accepted
  // An authentic older preference can prompt renewal but grants no restricted access.
  if (accepted.termsID !== contentAccessVersion) {
    return mode === 'NSFW' ? { mode: 'SFW', renewalExpiresAt: expiresAt * 1000 } : { mode: 'SFW' }
  }
  const expiry = renew && (accepted.demoted || expiresAt - nowSeconds() <= renewalWindowSeconds)
    ? save(origin, mode, accepted) : expiresAt
  return { mode, expiresAt: expiry * 1000 }
}

const privateHeaders = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }

export function contentPreferenceResponse() {
  return Response.json(readContentConfirmation(true), { headers: privateHeaders })
}

export async function changeContentPreference(request: Request) {
  const origin = requestOrigin()
  const reply = (status: number) => new Response(null, { status, headers: privateHeaders })
  if (!origin || request.headers.get('Origin') !== origin) return reply(403)
  const length = Number(request.headers.get('Content-Length'))
  if (request.headers.get('Content-Type') !== 'application/json' || !Number.isSafeInteger(length) || length < 1 || length > 512) {
    return reply(400)
  }
  let body
  try {
    body = await request.json()
  } catch {
    return reply(400)
  }
  const credential = verify(origin)
  const accepted = credential?.termsID === contentAccessVersion ? credential : undefined
  if (body?.mode === 'SFW') {
    // An older enable/renewal response arriving later cannot undo a downgrade.
    const { name, session } = browserScope(origin)
    const scope = randomBytes(32).toString('base64url').slice(0, 42)
    setCookie(name, (session ? 'u' : 'g') + scope, {
      path: '/', httpOnly: true, secure: origin.startsWith('https://'), sameSite: 'lax', maxAge: 400 * day,
    })
    if (accepted) save(origin, 'SFW', accepted, scope)
    else if (credential) deleteCookie(confirmationCookie, {
      path: '/', httpOnly: true, secure: origin.startsWith('https://'), sameSite: 'lax',
    })
    return reply(204)
  }
  if (body?.mode !== 'NSFW') return reply(400)
  const resume = accepted && Object.keys(body).length === 1
  if (!resume && (body.ageConfirmed !== true || body.termsAccepted !== true || body.termsID !== contentAccessVersion)) {
    return reply(400)
  }
  save(origin, 'NSFW', accepted)
  return reply(204)
}
