import { test, expect, type Page } from '@playwright/test'
import { sampleMotion } from './motion'

const preferences = 'gofurry.start.preferences.v1'
const origin = 'http://127.0.0.1:17320'
const englishPath = '/start'
const chinesePath = '/zh/start'
const input = (page: Page) => page.locator('input[name="q"]')
async function english(page: Page) { await page.goto(englishPath); await page.waitForLoadState('networkidle') }
async function settings(page: Page) { await page.locator('[data-start-settings]').click(); await expect(page.locator('[data-start-preferences]')).toHaveCSS('opacity', '1') }

test.use({ viewport: { width: 1440, height: 900 } })

test('start color theme follows its own preference and restores saved preferences on mount', async ({ page, browser, context, baseURL }) => {
  await page.addInitScript(key => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
      colorTheme: 'invalid', startMaterial: 'transparent', themePreference: 'dark',
    }))
  }, preferences)
  await page.goto(englishPath)
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-start-color-theme', 'original')
  await settings(page)
  await page.getByRole('tab', { name: 'Materials' }).click()
  const colors = page.getByRole('radiogroup', { name: 'Color Theme' })
  await colors.getByRole('radio', { name: 'Original' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(colors.getByRole('radio', { name: 'Amber' })).toBeChecked()
  await colors.getByRole('radio', { name: 'Lagoon' }).click()
  await expect(html).toHaveAttribute('data-start-color-theme', 'lagoon')
  await expect(html).toHaveAttribute('data-theme-preference', 'dark')
  await expect(html).toHaveAttribute('data-start-material', 'transparent')

  const persisted = await context.storageState()
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).colorTheme, preferences)).toBe('lagoon')
  await page.getByRole('tab', { name: 'General' }).click()
  await page.getByRole('radio', { name: '简体中文' }).click()
  await expect(page).toHaveURL('/start/')
  await page.getByRole('tab', { name: '材质' }).click()
  const localized = page.getByRole('radiogroup', { name: '配色主题' })
  await expect(localized.getByRole('radio')).toHaveText(['原色', '琥珀', '冰川', '暮色', '玫瑰', '海湾', '岩灰', '沙丘', '陶土', '靛蓝', '松林', '可可'])
  await expect(localized.getByRole('radio', { name: '海湾' })).toBeChecked()
  const restored = await browser.newContext({ storageState: persisted, baseURL })
  try {
    const ssr = await restored.newPage()
    await ssr.goto(englishPath)
    await expect(ssr.locator('html')).toHaveCSS('background-color', 'rgb(23, 41, 39)')
    await ssr.goto('/sites')
    await expect(ssr.locator('html')).not.toHaveAttribute('data-start-color-theme')
  } finally {
    await restored.close()
  }
})

test('start material: Solid restores saved preferences on mount and reaches floating panels', async ({ page, browser, context, baseURL }) => {
  await page.goto(englishPath)
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ startMaterial: 'solid', colorTheme: 'pine' })), preferences)
  const ssr = await browser.newContext({ colorScheme: 'dark', storageState: await context.storageState(), baseURL })
  try {
    const start = await ssr.newPage()
    await start.goto(englishPath)
    await expect(start.locator('html')).toHaveAttribute('data-start-material', 'solid')
    await expect(start.getByRole('search')).toHaveCSS('backdrop-filter', 'none')
    await expect(start.getByRole('search')).toHaveCSS('color', 'rgb(235, 246, 233)')
  } finally {
    await ssr.close()
  }

  await page.goto(englishPath)
  await settings(page)
  await page.getByRole('tab', { name: 'Materials' }).click()
  await expect(page.getByRole('radio', { name: 'Solid', exact: true })).toBeChecked()
  await page.getByRole('radio', { name: 'Liquid Glass' }).click()
  await expect(page.locator('form [data-start-liquid="search"]')).toHaveCount(1)
  await page.getByRole('radio', { name: 'Solid', exact: true }).click()
  await expect(page.locator('[data-start-liquid], [style*="--hyalite:"]')).toHaveCount(0)

  const panel = page.locator('[data-start-preferences]')
  await expect(panel).toHaveCSS('backdrop-filter', 'none')
  expect(await panel.evaluate(node => {
    const paint = document.createElement('canvas').getContext('2d')!
    const style = getComputedStyle(node)
    paint.fillStyle = style.backgroundColor
    paint.fillRect(0, 0, 1, 1)
    return { alpha: paint.getImageData(0, 0, 1, 1).data[3], material: style.getPropertyValue('--start-backdrop-filter').trim() }
  })).toEqual({ alpha: 255, material: 'none' })
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).startMaterial, preferences)).toBe('solid')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-start-material', 'solid')
  await page.goto('/sites')
  await expect(page.locator('html')).not.toHaveAttribute('data-start-material')
})

