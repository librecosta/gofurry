import { metadata, publicHead } from './metadata'
import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { mainContentEndpoint, contentAccessVersion } from '../src/content-preference'
import { guestAccount, setContentMode } from './content-confirmation'

const preview = process.env.CATALOG_PREVIEW_WEB!
const sfw = process.env.CATALOG_SFW_WEB!
const key = process.env.CATALOG_PREVIEW_CONFIRMATION_KEY!
const day = 86_400
const lifetime = 365 * day
const screenshots = process.env.CONFIRMATION_SCREENSHOTS
const restricted = '/games/000000000000000k/restricted-fixture'
const confirmed = { mode: 'NSFW', ageConfirmed: true, termsAccepted: true, termsID: contentAccessVersion }

test('confirmation opens without disclosing restricted data and resets on dismissal', async ({ page, context }) => {
  await guestAccount(context, preview)
  const preferences = page.getByRole('button', { name: 'Preferences', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Enable NSFW mode' })
  const accept = dialog.getByRole('button', { name: 'Enable NSFW' })
  const mode = page.locator('html')
  async function open() {
    await preferences.click()
    const groups = page.getByRole('radiogroup', { name: /^(Appearance|Language|Content preference)$/ })
    await expect(groups).toHaveCount(3)
    for (const [index, label] of ['Language', 'Appearance', 'Content preference'].entries()) {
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
  const terms = dialog.getByRole('region', { name: 'Content access rules', exact: true })
  await expect(terms).toBeFocused()
  await expect(terms.locator('a[href="/terms#content-ratings"]')).toHaveAttribute('target', '_blank')
  await expect(terms.locator('section')).toHaveCount(0)
  const privacy = terms.getByRole('link', { name: 'Privacy Policy' })
  const [privacyPage] = await Promise.all([page.waitForEvent('popup'), privacy.click()])
  await expect(privacyPage.getByRole('heading', { name: 'Privacy Policy', level: 1 })).toBeVisible()
  await expect(privacyPage.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow, max-image-preview:large')
  await expect(privacyPage.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
  await privacyPage.close()
  await expect(accept).toBeDisabled()
  expect((await context.cookies(preview)).some(cookie => cookie.name === 'gf-nsfw-confirmation')).toBe(false)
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
  expect(response?.headers()['x-robots-tag']).toBeUndefined()
  await expect(mode).toHaveAttribute('data-content-mode', 'NSFW')
  await preferences.click()
  await Promise.all([page.waitForNavigation(), page.getByRole('radio', { name: 'SFW', exact: true }).click()])
  await expect(mode).toHaveAttribute('data-content-mode', 'SFW')
  expect(await (await context.request.get(preview + restricted)).text()).toContain('Restricted artwork')
  await preferences.click()
  await Promise.all([page.waitForNavigation(), page.getByRole('radio', { name: 'NSFW', exact: true }).click()])
  await expect(dialog).toBeHidden()
  await expect(mode).toHaveAttribute('data-content-mode', 'NSFW')
  await context.clearCookies({ name: 'gf-nsfw-confirmation' })
  await page.reload()
  await open()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()
  expect((await page.goto(preview + restricted))?.status()).toBe(200)
  await expect(page.getByText('Restricted artwork')).toBeVisible()
  await setContentMode(context.request, preview, 'NSFW')
  expect((await page.goto(preview + restricted))?.status()).toBe(200)
  await context.clearCookies({ name: 'gf-nsfw-confirmation' })
  expect((await page.reload())?.status()).toBe(200)
  await expect(page.getByText('Restricted artwork')).toBeVisible()
})

test('a late enable response cannot undo SFW and acceptance still allows an explicit resume', async ({ context }) => {
  await setContentMode(context.request, preview, 'NSFW')
  const previous = (await context.cookies(preview)).find(c => c.name === 'gf-nsfw-confirmation')!
  await setContentMode(context.request, preview, 'SFW')
  // Simulate a delayed response setting only the signed preference.
  await context.addCookies([previous])
  const endpoint = preview + mainContentEndpoint
  const result = await (await context.request.get(endpoint)).json()
  expect(result.mode).toBe('SFW')
  expect(result.expiresAt).toBeGreaterThan(Date.now())
  const resume = await context.request.post(endpoint, { headers: { Origin: preview }, data: { mode: 'NSFW' } })
  expect(resume.status()).toBe(204)
  expect((await (await context.request.get(endpoint)).json()).mode).toBe('NSFW')
  await setContentMode(context.request, preview, 'SFW')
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

test('Chinese mobile dialog keeps the actions visible with localized content rules', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 680 })
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.goto(preview + '/zh/terms')
  await page.getByRole('button', { name: '偏好设置' }).click()
  await page.getByRole('radio', { name: 'NSFW', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '开启 NSFW 内容模式' })
  await expect(dialog.getByRole('button', { name: '开启 NSFW' })).toBeInViewport()
  await expect(dialog.locator('a[href="/zh/terms#content-ratings"]')).toHaveAttribute('target', '_blank')
  const terms = dialog.getByRole('region', { name: '内容访问规则', exact: true })
  await expect(terms.getByRole('link', { name: '服务条款', exact: true })).toHaveAttribute('href', '/zh/terms')
  if (screenshots) await page.screenshot({ path: screenshots + '/preview-zh-dark-mobile-dialog.png', animations: 'disabled' })
  await expect(dialog.getByRole('button', { name: '开启 NSFW' })).toBeInViewport()
  await dialog.getByRole('button', { name: '取消' }).click()
  await page.goto(sfw + '/terms')
  await page.getByRole('button', { name: 'Preferences' }).click()
  await expect(page.getByRole('radio', { name: 'NSFW', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'GoFurry Terms of Service', exact: true })).toBeVisible()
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
      const cookie = 'gf-nsfw-confirmation=' + signed(now - age * day, contentAccessVersion, mode)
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

test('legal reading never unlocks or prompts on old credentials in either locale', async ({ page, context }) => {
  const old = signed(Math.floor(Date.now() / 1000) - day, 'commercial-terms-1')
  await context.addCookies([{ url: preview, name: 'gf-nsfw-confirmation', value: old, httpOnly: true }])
  for (const path of ['/terms#content-ratings', '/privacy', '/legal#rights-notices']) {
    for (const prefix of ['', '/zh']) {
      const result = await page.goto(preview + prefix + path)
      expect(result?.headers()['x-robots-tag']).toBeUndefined()
      expect(await result!.text()).toContain('id="legal-contents-heading"')
      await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
      await expect(page.locator('#legal-contents-heading')).toBeVisible()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      const links = page.locator('main nav[aria-labelledby="legal-contents-heading"] a')
      expect(await links.count()).toBeGreaterThan(0)
      expect(await links.evaluateAll(elements => elements.every(link => {
        const hash = (link as HTMLAnchorElement).hash
        return hash && document.getElementById(hash.slice(1))
      }))).toBe(true)
    }
  }
  expect((await context.cookies(preview)).find(c => c.name === 'gf-nsfw-confirmation')?.value).toBe(old)
  const response = await context.request.post(preview + mainContentEndpoint, {
    headers: { Origin: preview }, data: { ...confirmed, termsID: 'commercial-terms-1' },
  })
  expect(response.status()).toBe(400)
})

test('older signed NSFW choice requires updated content rules before unlocking across tabs', async ({ page, context }) => {
  const value = signed(Math.floor(Date.now() / 1000) - 340 * day, 'commercial-terms-1')
  await context.addCookies([{ url: preview, name: 'gf-nsfw-confirmation', value, httpOnly: true }])
  await page.goto(preview + '/terms#content-ratings')
  await expect(page.locator('#content-ratings')).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Updated content access rules' })).toHaveCount(0)
  const res = await page.goto(preview + restricted)
  expect(res?.headers()['cache-control']).toBe('private, no-store')
  expect(res?.headers()['set-cookie']).toBeUndefined()
  expect(await res!.text()).toContain('Restricted artwork')
  const dialog = page.getByRole('dialog', { name: 'Updated content access rules' })
  const accept = dialog.getByRole('button', { name: 'Enable NSFW' })
  await expect(dialog).toBeVisible()
  await expect(accept).toBeDisabled()
  await page.reload()
  await expect(dialog).toBeVisible()
  if (screenshots) await page.screenshot({ path: screenshots + '/renew-en.png', animations: 'disabled' })
  const second = await context.newPage()
  await second.setViewportSize({ width: 390, height: 844 })
  await second.goto(preview + '/zh/sites/000000000000000m/island-archive')
  await expect(second.getByRole('dialog', { name: '内容访问规则已更新' })).toBeVisible()
  await expect(second.locator('a[href*="island.example.org"]')).toHaveCount(0)
  if (screenshots) await second.screenshot({ path: screenshots + '/renew-zh.png', animations: 'disabled' })
  await dialog.getByRole('checkbox').first().check()
  await expect(accept).toBeDisabled()
  await dialog.getByRole('checkbox').last().check()
  await page.route('**' + mainContentEndpoint, route => route.fulfill({ status: 503 }), { times: 1 })
  await accept.click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
  await accept.click()
  for (const tab of [page, second]) {
    await expect(tab.locator('html')).toHaveAttribute('data-content-mode', 'NSFW')
    await expect(tab.getByRole('dialog')).toHaveCount(0)
  }
  await expect(page).toHaveURL(preview + restricted)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'NSFW')
})

test('dismissing renewal persists SFW and a previous SFW choice never starts renewal', async ({ page, context }) => {
  for (const action of ['Switch to SFW', 'Close', 'Escape', 'quiet']) {
    // Each scenario starts with a legacy credential from before browser scopes.
    // A previous dismissal rotated the scope and must reject that credential.
    await context.clearCookies({ name: 'gf_content_scope' })
    const value = signed(Math.floor(Date.now() / 1000) - day, 'commercial-terms-1', action === 'quiet' ? 'SFW' : 'NSFW')
    await context.addCookies([{ url: preview, name: 'gf-nsfw-confirmation', value, httpOnly: true }])
    await page.goto(preview + restricted)
    const dialog = page.getByRole('dialog', { name: 'Updated content access rules' })
    if (action !== 'quiet') {
      await expect(dialog).toBeVisible()
      await Promise.all([page.waitForNavigation(), action === 'Escape'
        ? page.keyboard.press('Escape') : dialog.getByRole('button', { name: action, exact: true }).click()])
    }
    await page.reload()
    await expect(page.getByText('Restricted artwork')).toBeVisible()
    await expect(dialog).toHaveCount(0)
    expect(await (await context.request.get(preview + mainContentEndpoint)).json()).toEqual({ mode: 'SFW' })
    if (action !== 'quiet') {
      // Replaying the old choice in this browser generation cannot reopen renewal.
      await context.addCookies([{ url: preview, name: 'gf-nsfw-confirmation', value, httpOnly: true }])
      expect(await (await context.request.get(preview + mainContentEndpoint)).json()).toEqual({ mode: 'SFW' })
    }
  }
  await page.getByRole('button', { name: 'Unlock content' }).click()
  await expect(page.getByRole('dialog').getByRole('checkbox')).toHaveCount(2)
})

test('old, invalid, expired and older-version credentials retain SFW across reads', async ({ request }) => {
  const now = Math.floor(Date.now() / 1000)
  const valid = signed(now - 1, contentAccessVersion)
  for (const value of ['', 'invalid', valid.slice(0, -1) + (valid.endsWith('a') ? 'b' : 'a'),
    signed(now - lifetime - 1, contentAccessVersion), signed(now - 1, 'commercial-terms-1')]) {
    const headers = { Cookie: 'gf-main-content=NSFW' + (value ? '; gf-nsfw-confirmation=' + value : '') }
    const preference = await request.get(preview + mainContentEndpoint, { headers })
    const state = await preference.json()
    expect(state.mode).toBe('SFW')
    expect(state.expiresAt).toBeUndefined()
    expect(!!state.renewalExpiresAt).toBe(value === signed(now - 1, 'commercial-terms-1'))
    expect(preference.headers()['set-cookie']).toBeUndefined()
    const resume = await request.post(preview + mainContentEndpoint, { data: { mode: 'NSFW' }, headers: { ...headers, Origin: preview } })
    expect(resume.status()).toBe(400)
    expect(resume.headers()['set-cookie']).toBeUndefined()
    expect(await (await request.get(preview + restricted, { headers })).text()).toContain('Restricted artwork')
    const results = await request.get(preview + '/search/suggestions?locale=en&q=Restricted%20browser%20fixture', { headers })
    expect(results.headers()['x-gofurry-content-mode']).toBe('SFW')
    expect(await results.text()).not.toContain('Restricted browser fixture')
  }
  const startPreference = { headers: { Cookie: 'gf-content-preference=NSFW; gf-main-content=NSFW' } }
  expect(await (await request.get(preview + mainContentEndpoint, startPreference)).json()).toEqual({ mode: 'SFW' })
  expect(await (await request.get(preview + restricted, startPreference)).text()).toContain('Restricted artwork')
  for (const data of [{ mode: 'NSFW' }, { ...confirmed, ageConfirmed: false },
    { ...confirmed, termsAccepted: false }, { ...confirmed, termsID: 'commercial-terms-1' }]) {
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
  expect(direct.status()).toBe(200)
  expect(await direct.json()).toMatchObject({ restricted: true, sources: [], news: { items: [] } })
  await setContentMode(request, preview, 'NSFW')
  const search = await request.get(preview + '/search/suggestions?locale=en&q=Restricted%20browser%20fixture')
  expect(search.headers()['cache-control']).toBe('private, no-store')
  expect(search.headers()['x-robots-tag']).toBe('noindex')
  expect(await search.text()).toContain('Restricted browser fixture')
})

test('essential cookie notice persists across locales without granting content access', async ({ page }) => {
  await page.goto(preview + restricted)
  const notice = page.getByRole('region', { name: 'Cookie notice' })
  await expect(notice).toBeVisible()
  await expect(notice.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy')
  if (screenshots) await page.screenshot({ path: screenshots + '/01-cookie-desktop.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(notice).toBeInViewport({ ratio: 1 })
  if (screenshots) await page.screenshot({ path: screenshots + '/02-cookie-mobile.png' })
  await notice.getByRole('button', { name: 'Got it' }).click()
  await page.reload()
  await expect(notice).toBeHidden()
  await page.goto(preview + '/zh/sites/000000000000000m/island-archive')
  await expect(page.getByRole('heading', { name: '岛屿档案馆' })).toBeVisible()
  await expect(page.getByRole('button', { name: '知道了' })).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
})

test('public SSR metadata is independent of confirmation, rating and campaign', async ({ page, context }) => {
  const paths = ['/', '/zh', '/sites/000000000000000a/example-community', '/games/000000000000000b/orbit-game',
    restricted, '/sites/000000000000000m/island-archive']
  const baseline = new Map<string, Record<string, string>>()
  const sitemap = await (await context.request.get(preview + '/sitemap.xml')).text()
  for (const mode of ['anonymous', 'NSFW', 'SFW', 'expired', 'invalid'] as const) {
    if (mode === 'NSFW' || mode === 'SFW') await setContentMode(context.request, preview, mode)
    if (mode === 'expired' || mode === 'invalid') {
      const expired = signed(Math.floor(Date.now() / 1000) - lifetime - day, contentAccessVersion)
      await context.addCookies([{ url: preview, name: 'gf-nsfw-confirmation', value: mode === 'expired' ? expired : 'broken', httpOnly: true }])
    }
    expect(await (await context.request.get(preview + '/sitemap.xml')).text()).toBe(sitemap)
    for (const path of paths) {
      const url = preview + path
      const response = await context.request.get(url + '?utm_source=fixture', { maxRedirects: 0 })
      expect(response.status(), path).toBe(200)
      expect(response.headers()['x-robots-tag']).toBeUndefined()
      expect(response.headers().vary).toMatch(/cookie/i)
      if (mode === 'SFW' || mode === 'NSFW') expect(response.headers()['cache-control']).toBe('private, no-store')
      const html = await response.text()
      expect(html).toContain(`data-content-mode="${mode === 'NSFW' ? 'NSFW' : 'SFW'}"`)
      const fields = await metadata(page, html)
      expect(fields).toMatchObject({ canonical: url, robots: 'index, follow, max-image-preview:large', 'og:url': url })
      expect(fields.title).toContain(' - ')
      expect(fields.description).toBeTruthy()
      expect(fields.script).toBeTruthy()
      if (path === restricted || path.endsWith('/island-archive')) {
        expect(fields['og:image']).toBe(preview + '/brand/gofurry-og.png')
        expect(JSON.stringify(fields)).not.toMatch(/guide\.example|island\.example|utm_source/)
        expect(JSON.parse(fields.script)['@graph'].at(-1).mainEntity['@type']).toBe(path === restricted ? 'VideoGame' : 'WebSite')
      }
      if (mode === 'anonymous') baseline.set(path, fields)
      else expect(fields, mode + ' ' + path).toEqual(baseline.get(path))
    }
  }
})

test('a signed-in client sees the same public head in both modes', async ({ page, context }) => {
  await page.route('https://**/*', route => route.abort())
  await page.route('**/api/v1/me', route => route.fulfill({ json: {
    authenticated: true, uid: 85730461, display_name: 'Private Cedar', avatar: null,
    membership: { product_tier: 'free', ecosystem_tier: 'none', effective_tier: 'free' },
    created_at: '2026-01-02T12:00:00Z', session_tag: 'fixture-only', can_change_display_name: true,
    next_display_name_change_at: null, identity_account_url: 'https://identity.example.org/account',
  } }))
  for (const path of ['/', '/sites/000000000000000a/example-community', restricted]) {
    await context.clearCookies()
    const url = preview + path
    const anonymous = await metadata(page, await (await context.request.get(url)).text())
    for (const mode of ['NSFW', 'SFW'] as const) {
      await setContentMode(context.request, preview, mode)
      await page.goto(url)
      await expect(page.getByRole('button', { name: 'User menu', exact: true })).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('data-content-mode', mode)
      expect(await publicHead(page, url)).toEqual(anonymous)
    }
  }
})

test('direct details gate media and navigation, preserve acceptance and resume only on confirmation', async ({ page, context }) => {
  await guestAccount(context, preview)
  const site = '/sites/000000000000000m/island-archive'
  let visits = 0
  await context.route('https://**island.example.org/**', async route => {
    visits++
    await route.fulfill({ contentType: 'text/html', body: '<title>Test destination</title>' })
  })
  const mode = page.locator('html')
  const dialog = page.getByRole('dialog', { name: /Unlock content|Enable NSFW mode/ })
  const unlock = dialog.getByRole('button', { name: /Unlock & continue|Enable NSFW/ })
  const visit = page.getByRole('button', { name: 'Visit website' })
  const loaded = await page.goto(preview + restricted)
  expect(loaded?.status()).toBe(200)
  const initialHead = await metadata(page, await loaded!.text())
  expect(await publicHead(page, preview + restricted)).toEqual(initialHead)
  await page.getByRole('button', { name: 'Got it' }).click()
  await expect(page.getByText('Restricted artwork')).toBeVisible()
  await expect(page.getByText(/Explore the island/).first()).toBeVisible()
  if (screenshots) await page.screenshot({ path: screenshots + '/03-game.png' })
  await page.getByRole('button', { name: 'Unlock content' }).click()
  await expect(unlock).toBeDisabled()
  await expect(dialog.getByRole('checkbox')).toHaveCount(2)
  if (screenshots) await page.screenshot({ path: screenshots + '/05-first-unlock.png', animations: 'disabled' })
  await dialog.getByRole('checkbox').first().check()
  await expect(unlock).toBeDisabled()
  await dialog.getByRole('checkbox').last().check()
  await Promise.all([page.waitForNavigation(), unlock.click()])
  await expect(mode).toHaveAttribute('data-content-mode', 'NSFW')
  await expect(page).toHaveURL(preview + restricted)
  expect(await publicHead(page, preview + restricted)).toEqual(initialHead)
  await expect(page.getByText('Restricted artwork')).toHaveCount(0)
  await page.getByRole('button', { name: 'Preferences', exact: true }).click()
  await Promise.all([page.waitForNavigation(), page.getByRole('radio', { name: 'SFW', exact: true }).click()])
  await expect(mode).toHaveAttribute('data-content-mode', 'SFW')
  await expect(page.getByText('Restricted artwork')).toBeVisible()
  expect(await publicHead(page, preview + restricted)).toEqual(initialHead)
  const safe = await page.goto(preview + site)
  const html = await safe!.text()
  expect(html).toContain('Explore an independent collection')
  expect(html).toContain('gofurry-og.png')
  expect(html).toContain('application/ld+json')
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', preview + site)
  await expect(page.locator('link[hreflang=zh]')).toHaveAttribute('href', preview + '/zh' + site)
  expect(safe?.status()).toBe(200)
  expect(safe?.headers()['cache-control']).toBe('private, no-store')
  await expect(page.locator('a[href*="island.example.org"]')).toHaveCount(0)
  await expect(visit).toBeVisible()
  if (screenshots) await page.screenshot({ path: screenshots + '/04-site.png' })
  await page.getByRole('button', { name: /mirror\.island/ }).click()
  await expect(dialog.getByText('mirror.island.example.org', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(mode).toHaveAttribute('data-content-mode', 'SFW')
  expect(visits).toBe(0)
  await visit.click()
  await expect(dialog.getByRole('checkbox')).toHaveCount(0)
  await expect(unlock).toBeEnabled()
  if (screenshots) await page.screenshot({ path: screenshots + '/06-returning-unlock.png', animations: 'disabled' })
  const [target] = await Promise.all([context.waitForEvent('page'), page.waitForNavigation(), unlock.click()])
  await expect(target).toHaveTitle('Test destination')
  expect(visits).toBe(1)
  await expect(mode).toHaveAttribute('data-content-mode', 'NSFW')
  await expect(page.getByRole('link', { name: 'Visit website' })).toHaveAttribute('href', 'https://island.example.org/')
})
