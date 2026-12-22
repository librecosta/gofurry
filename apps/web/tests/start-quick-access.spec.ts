import { test, expect, type Page } from '@playwright/test'
import { sampleMotion } from './motion'
import { readFileSync } from 'node:fs'

const storageSuffix = 'INTL'
const searchDestination = { name: 'DuckDuckGo', host: 'duckduckgo.com' }
const path = '/start'
const chinese = '/zh/start'
const origin = 'http://127.0.0.1:17320'
const key = `gf-quick-access:${storageSuffix}`
const cookie = `gf-quick-access-${storageSuffix}`
const pin = (name: string, order: number, host = `${name.toLowerCase()}.example`) => ({ id: `site-${order}`, name, url: `https://${host}/`, order })
const stored = (page: Page) => page.evaluate(k => JSON.parse(localStorage.getItem(k)!), key)
const manager = (page: Page) => page.locator('[data-quick-launcher]')
const tiles = (page: Page) => page.locator('[data-quick-access] [data-quick-site]')
async function seed(page: Page, pinned = [pin('GitHub', 0, 'github.com')], recent: object[] = []) {
  await page.context().addCookies([{ name: cookie, value: '1', url: origin }])
  await page.addInitScript(({ key, data }) => {
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify(data))
      localStorage.setItem('gofurry.start.preferences.v1', JSON.stringify({ showAdd: true }))
    }
  }, { key, data: { version: 1, pinned, recent } })
}
async function load(page: Page) {
  await page.route('https://a.favicon.im/**', route => route.fulfill({ status: 404, body: '' }))
  await page.route('https://**/favicon.ico', route => route.fulfill({ status: 404, body: '' }))
  await page.goto(path); await expect(page.locator('[data-quick-access]')).toBeVisible()
}
async function editSite(page: Page, name: string) {
  await tiles(page).getByRole('link', { name, exact: true }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click()
  await expect(manager(page)).toHaveCSS('opacity', '1')
}
async function manage(page: Page) { await page.locator('[data-quick-manage]').click(); await expect(manager(page)).toHaveCSS('opacity', '1') }
async function close(page: Page) { await page.keyboard.press('Escape'); await expect(manager(page)).toHaveCount(0) }
test('interaction contract: rendered controls do not use native title tooltips', async ({ page }) => {
  const nativeTooltips = page.locator('body [title]')
  await page.goto('/')
  await expect(page.getByRole('banner')).toBeVisible()
  await expect(nativeTooltips).toHaveCount(0)

  await seed(page)
  await load(page)
  await expect(tiles(page).getByRole('link', { name: 'GitHub' })).toBeVisible()
  const tools = page.locator('[data-widget-trigger=tools]')
  await tools.hover()
  await expect(page.getByRole('tooltip')).toBeVisible()
  await expect(nativeTooltips).toHaveCount(0)
  await manage(page)
  await expect(nativeTooltips).toHaveCount(0)
})

test('quick access: default and remembered client layout, smooth toggle and search retain one implementation', async ({ page, browser }) => {
  for (const enabled of [false, true]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    if (enabled) await context.addCookies([{ name: cookie, value: '1', url: origin }])
    const ssr = await context.newPage(); await ssr.goto(path)
    await expect(ssr.locator('[data-start-search]')).toHaveAttribute('data-quick-enabled', String(enabled))
    await expect(ssr.locator('[data-mobile-platform-trigger]')).toBeVisible({ visible: enabled })
    await expect(ssr.locator('[data-desktop-platforms]')).toHaveCount(enabled ? 0 : 1)
    await expect(ssr.locator('[data-quick-access]')).toHaveCount(enabled ? 1 : 0)
    await expect(ssr.getByRole('search')).toHaveCSS('width', '500px')
    await context.close()
  }
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error' && /hydrat|did not match/i.test(e.text())) errors.push(e.text()) })
  await page.goto(path); await page.waitForLoadState('networkidle'); await expect(page.locator('[data-desktop-platforms]')).toBeVisible()
  await expect(page.locator('[data-mobile-platform-trigger]')).toHaveCSS('margin-inline-start', '0px')
  const platformBounds = (await page.locator('[data-desktop-platforms]').boundingBox())!
  expect(platformBounds.x + platformBounds.width / 2).toBeCloseTo((await page.evaluate(() => innerWidth)) / 2, 1)
  await page.locator('[data-start-settings]').click()
  await expect(page.locator('[data-start-preferences]')).toHaveCSS('opacity', '1')
  await page.getByRole('tab', { name: 'Quick access' }).click()
  const toggle = page.getByRole('switch', { name: 'Show quick access' })
  await expect(toggle).not.toBeChecked()
  const [frames] = await Promise.all([
    page.locator('[data-start-search]').evaluate(el => new Promise<{ t: number; top: number; picker: number; form: number }[]>(resolve => {
      const frames: { t: number; top: number; picker: number; form: number }[] = []
      let start: number | undefined
      document.addEventListener('click', () => { start = performance.now() }, { once: true, capture: true })
      const sample = () => {
        if (start !== undefined) frames.push({ t: performance.now() - start, top: el.querySelector('form')!.getBoundingClientRect().top, picker: el.querySelector('[data-mobile-platform-trigger]')!.getBoundingClientRect().width, form: el.querySelector('form')!.getBoundingClientRect().width })
        if (start === undefined || performance.now() - start < 650) requestAnimationFrame(sample); else resolve(frames)
      }
      requestAnimationFrame(sample)
    })), toggle.click(),
  ])
  expect(frames.every(f => f.form === 500)).toBe(true)
  const finalPicker = frames.at(-1)!.picker
  expect(frames.every((frame, index) => index === 0 || frame.picker >= frames[index - 1].picker - 0.1)).toBe(true)
  expect(frames.filter(f => f.picker > 1 && f.picker < finalPicker - 1).length).toBeGreaterThan(3)
  expect(new Set(frames.map(frame => frame.top)).size).toBe(1)
  await expect(toggle).toBeChecked()
  await expect(page.locator('[data-desktop-platforms]')).toHaveCount(0)
  await toggle.click()
  await expect(page.locator('[data-desktop-platforms]')).toBeVisible()
  await expect(page.locator('[data-mobile-platform-trigger]')).toBeHidden()
  await expect(page.locator('[data-quick-access]')).toHaveCount(0)
  await toggle.click()
  await closeSettings(page)
  await expect(page.locator('[data-mobile-platform-trigger]')).toBeVisible()
  await page.locator('[data-mobile-platform-trigger]').click(); await page.getByRole('option', { name: searchDestination.name, exact: true }).click()
  await page.route('**/api/v1/start/search/suggestions?*', route => route.fulfill({ headers: { 'X-GoFurry-Content-Mode': 'SFW' }, json: { suggestions: ['furry art'] } }))
  await page.evaluate(() => { (window as unknown as { targets: string[] }).targets = []; window.open = url => { (window as unknown as { targets: string[] }).targets.push(String(url)); return null } })
  await page.locator('input[name=q]').fill('furry'); await expect(page.getByRole('option', { name: 'furry art' })).toBeVisible()
  await page.locator('input[name=q]').press('Enter')
  expect(await page.evaluate(() => (window as unknown as { targets: string[] }).targets[0])).toContain(searchDestination.host)
  expect(await stored(page)).toBeNull()
  await page.reload(); await expect(page.locator('[data-start-search]')).toHaveAttribute('data-quick-enabled', 'true')
  await page.goto(chinese); await expect(page.locator('[data-quick-manage]')).toBeEnabled()
  expect(errors).toEqual([])
})
async function closeSettings(page: Page) { await page.keyboard.press('Escape'); await expect(page.locator('[data-start-preferences]')).toHaveCount(0) }

test('quick access: add/edit, pointer and keyboard reorder, validation and complete manager exit', async ({ page }) => {
  await seed(page, [pin('GitHub', 0, 'github.com'), pin('Mozilla', 1, 'mozilla.org')]); await load(page); await manage(page)
  await manager(page).getByLabel('Name', { exact: true }).fill('Docs')
  await manager(page).getByLabel('URL', { exact: true }).fill('javascript:alert(1)'); await expect(manager(page).getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await manager(page).getByLabel('URL', { exact: true }).press('Enter'); expect((await stored(page)).sites).toHaveLength(2)
  await manager(page).getByLabel('URL', { exact: true }).fill('https://user:password@example.com'); await expect(manager(page).getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await manager(page).getByLabel('URL', { exact: true }).fill('https://developer.mozilla.org/path?private=1#section'); await manager(page).getByRole('button', { name: 'Save', exact: true }).click()
  await expect(manager(page)).toHaveCount(0)
  await expect(tiles(page)).toHaveCount(3)
  const id = (await stored(page)).sites[2].id
  await editSite(page, 'Docs')
  await manager(page).getByLabel('Name', { exact: true }).fill('MDN Docs')
  await manager(page).getByRole('button', { name: 'Save', exact: true }).click()
  await expect(manager(page)).toHaveCount(0)
  expect((await stored(page)).sites[2].id).toBe(id)
  const launch = page.locator('[data-widget-trigger="quick-access"]')
  await launch.click()
  await expect(manager(page)).toHaveCSS('opacity', '1')
  const handle = manager(page).getByRole('link', { name: 'MDN Docs' })
  const from = (await handle.boundingBox())!, to = (await manager(page).locator('[data-quick-icon]').first().boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await page.mouse.down()
  await page.mouse.move(to.x + 3, to.y + 4, { steps: 12 }); await page.mouse.up()
  await expect.poll(async () => (await stored(page)).launcherOrder[0]).toBe(id)
  await handle.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Move later' }).press('Enter')
  await expect.poll(async () => (await stored(page)).launcherOrder[1]).toBe(id)
  await expect(handle).toBeFocused()
  await page.keyboard.press('Escape'); const frames = await sampleMotion(manager(page))
  expect(frames.some(f => f.opacity > 0 && f.opacity < 1)).toBe(true)
  await expect(manager(page)).toHaveCount(0); await expect(launch).toBeFocused()
  await page.reload(); await expect(tiles(page).getByRole('link', { name: 'MDN Docs', exact: true })).toBeVisible()
  expect((await stored(page)).launcherOrder).toEqual(['site-0', id, 'site-1'])
  await expect(tiles(page)).toHaveText(['GitHub', 'MDN Docs', 'Mozilla'])
  expect((await stored(page)).desktopIds).toEqual(['site-0', 'site-1', id])
  await editSite(page, 'MDN Docs')
  await expect(manager(page).getByLabel('Name', { exact: true })).toHaveValue('MDN Docs')
  expect(await manager(page).evaluate(el => el.contains(document.activeElement))).toBe(true)
  await close(page)
})

test('quick access: responsive pages preserve data, deduplicate, theme and narrow viewport boundaries', async ({ page }, testInfo) => {
  const pinned = Array.from({ length: 14 }, (_, i) => pin(`Site${i}`, i))
  await seed(page, pinned, [{ url: pinned[0].url, name: 'Duplicate', count: 1, lastVisited: Date.now() }]); await load(page)
  for (const [width, height, count] of [[1920, 1080, 10], [1600, 900, 10], [1599, 900, 8], [1280, 720, 8], [1200, 720, 8], [1199, 720, 6], [768, 360, 6], [767, 600, 4], [390, 844, 4], [375, 667, 4], [320, 480, 4]]) {
    await page.setViewportSize({ width, height })
    await expect(tiles(page).filter({ visible: true })).toHaveCount(count)
    await expect(page.locator('[data-quick-manage]')).toHaveCount(0)
    await expect.poll(async () => {
      const bounds = (await area(page).boundingBox())!
      return bounds.x + bounds.width / 2
    }).toBe(width / 2)
    const bounds = await area(page).boundingBox()
    expect(bounds!.x).toBeGreaterThanOrEqual(16); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width - 16)
    expect((await stored(page)).sites).toHaveLength(14)
    expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height])
    await expect(page.getByRole('search')).toHaveCSS('width', width < 548 ? `${width - 32}px` : '500px')
    // Sample both boxes on the same animation frame during responsive changes.
    await expect.poll(() => page.locator('[data-mobile-platform-trigger]').evaluate(el => {
      const field = document.querySelector('input[name=q]')!
      return field.getBoundingClientRect().left - el.getBoundingClientRect().right
    })).toBeGreaterThanOrEqual(0)
    const picker = (await page.locator('[data-mobile-platform-trigger]').boundingBox())!, form = (await page.getByRole('search').boundingBox())!
    expect(picker.x - form.x).toBe(4)
    const submit = (await page.getByRole('button', { name: 'Search (new tab)', exact: true }).boundingBox())!
    expect(submit.x + submit.width).toBeLessThanOrEqual(form.x + form.width)
  }
  await page.setViewportSize({ width: 1280, height: 720 }); await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({ path: testInfo.outputPath('quick-desktop-dark.png') })
  await page.emulateMedia({ colorScheme: 'light' }); await page.screenshot({ path: testInfo.outputPath('quick-desktop-light.png') })
  await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: testInfo.outputPath('quick-mobile.png') })
  await page.getByRole('button', { name: 'Quick access page 4' }).click()
  await expect(tiles(page)).toHaveCount(2)
  await manage(page)
  for (const [width, height] of [[768, 360], [390, 844], [375, 667], [320, 480]]) {
    await page.setViewportSize({ width, height })
    const bounds = (await manager(page).boundingBox())!
    const fields = manager(page).locator('form input[name], form button, form [role=switch]')
    for (const box of await fields.evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return { x: r.x, right: r.right, width: r.width } }))) {
      expect(box.x).toBeGreaterThanOrEqual(bounds.x); expect(box.right).toBeLessThanOrEqual(bounds.x + bounds.width)
    }
    for (const input of await manager(page).locator('form input[name]').all()) expect((await input.boundingBox())!.width).toBeGreaterThan(150)
    expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([width, height])
  }
  await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: testInfo.outputPath('quick-mobile-manager.png') }); await close(page)
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.reload(); await page.getByRole('button', { name: 'Quick access page 4' }).click(); await manage(page); await close(page)
})