for (const { locale, path, width, colorScheme, query } of [
  { locale: 'zh', path: chinesePath, width: 1280, colorScheme: 'light', query: '狐狸 绘画' },
  { locale: 'en', path: englishPath, width: 375, colorScheme: 'dark', query: 'fox art' },
] as const) {
  test(`start: silent empty search in ${locale} at ${width}px`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 720 })
    await page.emulateMedia({ colorScheme, reducedMotion: width === 375 ? 'reduce' : 'no-preference' })
    await context.route('https://www.bing.com/search?**', route => route.fulfill({ body: 'Search destination' }))
    await page.route('**/api/v1/start/search/suggestions?*', route => route.fulfill({
      headers: { 'X-GoFurry-Content-Mode': 'SFW' },
      json: { suggestions: [] },
    }))
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (message.type() === 'error' && /hydrat|react error #(418|423)/i.test(message.text())) errors.push(message.text())
    })
    await page.goto(path, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready.then(() => true))
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme)

    const form = page.getByRole('search'), field = input(page)
    const status = page.locator('[data-start-search]').getByRole('status')
    const button = form.locator('button[type="submit"]')
    const platforms = width === 375 ? page.locator('[data-mobile-platform-trigger]') : page.locator('[data-desktop-platforms]')
    const initialForm = await form.boundingBox()
    const initialPlatforms = await platforms.boundingBox()
    await expect(form).toHaveAttribute('novalidate')
    await field.evaluate(element => {
      element.addEventListener('invalid', () => { element.dataset.invalid = 'true' })
    })
    await field.press('Enter')
    await button.click()
    await field.fill(' \u3000 ')
    await field.press('Enter')
    await expect(field).toBeFocused()
    await expect(field).not.toHaveAttribute('data-invalid')
    await expect(field).not.toHaveAttribute('aria-invalid')
    await expect(status).toHaveCount(0)
    expect(await form.boundingBox()).toEqual(initialForm)
    expect(await platforms.boundingBox()).toEqual(initialPlatforms)
    expect(context.pages()).toHaveLength(1)

    await field.fill(`  ${query}  `)
    const [destination] = await Promise.all([context.waitForEvent('page'), field.press('Enter')])
    await expect(destination).toHaveURL(/^https:\/\/www\.bing\.com\/search\?/)
    expect(new URL(destination.url()).searchParams.get('q')).toBe(query)
    expect(errors).toEqual([])
  })
}

test('start: search without JavaScript rejects blanks and submits the native GET form', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL })
  const requests: string[] = []
  try {
    await context.route('https://www.bing.com/search?**', route => {
      requests.push(route.request().method())
      return route.fulfill({ body: 'Search destination' })
    })
    const page = await context.newPage()
    await page.goto(englishPath)
    const form = page.getByRole('search'), field = input(page)
    await expect(form).not.toHaveAttribute('novalidate')
    await expect(field).toHaveAttribute('required')
    await field.press('Enter')
    await expect(field).toBeFocused()
    expect(await field.evaluate((element: HTMLInputElement) => element.validity.valueMissing)).toBe(true)
    await field.fill(' \u3000 ')
    await form.locator('button[type="submit"]').click()
    expect(await field.evaluate((element: HTMLInputElement) => element.validity.patternMismatch)).toBe(true)
    expect(context.pages()).toHaveLength(1)
    expect(requests).toEqual([])
    await expect(page.locator('[data-start-search]').getByRole('status')).toBeEmpty()

    await field.fill('fox art')
    const [destination] = await Promise.all([context.waitForEvent('page'), field.press('Enter')])
    await expect(destination).toHaveURL(/^https:\/\/www\.bing\.com\/search\?/)
    expect([...new URL(destination.url()).searchParams]).toEqual([['q', 'fox art']])
    expect(requests).toEqual(['GET'])
  } finally {
    await context.close()
  }
})

