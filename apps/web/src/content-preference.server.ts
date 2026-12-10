import { createHmac, timingSafeEqual } from 'node:crypto'
import { getCookie, getRequestUrl, setCookie } from '@tanstack/react-start/server'
import { isLoopbackHostname } from './catalog/public-origin.server'
import { mainContentCookie } from './content-preference'
import { termsAcceptanceID } from './information/terms-copy'
import { webConfig } from './web-config.server'

const confirmationCookie = 'gf-nsfw-confirmation'
const maxAge = 14 * 24 * 60 * 60

function previewSettings() {
  const { region, api_origin, public_origin, web_read_token, nsfw_confirmation_key: key } = webConfig()
  if (region !== 'INTL' || !public_origin || !key || !web_read_token ||
      !isLoopbackHostname(new URL(public_origin).hostname) || !isLoopbackHostname(new URL(api_origin).hostname)) return
  const requestURL = getRequestUrl({ xForwardedHost: false, xForwardedProto: false })
  if (isLoopbackHostname(requestURL.hostname)) return { key, origin: requestURL.origin, secure: requestURL.protocol === 'https:' }
}

function nowSeconds() { return Math.floor(Date.now() / 1000) }

function sign(payload: string, { key, origin }: NonNullable<ReturnType<typeof previewSettings>>) {
  return createHmac('sha256', Buffer.from(key, 'base64url')).update(origin).update('\n').update(payload).digest('base64url')
}

function expiry(settings: NonNullable<ReturnType<typeof previewSettings>>) {
  const cookie = getCookie(confirmationCookie)
  if (!cookie || cookie.length > 512) return
  const [payload, signature, extra] = cookie.split('.')
  if (!payload || extra !== undefined || !/^[\w-]+$/.test(payload) || !signature || !/^[\w-]{43}$/.test(signature)) return
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload, settings)))) return
  try {
    const { mode, ageConfirmed, termsAccepted, termsID, issuedAt, expiresAt } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    const now = nowSeconds()
    if (mode === 'NSFW' && ageConfirmed === true && termsAccepted === true && termsID === termsAcceptanceID &&
        Number.isSafeInteger(issuedAt) && issuedAt <= now && expiresAt === issuedAt + maxAge && expiresAt > now) {
      return expiresAt * 1000
    }
  } catch {
    // Malformed credentials always use the default visibility.
  }
}

export function readContentConfirmation() {
  const settings = previewSettings()
  return { enabled: Boolean(settings), expiresAt: settings && expiry(settings) }
}

const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex', Vary: 'Cookie' }

export function contentPreferenceResponse() {
  const { expiresAt } = readContentConfirmation()
  return Response.json({ mode: expiresAt ? 'NSFW' : 'SFW' }, { headers: privateHeaders })
}

export async function changeContentPreference(request: Request) {
  const settings = previewSettings()
  const reply = (status: number) => new Response(null, { status, headers: privateHeaders })
  if (!settings) return reply(404)
  if (request.headers.get('Origin') !== settings.origin) return reply(403)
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
  const options = { path: '/', secure: settings.secure, sameSite: 'lax' as const }
  if (body?.mode === 'SFW') {
    setCookie(confirmationCookie, '', { ...options, httpOnly: true, maxAge: 0 })
    setCookie(mainContentCookie, '', { ...options, maxAge: 0 })
    return reply(204)
  }
  if (body?.mode !== 'NSFW' || body.ageConfirmed !== true || body.termsAccepted !== true || body.termsID !== termsAcceptanceID) {
    return reply(400)
  }

  const issuedAt = nowSeconds()
  const payload = Buffer.from(JSON.stringify({
    mode: 'NSFW', ageConfirmed: true, termsAccepted: true, termsID: termsAcceptanceID,
    issuedAt, expiresAt: issuedAt + maxAge,
  })).toString('base64url')
  setCookie(confirmationCookie, payload + '.' + sign(payload, settings), { ...options, httpOnly: true, maxAge })
  setCookie(mainContentCookie, 'NSFW', { ...options, maxAge })
  return reply(204)
}