test('quick access: context actions support keyboard and pointer while leaving search right-click native', async ({ page }) => {
  await seed(page)
  await load(page)
  const tile = tiles(page).getByRole('link', { name: 'GitHub' })
  const menu = page.getByRole('menu', { name: 'GitHub' })

  await tile.press('Shift+F10')
  await expect(menu.getByRole('menuitem', { name: 'Edit' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(tile).toBeFocused()

  const native = await page.getByRole('search').evaluate(node =>
    node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))
  expect(native).toBe(true)

  await tile.click({ button: 'right' })
  await expect(menu.getByRole('menuitem', { name: 'Delete' })).toHaveCount(0)
  await menu.getByRole('menuitem', { name: 'Remove from desktop' }).click()
  await expect(tile).toHaveCount(0)
  await expect.poll(async () => (await stored(page)).desktopIds).toEqual([])
  expect((await stored(page)).sites).toHaveLength(1)
})

test('quick access: touch editing and permanent deletion inside the launcher', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await page.addInitScript(() => localStorage.setItem('gofurry.cookieNotice', 'seen'))
  await seed(page); await load(page)
  await expect(tiles(page).getByRole('button')).toHaveCount(0)
  await page.locator('[data-widget-trigger="quick-access"]').tap()
  await expect(manager(page)).toHaveCSS('opacity', '1')
  const action = (name: string) => manager(page).getByRole('button', { name, exact: true })
  await action('Edit').tap()
  await action('GitHub').tap()
  await page.getByRole('menuitem', { name: 'Edit' }).tap()
  await manager(page).getByLabel('Name', { exact: true }).fill('GitHub Mobile')
  await action('Save').tap()
  await action('GitHub Mobile').tap()
  await page.getByRole('menuitem', { name: 'Delete' }).tap()
  await action('Delete').tap()
  await expect(manager(page)).toContainText('Add your first site')
  await action('Close Quick Access').tap()
  await expect(manager(page)).toHaveCount(0)
  await expect(tiles(page)).toHaveCount(0)
  await context.close()
})

test('quick access: blocked storage degrades to memory', async ({ page }) => {
  await page.context().addCookies([{ name: cookie, value: '1', url: origin }])
  await page.addInitScript(() => { Object.defineProperty(Storage.prototype, 'getItem', { value() { throw new Error('blocked') } }); Object.defineProperty(Storage.prototype, 'setItem', { value() { throw new Error('blocked') } }) })
  await load(page); await manage(page)
  await manager(page).getByLabel('Name', { exact: true }).fill('Memory'); await manager(page).getByLabel('URL', { exact: true }).fill('https://memory.example/')
  await manager(page).getByRole('button', { name: 'Save', exact: true }).click(); await expect(manager(page)).toHaveCount(0)
  await expect(tiles(page).getByRole('link', { name: 'Memory', exact: true })).toBeVisible()
})

test('quick access: migrates saved sites only and preserves regional isolation', async ({ page }) => {
  const now = Date.now(), otherKey = `gf-quick-access:${'CN'}`
  await seed(page, [pin('GitHub', 0, 'github.com'), pin('Docs', 1, 'docs.example')], [
    { url: 'http://www.github.com/private?q=secret#fragment', name: 'Duplicate', lastVisited: now, count: 3 },
    { url: 'https://older.example/path', name: 'Older', lastVisited: now - 1000, count: 1 },
    { url: 'https://newer.example/path', name: 'Newer', lastVisited: now - 100, count: 1 },
    { url: 'javascript:alert(1)', name: 'Invalid', lastVisited: now, count: 1 },
  ])
  await page.addInitScript(otherKey => localStorage.setItem(otherKey, JSON.stringify({ version: 1, pinned: [{ id: 'foreign', name: 'Foreign', url: 'https://foreign.example/', order: 0 }], recent: [] })), otherKey)
  await load(page)
  await expect(tiles(page).getByRole('link')).toHaveText(['GitHub', 'Docs'])
  expect(await page.evaluate(otherKey => JSON.parse(localStorage.getItem(otherKey)!).pinned[0].name, otherKey)).toBe('Foreign')
  await expect(page.getByRole('link', { name: 'Foreign', exact: true })).toHaveCount(0)
})

test('quick access: favicon fallback is bounded, private hostnames stay local and URL changes reset the icon', async ({ page, context }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  const privateHosts = ['localhost', '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '100.64.0.1', '192.0.2.1', '[::1]', '[fd00::1]', 'printer.local']
  await seed(page, [{ ...pin('GitHub', 0, 'github.com'), url: 'https://github.com/gofurry?private=query#fragment' }, pin('Missing', 1, 'missing.public-site.net'), ...privateHosts.map((host, index) => pin(`Private${index}`, index + 2, host))])
  // Playwright's page.route intercepts/aborts every /favicon.ico internally.
  // CDP scopes fixture interception to icon requests without that special case.
  const session = await context.newCDPSession(page), calls: string[] = []
  const image = readFileSync(new URL('../../start/src/assets/logo-mini.svg', import.meta.url)).toString('base64')
  await session.send('Fetch.enable', { patterns: [{ urlPattern: 'https://a.favicon.im/*' }, { urlPattern: '*/favicon.ico' }] })
  session.on('Fetch.requestPaused', async event => {
    const url = event.request.url; calls.push(url)
    const success = url === 'https://github.com/favicon.ico' || url.startsWith('https://a.favicon.im/changed.public-site.net?')
    await session.send('Fetch.fulfillRequest', { requestId: event.requestId, responseCode: success ? 200 : 404,
      responseHeaders: [{ name: 'Content-Type', value: success ? 'image/svg+xml' : 'text/plain' }], body: success ? image : '' })
  })
  await page.goto(path); await expect(page.locator('[data-quick-access]')).toBeVisible()
  const github = tiles(page).filter({ has: page.getByRole('link', { name: 'GitHub', exact: true }) })
  await expect(github.locator('img')).toBeVisible(); await expect(github.locator('img')).toHaveAttribute('src', 'https://github.com/favicon.ico')
  await expect(github.locator('svg')).toHaveCount(0)
  await expect(tiles(page).locator('img')).toHaveCount(1)
  expect(calls.filter(url => url.startsWith('https://a.favicon.im/'))).toEqual([
    'https://a.favicon.im/github.com?larger=true&throw-error-on-404=true',
    'https://a.favicon.im/missing.public-site.net?larger=true&throw-error-on-404=true',
  ])
  expect(new Set(calls).size).toBe(calls.length)
  await page.getByRole('button', { name: 'Quick access page 2' }).click()
  await expect(tiles(page).getByRole('link', { name: 'Private9' })).toBeVisible()
  await page.getByRole('button', { name: 'Quick access page 1' }).click()
  await expect(github.locator('img')).toBeVisible()
  await editSite(page, 'GitHub')
  const originalCalls = [...calls]
  await manager(page).getByLabel('Name', { exact: true }).fill('Renamed')
  await manager(page).getByRole('button', { name: 'Save', exact: true }).click()
  await expect(manager(page)).toHaveCount(0)
  expect(calls).toEqual(originalCalls)
  await editSite(page, 'Renamed')
  await manager(page).getByLabel('URL', { exact: true }).fill('https://changed.public-site.net/path?not=sent#fragment')
  await manager(page).getByRole('button', { name: 'Save', exact: true }).click()
  await expect(manager(page)).toHaveCount(0)
  const changed = tiles(page).filter({ has: page.getByRole('link', { name: 'Renamed', exact: true }) })
  await expect(changed.locator('img')).toBeVisible(); await expect(changed.locator('svg')).toHaveCount(0)
  await expect(changed.locator('img')).toHaveAttribute('src', 'https://a.favicon.im/changed.public-site.net?larger=true&throw-error-on-404=true')
  await expect(changed.locator('img')).toHaveAttribute('loading', 'lazy'); await expect(changed.locator('img')).toHaveAttribute('decoding', 'async'); await expect(changed.locator('img')).toHaveAttribute('referrerpolicy', 'no-referrer')
  expect(calls.filter(url => url.includes('changed.public-site.net'))).toHaveLength(1)
  expect(calls.every(url => !url.includes('private=query') && !url.includes('not=sent') && !url.includes('#fragment'))).toBe(true)
})

const prefsKey = 'gofurry.start.preferences.v1'
const area = (page: Page) => page.locator('[data-quick-access]')
const sample = (count: number) => Array.from({ length: count }, (_, i) => pin('Site' + i, i))

async function workspace(page: Page, prefs: object, count = 24, widgets: object = {}) {
  await page.addInitScript(({ prefsKey, key, prefs, sites, widgets }) => {
    if (localStorage.getItem(key)) return
    localStorage.setItem('gofurry.cookieNotice', 'seen')
    localStorage.setItem(prefsKey, JSON.stringify({ quickAccess: true, ...prefs }))
    localStorage.setItem('gf-widget-rails:INTL', JSON.stringify({ version: 2, widgets: ['tools', 'ai-hub'], layout: 'dock', ...widgets }))
    localStorage.setItem(key, JSON.stringify({ version: 1, pinned: sites.reverse(), recent: [{ name: 'Ignore', url: 'https://ignore.example/', lastVisited: Date.now(), count: 2 }] }))
  }, { prefsKey, key, prefs, sites: sample(count), widgets })
  await load(page)
}

test('ordered v1 sites survive the new cap; management remains available and adds resume below 24', async ({ page }) => {
  await workspace(page, { showAdd: true }, 25)
  const order = sample(25).map(s => s.id)
  const expected = { version: 4, launcherOrder: order, desktopIds: order, folders: [], sites: sample(25).map(({ id, name, url }) => ({ id, name, url })) }
  await expect.poll(() => stored(page)).toEqual(expected)
  await page.reload()
  await expect(area(page)).toBeVisible()
  expect(await stored(page)).toEqual(expected)
  await tiles(page).first().getByRole('link').press('End')
  await expect(tiles(page).last()).toHaveText('Site24')
  await expect(page.locator('[data-quick-manage]')).toHaveCount(0)
  await page.locator('[data-start-settings]').click()
  await page.getByRole('tab', { name: 'Quick access' }).click()
  await page.getByRole('button', { name: 'Manage quick access' }).click()
  const list = manager(page)
  await expect(list).toContainText('25 / 24')
  await expect(list.locator('[data-quick-id]')).toHaveCount(25)
  const action = (name: string) => list.getByRole('button', { name, exact: true })
  const menu = async (site: string, name: string) => {
    await action(site).click()
    await page.getByRole('menuitem', { name, exact: true }).click()
  }
  await menu('Site24', 'Move earlier')
  expect((await stored(page)).launcherOrder[23]).toBe('site-24')
  await menu('Site24', 'Edit')
  await list.locator('[name=site-name]').fill('Updated')
  await action('Save').click()
  await menu('Updated', 'Delete')
  await action('Delete').click()
  await expect(list).toContainText('24 / 24')
  await expect(action('Site limit reached (24)')).toBeDisabled()
  await menu('Site23', 'Delete')
  await action('Delete').click()
  await action('Add site').click()
  await list.locator('[name=site-name]').fill('Extra')
  await list.locator('[name=site-url]').fill('www.site1.example/another')
  await expect(action('Save')).toBeDisabled()
  await list.locator('[name=site-url]').fill('extra.example')
  await list.getByRole('switch').click()
  await action('Save').click()
  await expect(list).toContainText('24 / 24')
  await close(page)
  await expect(tiles(page).last()).toHaveText('Extra')
  await expect(page.locator('[data-quick-manage]')).toHaveCount(0)
})

test('wheel bursts, buttons, keyboard and resize keep every site reachable without tracking visits', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await workspace(page, { quickPosition: 'bottom-center', showNames: false })
  const before = await area(page).boundingBox()
  const wheel = (deltaX: number, deltaY: number) => area(page).evaluate((node, delta) => {
    const dispatch = () => node.dispatchEvent(new WheelEvent('wheel', { ...delta, bubbles: true, cancelable: true }))
    return [dispatch(), dispatch(), dispatch()]
  }, { deltaX, deltaY })
  expect(await wheel(0, -80)).toEqual([true, true, true])
  await page.waitForTimeout(180)
  expect(await wheel(0, 80)).toEqual([false, false, false])
  const links = area(page).getByRole('link')
  await expect(links.first()).toHaveAccessibleName('Site8')
  await expect(links.first()).toHaveText('')
  await links.first().hover()
  await expect(page.getByRole('tooltip')).toHaveText('Site8')
  await wheel(100, 0)
  await expect(links.last()).toHaveAccessibleName('Site23')
  expect(await area(page).boundingBox()).toEqual(before)
  await page.getByRole('button', { name: 'Quick access page 2' }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(links).toHaveCount(4)
  await expect(links.first()).toHaveAccessibleName('Site8')
  await links.first().press('Home')
  const names: string[] = []
  for (let i = 0; i < 6; i++) {
    await expect(links.first()).toHaveAccessibleName('Site' + i * 4)
    names.push(...await links.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')!)))
    await links.first().press('ArrowRight')
  }
  expect(names).toEqual(sample(24).map(site => site.name))
  const original = await stored(page)
  await page.context().route('https://site23.example/**', route => route.fulfill({ body: 'Example' }))
  const [opened] = await Promise.all([page.waitForEvent('popup'), links.last().click()])
  await opened.close()
  expect(await stored(page)).toEqual(original)
})

test('position grid, sizing and reserved static widget space survive layout changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await workspace(page, { searchPosition: 'center', searchWidth: 720, quickLines: 3 }, 24, { autoHide: true })
  await page.locator('[data-start-settings]').click()
  await page.getByRole('tab', { name: 'Quick access' }).click()
  const choices = page.getByRole('radiogroup', { name: 'Quick access position' }).getByRole('radio')
  await expect(choices).toHaveCount(10)
  for (let i = 0; i < 10; i++) {
    await choices.nth(i).click()
    await expect(choices.nth(i)).toBeChecked()
    const site = (await area(page).boundingBox())!
    expect(site.y).toBeGreaterThanOrEqual(72)
    expect(site.y + site.height).toBeLessThanOrEqual(812)
    if ([0, 5, 8].includes(i)) expect(site.y).toBeGreaterThanOrEqual(474)
    if (i === 2) expect(site.y + site.height).toBeLessThanOrEqual(426)
    if ([1, 4, 7].includes(i)) expect(site.x + site.width).toBeLessThanOrEqual(360)
    if ([3, 6, 9].includes(i)) expect(site.x).toBeGreaterThanOrEqual(1080)
  }
  await choices.nth(9).press('ArrowLeft')
  await expect(choices.nth(8)).toBeChecked()
  await closeSettings(page)
  const before = await area(page).boundingBox()
  await page.mouse.move(720, 890)
  await expect(page.locator('[data-start-widgets]')).not.toHaveAttribute('data-folded', 'true')
  await page.mouse.move(701, 840)
  await page.waitForTimeout(300)
  expect(await area(page).boundingBox()).toEqual(before)
  await page.reload()
  await expect(area(page)).toBeVisible()
  expect(await area(page).boundingBox()).toEqual(before)
})

test('touch can swipe sites in both directions, wake search and rotate without losing the page', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await workspace(page, { searchMode: 'typing', quickPosition: 'center' })
  const session = await context.newCDPSession(page)
  const swipe = async (from: number, to: number) => {
    const y = (await area(page).boundingBox())!.y + 25
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: to, y }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await swipe(257, 91)
  await expect(tiles(page).first()).toHaveText('Site4')
  await swipe(91, 257)
  await expect(tiles(page).first()).toHaveText('Site0')
  await swipe(257, 91)
  await page.locator('[data-wake-search]').tap()
  await expect(page.locator('input[name=q]')).toBeFocused()
  await page.touchscreen.tap(12, 400)
  await expect(page.locator('input[name=q]')).toBeHidden()
  await page.setViewportSize({ width: 640, height: 360 })
  await expect(tiles(page).first()).toHaveText('Site4')
  await expect.poll(async () => (await area(page).boundingBox())!.y).toBeLessThan(180)
  await context.close()
})

for (const [layout, quickPosition] of [['sidebar', 'middle-left'], ['floating', 'bottom-right']]) {
  test('shortcuts clear the resting ' + layout + ' and remain clickable beside XL search', async ({ page }) => {
    await workspace(page, { quickPosition, quickLines: 3, quickSize: 56, searchWidth: 720, searchHeight: 64, searchPosition: 'center' },
      24, { layout, sidebarPosition: 'left', floatingPosition: 'bottom-right' })
    for (const [width, height] of [[1920, 1080], [1440, 900], [960, 600], [390, 844], [360, 640], [844, 390]]) {
      await page.setViewportSize({ width, height })
      await expect.poll(() => area(page).evaluate(node => {
        const rect = node.getBoundingClientRect()
        const hits = (query: string) => {
          const box = document.querySelector(query)!.getBoundingClientRect()
          return box.left < rect.right && box.right > rect.left && box.top < rect.bottom && box.bottom > rect.top
        }
        return rect.right <= innerWidth && rect.left >= 0 && rect.top >= 60 && rect.bottom <= innerHeight &&
          node.scrollHeight <= node.clientHeight && !hits('form[role=search]') && !hits('[data-widget-plate]') &&
          Array.from(node.querySelectorAll('a')).every(link => {
            const box = link.getBoundingClientRect()
            return link.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
          })
      })).toBe(true)
    }
  })
}

test('hidden search releases the middle; last-page deletion clamps and the optional add tile occurs once', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await workspace(page, { searchMode: 'hidden', quickPosition: 'center' }, 9)
  const before = (await area(page).boundingBox())!
  expect(before.y + before.height / 2).toBe(450)
  await page.getByRole('button', { name: 'Quick access page 2' }).click()
  await expect(page.locator('[data-quick-manage]')).toHaveCount(0)
  await tiles(page).last().getByRole('link').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Remove from desktop' }).click()
  await expect(tiles(page)).toHaveCount(8)
  await expect(area(page).getByRole('button', { name: /Quick access page/ })).toHaveCount(0)
  await page.locator('[data-start-settings]').click()
  await page.getByRole('tab', { name: 'Quick access' }).click()
  await page.getByRole('switch', { name: 'Show add button' }).click()
  await closeSettings(page)
  await expect(page.locator('[data-quick-manage]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Quick access page 2' }).click()
  await expect(page.locator('[data-quick-manage]')).toBeVisible()
  expect(await area(page).boundingBox()).toEqual(before)
})