test('start: one public document, old links preserve the query and explicit language wins', async ({ page, request }) => {
  for (const path of ['/start', '/zh/start', '/zh/start/', '/en/start', '/start/index.html']) {
    const result = await request.get(path + '?mode=a%20b&mode=c', { maxRedirects: 0 })
    expect(result.status()).toBe(308)
    expect(result.headers().location).toBe('/start/?mode=a%20b&mode=c')
  }
  await page.context().addCookies([{ name: 'gf-locale', value: 'en', url: origin }])
  await page.route('**/api/v1/me', route => route.fulfill({ json: { authenticated: false } }))
  const response = await page.goto('/zh/start?x=1#top')
  expect(response!.status()).toBe(200)
  expect(response!.headers()['x-robots-tag']).toBeUndefined()
  await expect(page).toHaveURL('/start/?x=1#top')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
  await expect(page.locator('html')).not.toHaveAttribute('data-content-mode')
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', origin + '/start/')
  await expect(page.locator('[hreflang]')).toHaveCount(0)
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow, max-image-preview:large')
  await expect(page).toHaveTitle('GoFurry Start')
  await expect(page.locator('[data-start-actions] > *')).toHaveCount(4)
  await expect(page.locator('[data-start-logo]')).toHaveCSS('background-color', 'rgb(215, 220, 226)')
  await expect(page.locator('[data-start-filing]')).toHaveCount(0)
  await expect(page.getByRole('search')).toHaveAttribute('action', 'https://www.bing.com/search')
  await settings(page)
  await page.getByRole('radio', { name: 'English' }).click()
  await page.goto(chinesePath)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page).toHaveTitle('GoFurry Start')
})

test('start: system theme follows the browser on load and stays synchronized', async ({ browser, page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    const context = await browser.newContext({ colorScheme })
    const ssr = await context.newPage(); await ssr.goto('/start')
    await expect(ssr.locator('html')).toHaveAttribute('data-theme-preference', 'system')
    await expect(ssr.locator('html')).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgb(29, 31, 34)' : 'rgb(242, 227, 208)')
    await expect(ssr.getByRole('search')).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgba(25, 30, 38, 0.36)' : 'rgba(250, 251, 253, 0.4)')
    await context.close()
  }
  // This suite starts the production Web without a Go API. Provide the neutral
  // guest and weather responses and use the real local no-wallpaper preference.
  await page.route('**/api/v1/me', route => route.fulfill({ json: { authenticated: false } }))
  await page.route('**/api/v1/start/weather?*', route => route.fulfill({
    headers: { 'X-GoFurry-Content-Mode': 'SFW' },
    json: { state: 'unavailable', location: null, weather: null },
  }))
  await page.addInitScript(() => {
    localStorage.setItem('gofurry.start.wallpaper.v1', JSON.stringify({ version: 1, source: 'official', mode: 'off' }))
  })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message)); page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  await page.emulateMedia({ colorScheme: 'dark' }); await english(page)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' }); await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await settings(page); await page.getByRole('radio', { name: 'Dark', exact: true }).click()
  await expect(page.locator('html')).not.toHaveAttribute('data-gf-theme-reveal')
  await page.emulateMedia({ colorScheme: 'light' }); await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-theme-preference', 'dark')
  await settings(page); await page.getByRole('radio', { name: 'System', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme-preference', 'system')
  await expect(page.locator('html')).not.toHaveAttribute('data-gf-theme-reveal')
  await page.emulateMedia({ colorScheme: 'dark' }); await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(errors).toEqual([])
})

