import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { mainContentEndpoint } from '../src/content-preference'
import { termsAcceptanceID } from '../src/information/terms-copy'
import { setContentMode } from './content-confirmation'

const preview = process.env.CATALOG_PREVIEW_WEB!
const sfw = process.env.CATALOG_SFW_WEB!
const key = process.env.CATALOG_PREVIEW_CONFIRMATION_KEY!
const day = 86_400
const lifetime = 365 * day
const screenshots = process.env.CONFIRMATION_SCREENSHOTS
const restricted = '/games/000000000000000k/restricted-fixture'
const confirmed = { mode: 'NSFW', ageConfirmed: true, termsAccepted: true, termsID: termsAcceptanceID }

test('confirmation opens without disclosing restricted data and resets on dismissal', async ({ page, context }) => {
  const preferences = page.getByRole('button', { name: 'Preferences', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Enable NSFW Content' })
  const accept = dialog.getByRole('button', { name: 'Accept and Continue' })
  const mode = page.locator('html')
  async function open() {
    await preferences.click()
    const groups = page.getByRole('radiogroup', { name: /^(Appearance|Language|Content preference)$/ })
    await expect(groups).toHaveCount(3)
    for (const [index, label] of ['Appearance', 'Language', 'Content preference'].entries()) {
      await expect(groups.nth(index)).toHaveAccessibleName(label)
    }
    const warnings = page.getByRole('switch', { name: 'External link warnings' })
    await expect(warnings).toBeChecked()
    expect((await warnings.boundingBox())!.y).toBeGreaterThan((await groups.last().boundingBox())!.y)
    await page.getByRole('radio', { name: 'NSFW', exact: true }).click()
    await expect(dialog).toBeVisible()
    for (const checkbox of await dialog.getByRole('checkbox').all()) await expect(checkbox).not.toBeChecked()
    await expect(accept).toBeDisabled()
    await expect(mode).toHaveAttribute('data-content-mode', 'SFW')
    expect((await context.cookies(preview)).some(cookie => cookie.name === 'gf-nsfw-confirmation')).toBe(false)
  }

  await page.goto(preview + '/terms')
  await open()
  const terms = dialog.getByRole('region', { name: 'Terms of Service', exact: true })
  await expect(terms).toBeFocused()
  await expect(terms.getByRole('heading', { level: 3 })).toHaveCount(16)
  await expect(dialog.getByText('Pending formal legal review.')).toBeVisible()
  const privacy = terms.getByRole('link', { name: 'Privacy Policy' })
  const [draft] = await Promise.all([page.waitForEvent('popup'), privacy.click()])
  await expect(draft.getByRole('heading', { name: 'Privacy Policy', level: 1 })).toBeVisible()
  await expect(draft.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
  await expect(draft.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
  await draft.close()
  await expect(accept).toBeDisabled()
  expect((await context.cookies(preview)).some(cookie => cookie.name === 'gf-nsfw-confirmation')).toBe(false)
  await terms.getByRole('heading', { name: '16. Changes and General Provisions' }).scrollIntoViewIfNeeded()
  await expect(accept).toBeInViewport()
  await dialog.getByRole('checkbox').first().check()
  await expect(accept).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(preferences).toBeFocused()

  await open()
  await dialog.getByRole('checkbox').last().check()
  await expect(accept).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  await open()
  if (screenshots) await page.screenshot({ path: screenshots + '/preview-en-light-dialog.png', animations: 'disabled' })
  await dialog.getByRole('checkbox').first().check()
  await dialog.getByRole('checkbox').last().check()
  await Promise.all([page.waitForNavigation(), accept.click()])
  await expect(mode).toHaveAttribute('data-content-mode', 'NSFW')
  const credentials = await context.cookies(preview)
  expect(credentials.find(cookie => cookie.name === 'gf-nsfw-confirmation')).toMatchObject({
    httpOnly: true, sameSite: 'Lax', secure: false, path: '/',
  })
  expect(await page.evaluate(() => document.cookie)).not.toContain('gf-nsfw-confirmation')
  const response = await page.reload()
  expect(response?.headers()['cache-control']).toBe('private, no-store')
  expect(response?.headers()['x-robots-tag']).toMatch(/noindex/i)
  await expect(mode).toHaveAttribute('data-content-mode', 'NSFW')
  await preferences.click()
  await Promise.all([page.waitForNavigation(), page.getByRole('radio', { name: 'SFW', exact: true }).click()])
  await expect(mode).toHaveAttribute('data-content-mode', 'SFW')
  expect((await context.request.get(preview + restricted)).status()).toBe(404)
  await preferences.click()
  await Promise.all([page.waitForNavigation(), page.getByRole('radio', { name: 'NSFW', exact: true }).click()])
  await expect(dialog).toBeHidden()
  await expect(mode).toHaveAttribute('data-content-mode', 'NSFW')
  await context.clearCookies({ name: 'gf-nsfw-confirmation' })
  await page.reload()
  await open()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()
  expect((await page.goto(preview + restricted))?.status()).toBe(404)
  await setContentMode(context.request, preview, 'NSFW')
  expect((await page.goto(preview + restricted))?.status()).toBe(200)
  await context.clearCookies({ name: 'gf-nsfw-confirmation' })
  expect((await page.reload())?.status()).toBe(404)
})

test('long-lived tabs recheck signed mode without reloading the document', async ({ context, page }) => {
  await setContentMode(context.request, preview, 'NSFW')
  await page.clock.install()
  let documents = 0
  page.on('request', request => { if (request.isNavigationRequest()) documents++ })
  await page.goto(preview + '/terms')
  await expect(page.getByRole('button', { name: 'Preferences', exact: true })).toBeEnabled()
  const verified = page.waitForResponse(response => response.url() === preview + mainContentEndpoint)
  await page.clock.fastForward(24 * day * 1000)
  expect((await verified).status()).toBe(200)
  await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'NSFW')
  expect(documents).toBe(1)
})

test('configured HTTPS origin signs secure, host-only credentials behind the gateway', async ({ request }) => {
  const origin = 'https://sfw.catalog.example'
  const headers = { Host: new URL(origin).host, Origin: origin }
  const response = await request.post(sfw + mainContentEndpoint, { headers, data: confirmed })
  expect(response.status()).toBe(204)
  const cookie = response.headers()['set-cookie']
  for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=31536000']) expect(cookie).toContain(attribute)
  expect(cookie).not.toContain('Domain=')
  const credentials = { ...headers, Cookie: cookie.split(';')[0] }
  const state = await request.get(sfw + mainContentEndpoint, { headers: credentials })
  expect((await state.json()).mode).toBe('NSFW')
  const replay = await request.get(sfw + mainContentEndpoint, {
    headers: { Cookie: credentials.Cookie, 'X-Forwarded-Host': headers.Host },
  })
  expect(await replay.json()).toEqual({ mode: 'SFW' })
})

test('Chinese mobile dialog keeps the actions visible while the full Terms scroll', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 680 })
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.goto(preview + '/zh/terms')
  await page.getByRole('button', { name: '偏好设置' }).click()
  await page.getByRole('radio', { name: 'NSFW', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '开启 NSFW 内容模式' })
  await expect(dialog.getByText('待正式法律审阅。')).toBeVisible()
  await expect(dialog.getByRole('button', { name: '确认并继续' })).toBeInViewport()
  const terms = dialog.getByRole('region', { name: '服务条款', exact: true })
  await expect(terms.getByRole('link', { name: '服务条款', exact: true })).toHaveAttribute('href', '/zh/terms')
  await expect(terms.getByRole('heading', { level: 3 })).toHaveCount(16)
  if (screenshots) await page.screenshot({ path: screenshots + '/preview-zh-dark-mobile-dialog.png', animations: 'disabled' })
  await terms.getByRole('heading', { level: 3 }).last().scrollIntoViewIfNeeded()
  await expect(dialog.getByRole('button', { name: '确认并继续' })).toBeInViewport()
  await dialog.getByRole('button', { name: '取消' }).click()
  await page.goto(sfw + '/terms')
  await page.getByRole('button', { name: 'Preferences' }).click()
  await expect(page.getByRole('radio', { name: 'NSFW', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Terms of Service', exact: true })).toBeVisible()
})

function signed(issuedAt: number, termsID: string, mode = 'NSFW') {
  const payload = Buffer.from(JSON.stringify({
    ...confirmed, mode, termsID, issuedAt, expiresAt: issuedAt + lifetime,
  })).toString('base64url')
  return payload + '.' + createHmac('sha256', Buffer.from(key, 'base64url')).update(preview).update('\n').update(payload).digest('base64url')
}

test('current acceptance persists past 14 days and only renews near expiry in either mode', async ({ request }) => {
  const now = Math.floor(Date.now() / 1000)
  for (const mode of ['NSFW', 'SFW']) {
    for (const age of [15, 340]) {
      const cookie = 'gf-nsfw-confirmation=' + signed(now - age * day, termsAcceptanceID, mode)
      const response = await request.get(preview + mainContentEndpoint, { headers: { Cookie: cookie } })
      expect(response.headers()['cache-control']).toBe('private, no-store')
      const state = await response.json()
      expect(state.mode).toBe(mode)
      if (age === 15) {
        expect(response.headers()['set-cookie']).toBeUndefined()
        expect(state.expiresAt).toBe((now - age * day + lifetime) * 1000)
      } else {
        expect(response.headers()['set-cookie']).toContain('Max-Age=' + lifetime)
        expect(state.expiresAt).toBeGreaterThanOrEqual((now + lifetime) * 1000)
      }
    }
  }
})

test('old, invalid, expired and older-terms credentials retain SFW across reads', async ({ request }) => {
  const now = Math.floor(Date.now() / 1000)
  const valid = signed(now - 1, termsAcceptanceID)
  for (const value of ['', 'invalid', valid.slice(0, -1) + (valid.endsWith('a') ? 'b' : 'a'),
    signed(now - lifetime - 1, termsAcceptanceID), signed(now - 1, 'previous-terms')]) {
    const headers = { Cookie: 'gf-main-content=NSFW' + (value ? '; gf-nsfw-confirmation=' + value : '') }
    const preference = await request.get(preview + mainContentEndpoint, { headers })
    expect(await preference.json()).toEqual({ mode: 'SFW' })
    expect(preference.headers()['set-cookie']).toBeUndefined()
    const resume = await request.post(preview + mainContentEndpoint, { data: { mode: 'NSFW' }, headers: { ...headers, Origin: preview } })
    expect(resume.status()).toBe(400)
    expect(resume.headers()['set-cookie']).toBeUndefined()
    expect((await request.get(preview + restricted, { headers })).status()).toBe(404)
    const results = await request.get(preview + '/search/suggestions?locale=en&q=Restricted%20browser%20fixture', { headers })
    expect(results.headers()['x-gofurry-content-mode']).toBe('SFW')
    expect(await results.text()).not.toContain('Restricted browser fixture')
  }
  const startPreference = { headers: { Cookie: 'gf-content-preference=NSFW; gf-main-content=NSFW' } }
  expect(await (await request.get(preview + mainContentEndpoint, startPreference)).json()).toEqual({ mode: 'SFW' })
  expect((await request.get(preview + restricted, startPreference)).status()).toBe(404)
  for (const data of [{ mode: 'NSFW' }, { ...confirmed, ageConfirmed: false },
    { ...confirmed, termsAccepted: false }, { ...confirmed, termsID: 'previous-terms' }]) {
    const response = await request.post(preview + mainContentEndpoint, { data, headers: { Origin: preview } })
    expect(response.status()).toBe(400)
    expect(response.headers()['set-cookie']).toBeUndefined()
  }
  expect((await request.post(preview + mainContentEndpoint, { data: confirmed, headers: { Origin: 'https://example.com' } })).status()).toBe(403)
  expect((await request.post(sfw + mainContentEndpoint, { data: confirmed, headers: { Origin: sfw } })).status()).toBe(403)
  const upstream = process.env.CATALOG_PREVIEW_API!
  const direct = await request.get(upstream + '/api/v1/games/000000000000000k?locale=en', {
    headers: { 'X-GoFurry-Content-Mode': 'NSFW' },
  })
  expect(direct.headers()['x-gofurry-content-mode']).toBe('SFW')
  expect(direct.status()).toBe(404)
  await setContentMode(request, preview, 'NSFW')
  const search = await request.get(preview + '/search/suggestions?locale=en&q=Restricted%20browser%20fixture')
  expect(search.headers()['cache-control']).toBe('private, no-store')
  expect(search.headers()['x-robots-tag']).toMatch(/noindex/i)
  expect(await search.text()).toContain('Restricted browser fixture')
})