test('start: settings trap focus, retain their shell across language changes and fully animate out', async ({ page }) => {
  await english(page); const shell = await page.locator('[data-start-page]').elementHandle()
  await settings(page)
  const dialog = page.locator('[data-start-preferences]')
  await expect(dialog).toHaveCSS('border-top-width', '0px'); await expect(dialog).toHaveCSS('box-shadow', 'none')
  await expect(dialog).toHaveCSS('transition-duration', '0s') // Motion owns opacity/transform.
  await expect(dialog.getByRole('button', { name: 'Close settings' })).toBeFocused()
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    // Base UI's boundary guards return focus to the dialog on the next frame.
    const inside = await dialog.evaluate(async el => {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
      return el.contains(document.activeElement)
    })
    expect(inside).toBe(true)
  }
  await expect(dialog.getByRole('link', { name: /GitHub/ })).toHaveAttribute('href', 'https://github.com/librecosta/gofurry')
  await expect(dialog.getByRole('radiogroup', { name: 'External search preview' })).toHaveCount(0)
  await expect(dialog.getByRole('switch', { name: 'External link warnings' })).toHaveCount(0)
  await dialog.getByRole('radio', { name: '简体中文', exact: true }).click()
  await expect(page).toHaveURL('/start/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('radiogroup', { name: '外部搜索预览' })).toHaveCount(0)
  expect(await page.locator('[data-start-page]').evaluate((el, first) => el === first, shell)).toBe(true)
  await dialog.getByRole('radio', { name: 'English', exact: true }).click(); await expect(page).toHaveURL('/start/')
  await page.keyboard.press('Escape'); await expect(dialog).toHaveAttribute('data-ending-style')
  const exit = await sampleMotion(dialog)
  expect(exit.some(frame => frame.opacity > 0 && frame.opacity < 1)).toBe(true)
  expect(exit.at(-1)!.t).toBeGreaterThan(250); await expect(dialog).toHaveCount(0)
  await expect(page.locator('[data-start-settings]')).toBeFocused()
  await settings(page); await page.mouse.click(4, 4); await expect(dialog).toHaveCount(0)
  await page.reload(); await settings(page)
  await expect(dialog.getByRole('radio', { name: 'NSFW', exact: true })).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'reduce' }); await expect(dialog).toHaveCSS('transition-duration', '0s')
  await dialog.getByRole('button', { name: 'Close settings' }).click(); await expect(dialog).toHaveCount(0)
})

test('start: settings feedback follows deployment and copies contact details in both languages', async ({ page, context }) => {
  const address = 'contact@librecosta.com'
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await context.route('https://t.me/GoFurryOfficial', route => route.fulfill({ body: 'Telegram destination' }))
  await page.emulateMedia({ colorScheme: 'light' })
  await english(page)
  await settings(page)
  const dialog = page.locator('[data-start-preferences]')
  await dialog.getByRole('tab', { name: 'Feedback' }).click()
  const panel = dialog.getByRole('tabpanel')
  const qq = panel.getByRole('button', { name: /Copy QQ Group number/ })
  const email = panel.getByRole('button', { name: `Copy email address ${address}` })
  const statuses = panel.getByRole('status')
  await expect(qq).toContainText('QQ Group')
  await qq.press('Enter')
  await expect(statuses).toHaveText(['Copied', ''])
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('1074661551')
  await expect(email).toContainText(address)
  await email.click()
  await expect(statuses).toHaveText(['Copied', 'Copied'])
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address)
  await expect(page).toHaveURL('/start/')
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error('Permission denied') }
  })
  await email.click()
  await expect(statuses).toHaveText(['Copied', 'Could not copy'])
  await page.evaluate(() => Reflect.deleteProperty(navigator.clipboard, 'writeText'))
  const telegram = panel.getByRole('link', { name: /Telegram Channel/ })
  {
    await expect(telegram).toHaveAttribute('href', 'https://t.me/GoFurryOfficial')
    await expect(telegram).toHaveAttribute('rel', 'noopener noreferrer')
    const [opened] = await Promise.all([page.waitForEvent('popup'), telegram.click()])
    await expect(opened).toHaveURL('https://t.me/GoFurryOfficial')
    await opened.close()
  }

  await dialog.getByRole('tab', { name: 'General' }).click()
  await dialog.getByRole('radio', { name: '简体中文', exact: true }).click()
  await expect(page).toHaveURL('/start/')
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 375, height: 260 })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  const basicBounds = (await dialog.boundingBox())!
  expect(basicBounds.y).toBeGreaterThanOrEqual(15)
  expect(basicBounds.y + basicBounds.height).toBeLessThanOrEqual(245)
  const footer = dialog.locator('footer')
  await footer.getByRole('link').focus()
  const viewport = dialog.locator('[data-settings-viewport]')
  await expect.poll(() => viewport.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  expect(await viewport.evaluate(el => el.getBoundingClientRect().width - el.clientWidth)).toBe(0)
  await expect(dialog.locator('[data-settings-scrollbar]')).toBeVisible()
  await dialog.getByRole('tab', { name: '反馈' }).click()
  await expect(panel.getByRole('button', { name: /复制 QQ 交流群群号/ })).toContainText('QQ 交流群')
  await expect(panel.getByRole('link', { name: /Telegram 频道/ })).toHaveCount(1)
  const chineseEmail = panel.getByRole('button', { name: `复制邮箱地址 ${address}` })
  await expect(chineseEmail).toContainText('官方邮箱')
  await page.evaluate(() => navigator.clipboard.writeText(''))
  await chineseEmail.press('Enter')
  await expect(statuses.filter({ hasText: '已复制' })).toHaveCount(1)
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address)
  const mobileBounds = (await dialog.boundingBox())!
  expect(mobileBounds.y).toBeGreaterThanOrEqual(15)
  expect(mobileBounds.y + mobileBounds.height).toBeLessThanOrEqual(245)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-start-settings]')).toBeFocused()
})

test('start: settings segments slide, retain flat theme-aware surfaces and preserve preferences', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' }); await english(page); await settings(page)
  const dialog = page.locator('[data-start-preferences]'), track = dialog.getByRole('radiogroup', { name: 'Appearance', exact: true }), selection = dialog.locator('[data-settings-selection="appearance"]')
  await expect(track.getByRole('radio', { name: 'System', exact: true })).toBeChecked()
  const lightSurface = await track.evaluate(el => getComputedStyle(el).backgroundColor)
  await expect(track).toHaveCSS('border-radius', '10px'); await expect(selection).toHaveCSS('border-radius', '8px'); await expect(selection).toHaveCSS('box-shadow', 'none')
  const selectionStart = (await selection.boundingBox())!.x
  await track.getByRole('radio', { name: 'Dark', exact: true }).click()
  const progress = await sampleMotion(selection)
  expect(progress.some(frame => frame.x > selectionStart + 0.1 && frame.x < progress.at(-1)!.x - 0.1)).toBe(true)
  await expect(page.locator('html')).not.toHaveAttribute('data-gf-theme-reveal'); expect(await track.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(lightSurface)
  await expect(page.locator('html')).not.toHaveAttribute('data-content-mode')
  await page.reload(); await settings(page); await expect(track.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked()
  await expect(dialog.getByRole('radio', { name: 'NSFW', exact: true })).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'reduce' }); await expect(selection).toHaveCSS('transition-duration', '0s')
  await track.getByRole('radio', { name: 'Light', exact: true }).hover(); await expect(track.getByRole('radio', { name: 'Light', exact: true })).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await track.getByRole('radio', { name: 'Dark', exact: true }).focus(); await page.keyboard.press('ArrowLeft')
  await expect(track.getByRole('radio', { name: 'Light', exact: true })).toBeFocused(); await expect(track.getByRole('radio', { name: 'Light', exact: true })).toHaveCSS('outline-style', 'solid')
})

test('start: logo navigation has stable placement and opens localized main-site documents', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 }); await english(page)
  await page.evaluate(() => {
    const samples: { x: number; y: number; w: number; h: number; opacity: number }[] = []
    ;(window as unknown as { navigationFrames: typeof samples }).navigationFrames = samples
    document.addEventListener('pointerdown', () => { let count = 0; const sample = () => { const el = document.querySelector('[data-start-brand]'); if (el) { const r = el.getBoundingClientRect(), parent = getComputedStyle(el.parentElement!); samples.push({ x: r.x, y: r.y, w: r.width, h: r.height, opacity: Number(getComputedStyle(el).opacity) * Number(parent.opacity) }) } if (count++ < 40) requestAnimationFrame(sample) }; requestAnimationFrame(sample) }, { once: true })
  })
  const trigger = page.getByRole('button', { name: 'GoFurry brand', exact: true }), popup = page.locator('[data-start-brand]')
  await trigger.click(); await expect(popup).toHaveCSS('opacity', '1')
  const sites = popup.getByRole('link', { name: 'Sites', exact: true })
  const sitesPath = '/sites'
  await expect(sites).toHaveAttribute('href', sitesPath)
  await expect(sites).not.toHaveAttribute('aria-disabled')
  const games = popup.getByRole('link', { name: 'Games', exact: true })
  await expect(games).toHaveAttribute('href', '/games')
  await expect(games).not.toHaveAttribute('aria-disabled')
  await expect(popup.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', '/')
  const final = (await popup.boundingBox())!, samples = await page.evaluate(() => (window as unknown as { navigationFrames: { x: number; y: number; w: number; h: number; opacity: number }[] }).navigationFrames)
  const visible = samples.filter(s => s.opacity > 0.01)
  expect(visible.length).toBeGreaterThan(5)
  for (const frame of visible) { expect(frame.x).toBeCloseTo(final.x, 0); expect(frame.w).toBe(final.width); expect(frame.h).toBeCloseTo(final.height, 0); expect(Math.abs(frame.y - final.y)).toBeLessThanOrEqual(4.1) }
  await page.keyboard.press('Escape'); await expect(popup).toHaveCount(0); await expect(trigger).toBeFocused()
  await trigger.press('Enter'); await expect(popup).toHaveCSS('opacity', '1')
  await page.mouse.click(370, 600); await expect(popup).toHaveCount(0); await expect(trigger).toBeFocused()
  await trigger.press('Enter'); await sites.focus()
  const documentResponse = page.waitForResponse(response => response.request().isNavigationRequest() && new URL(response.url()).pathname === sitesPath)
  await sites.press('Enter')
  expect((await documentResponse).headers()['content-security-policy']).toContain("media-src 'self' blob:")
  await expect(page).toHaveURL(sitesPath)
  await expect(popup).toHaveCount(0)
})

test('start: custom clear cancels suggestions, preserves focus and never submits', async ({ page }) => {
  let calls = 0
  await page.route('**/api/v1/start/search/suggestions?*', route => { calls++; return route.fulfill({ headers: { 'X-GoFurry-Content-Mode': 'SFW' }, json: { suggestions: ['golang tutorial'] } }) })
  await english(page); await input(page).fill('golang')
  await expect(page.locator('[data-search-panel][data-open="true"]')).toHaveCSS('opacity', '1')
  const clear = page.getByRole('button', { name: 'Clear search', exact: true }), submit = page.getByRole('button', { name: 'Search (new tab)', exact: true })
  const a = (await clear.boundingBox())!, b = (await submit.boundingBox())!; expect(a.x + a.width).toBeLessThan(b.x)
  await input(page).press('Tab'); await expect(clear).toBeFocused(); await clear.press('Enter')
  await expect(input(page)).toHaveValue(''); await expect(input(page)).toBeFocused(); await expect(clear).toHaveCount(0)
  await expect(page.getByRole('listbox')).toHaveCount(0); expect(page.context().pages()).toHaveLength(1)
  const before = calls; await page.waitForTimeout(700); expect(calls).toBe(before)
  await input(page).fill('next'); await clear.click(); await expect(input(page)).toBeFocused(); await expect(input(page)).toHaveValue('')
})

test('start: the form keeps its vertical anchor and the platform row stays below it', async ({ page }) => {
  await english(page)
  for (const path of [englishPath, chinesePath]) {
    await page.goto(path); await page.waitForLoadState('networkidle')
    for (const [width, height, expectedTop] of [[320, 667, 161], [375, 667, 161], [390, 844, 209], [768, 667, 168], [960, 960, 247], [1440, 900, 231]]) {
      await page.setViewportSize({ width, height })
      const form = (await page.getByRole('search').boundingBox())!
      expect(Math.abs(form.y - expectedTop)).toBeLessThan(1)
      expect(form.width).toBe(Math.min(500, width - 32))
      expect(form.height).toBe(48)
      const row = page.locator('[data-desktop-platforms]')
      if (width >= 768) expect((await row.boundingBox())!.y).toBeGreaterThanOrEqual(form.y + form.height)
      else await expect(page.locator('[data-mobile-platform-trigger]')).toBeVisible()
      const dimensions = await page.evaluate(() => ({ viewport: [innerWidth, innerHeight], root: [document.documentElement.scrollWidth, document.documentElement.scrollHeight], body: [document.body.scrollWidth, document.body.scrollHeight] }))
      expect(dimensions.root).toEqual(dimensions.viewport); expect(dimensions.body).toEqual(dimensions.viewport)
      for (const element of await page.locator('[data-start-actions] > :not([data-start-homepage])').all()) await expect(element).toBeVisible()
    }
  }
})

test('start: public chrome retains settings and a direct guest sign-in entry', async ({ page }) => {
  await page.route('**/api/v1/me', route => route.fulfill({ json: { authenticated: false } }))
  await english(page)
  await expect(page.getByRole('button', { name: 'User menu' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  const settings = page.locator('[data-start-settings]')
  await settings.click()
  await expect(page.locator('[data-start-preferences]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-start-preferences]')).toHaveCount(0)
  await expect(settings).toBeFocused()
})

test.describe('start: popup keyboard and pointer focus', () => {
  test.use({ deviceScaleFactor: 1.25 })

  test('pointer opening never focuses Home; keyboard entry retains a visible focus indicator', async ({ page }) => {
    await page.goto(chinesePath); await page.waitForLoadState('networkidle')
    const trigger=page.locator('[data-start-logo]').locator('..'),popup=page.locator('[data-start-brand]'),home=popup.locator('nav > :first-child')
    for(const colorScheme of ['light','dark'] as const){
      await page.emulateMedia({colorScheme})
      for(const fromInput of [false,true]){
        if(fromInput)await input(page).click()
        await trigger.click();await expect(popup).toBeFocused();await expect(home).not.toBeFocused()
        const frames=await home.evaluate(el=>new Promise<string[]>(resolve=>{
          const frames:string[]=[],start=performance.now()
          const sample=()=>{frames.push(getComputedStyle(el).outlineStyle);if(performance.now()-start>=480)resolve(frames);else requestAnimationFrame(sample)};sample()
        }))
        expect(new Set(frames)).toEqual(new Set(['none']))
        await page.keyboard.press('Tab');await expect(home).toBeFocused();await expect(home).toHaveCSS('outline-style','solid')
        await page.keyboard.press('Escape');await expect(popup).toHaveCount(0);await expect(trigger).toBeFocused()
      }
      await trigger.press('Enter');await expect(home).toBeFocused();await expect(home).toHaveCSS('outline-style','solid')
      await page.keyboard.press('Escape');await expect(popup).toHaveCount(0);await expect(trigger).toBeFocused()
      await trigger.click();await expect(popup).toBeFocused()
      await page.mouse.click(900,800);await expect(popup).toHaveCount(0)
    }
  })

})

test('production Start authorizes its bootstrap and caches only hashed resources long-term', async ({ page, request }) => {
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({ searchMode: 'typing' })), preferences)
  let resume!: () => void
  const gate = new Promise<void>(resolve => { resume = resolve })
  await page.route('**/start/assets/index-*.js', async route => { await gate; await route.continue() })
  const document = (await page.goto('/start/', { waitUntil: 'commit' }))!
  expect(document.headers()['cache-control']).toBe('private, no-store')
  expect(document.headers().vary).toMatch(/cookie/i)
  expect(document.headers()['content-security-policy']).toMatch(/^script-src 'self' 'sha256-/)
  await page.locator('#root').waitFor({ state: 'attached' })
  await page.keyboard.type('ready')
  await expect(page.locator('[data-start-draft]')).toHaveValue('ready')
  resume()
  await expect(input(page)).toHaveValue('ready')
  const assets = await page.locator('script[src], link[rel=stylesheet]').evaluateAll(nodes =>
    nodes.map(n => n.getAttribute('src') ?? n.getAttribute('href')!).filter(href => href.startsWith('/start/assets/')))
  expect(assets.length).toBeGreaterThanOrEqual(2)
  for (const path of assets) {
    const resource = await request.get(path)
    expect(resource.status()).toBe(200)
    expect(resource.headers()['content-type']).toContain(path.endsWith('.js') ? 'javascript' : 'text/css')
    expect(resource.headers()['cache-control']).toContain('max-age=31536000, immutable')
    const tag = resource.headers().etag
    expect(tag).toBeTruthy()
    expect((await request.get(path, { headers: { 'If-None-Match': tag } })).status()).toBe(304)
  }
  const sprite = await request.get('/start/weather/qweather-icons.svg')
  expect(sprite.status()).toBe(200)
  expect(sprite.headers()['cache-control'] ?? '').not.toContain('immutable')
  const missing = await request.get('/start/assets/removed.js')
  expect(missing.status()).toBe(404)
  expect(missing.headers()['cache-control']).toBe('no-store')
  expect((await request.get('/start/lab/ui/')).status()).toBe(404)
})
