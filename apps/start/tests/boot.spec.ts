import { expect, test, type Page } from '@playwright/test'

const key = 'gofurry.start.preferences.v1'
const field = 'input[name=q]'
const settings = '[data-start-settings]'
const preferences = '[data-start-preferences]'

async function prepare(page: Page, values: Record<string, unknown> = {}) {
  await page.route('https://**/*', route => route.abort())
  await page.route('**/api/v1/me', route => route.fulfill({ json: { authenticated: false } }))
  await page.route('**/api/v1/start/**', route => route.fulfill({ status: 503 }))
  await page.addInitScript(({ key, values }) => {
    localStorage.setItem(key, JSON.stringify({ showWeather: false, suggestions: false, ...values }))
    localStorage.setItem('gf-wallpaper:INTL', JSON.stringify({ version: 1, mode: 'off', source: 'official' }))
    localStorage.setItem('gofurry.cookieNotice', 'seen')
  }, { key, values })
}

// Hold the actual production entry, without assumptions about CPU or network speed.
async function pauseEntry(page: Page) {
  let resume!: () => void
  const gate = new Promise<void>(resolve => { resume = resolve })
  await page.route('**/assets/index-*.js', async route => { await gate; await route.continue() })
  await page.goto('./', { waitUntil: 'commit' })
  await page.locator('#root').waitFor({ state: 'attached' })
  return resume
}

test('title and saved palette precede the entry script and stay stable across languages', async ({ page }) => {
  await prepare(page, { themePreference: 'dark', colorTheme: 'pine', startMaterial: 'solid' })
  await page.emulateMedia({ colorScheme: 'light' })
  const resume = await pauseEntry(page)
  await expect(page).toHaveTitle('GoFurry Start')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-theme-preference', 'dark')
  await expect(html).toHaveAttribute('data-start-color-theme', 'pine')
  await expect(html).toHaveAttribute('data-start-material', 'solid')
  const color = await html.evaluate(node => getComputedStyle(node).backgroundColor)
  resume()
  await page.locator(settings).click()
  await expect(html).toHaveCSS('background-color', color)
  await page.getByRole('radio', { name: '简体中文' }).click()
  await expect(html).toHaveAttribute('lang', 'zh-Hans')
  await expect(page).toHaveTitle('GoFurry Start')
  await page.getByRole('radio', { name: 'English' }).click()
  await expect(html).toHaveAttribute('lang', 'en')
  await expect(page).toHaveTitle('GoFurry Start')
})

for (const kind of ['invalid', 'unavailable']) {
  test('system appearance survives ' + kind + ' storage', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.addInitScript(({ kind, key }) => {
      if (kind === 'invalid') localStorage.setItem(key, '{')
      else Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError') } })
    }, { kind, key })
    const resume = await pauseEntry(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme-preference', 'system')
    resume()
    await expect(page.locator(field)).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  })
}

test('typing and composition survive startup before the bottom clock is mounted', async ({ page, context }) => {
  await prepare(page, { searchMode: 'typing', searchPosition: 'bottom', searchLayout: 'search-clock' })
  const resume = await pauseEntry(page)
  await page.keyboard.press('Control+k')
  await expect(page.locator('[data-start-draft]')).toHaveCount(0)
  await page.keyboard.type('a1.')
  const ime = await context.newCDPSession(page)
  await ime.send('Input.imeSetComposition', { text: 'cheng', selectionStart: 5, selectionEnd: 5 })
  resume()
  await expect(page.locator('[data-search-clock]')).toBeVisible()
  await expect(page.locator('[data-start-draft]')).toBeFocused()
  await ime.send('Input.insertText', { text: '成都' })
  await expect(page.locator(field)).toHaveValue('a1.成都')
  await expect(page.locator(field)).toBeFocused()
  await expect(page.locator('[data-start-draft]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator(field)).toBeHidden()
})

test('the early field uses native paste edits and is discarded on Escape', async ({ page }) => {
  await prepare(page, { searchMode: 'typing' })
  const resume = await pauseEntry(page)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Meta+k')
  await expect(page.locator('[data-start-draft]')).toHaveCount(0)
  await page.mouse.click(80, 80)
  await page.keyboard.type('x')
  await expect(page.locator('[data-start-draft]')).toHaveValue('x')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-start-draft]')).toHaveCount(0)
  // Deliver the browser edit separately, without reading or writing the host clipboard.
  await page.locator('body').dispatchEvent('paste')
  await expect(page.locator('[data-start-draft]')).toBeFocused()
  await page.keyboard.insertText('粘贴 fox')
  resume()
  await expect(page.locator(field)).toHaveValue('粘贴 fox')
  await expect(page.locator(field)).toBeFocused()
})

for (const searchMode of ['visible', 'hidden']) {
  test(searchMode + ' search does not capture early text', async ({ page }) => {
    await prepare(page, { searchMode })
    const resume = await pauseEntry(page)
    await page.keyboard.type('fox')
    await expect(page.locator('[data-start-draft]')).toHaveCount(0)
    resume()
    await expect(page.locator(settings)).toBeVisible()
    if (searchMode === 'hidden') await expect(page.locator(field)).toHaveCount(0)
    else await expect(page.locator(field)).toHaveValue('')
  })
}

for (const resource of ['js', 'css']) test(`a failed panel ${resource} import is retryable without resetting the desktop`, async ({ page }) => {
  await prepare(page)
  const modules: string[] = []
  page.on('request', request => { if (request.resourceType() === 'script') modules.push(request.url()) })
  let offline = true
  await page.route('**/assets/settings-*.' + resource, route => offline ? route.abort() : route.continue())
  await page.goto('./')
  await page.locator(field).fill('keep me')
  expect(modules.filter(url => /\/(settings|weather-city-picker|wallpaper-library|quick-launcher|start-liquid)-/.test(url))).toEqual([])
  await page.locator(settings).click()
  const retry = page.getByRole('button', { name: 'Retry', exact: true })
  await expect(retry).toBeVisible()
  offline = false
  await retry.click()
  await expect(page.locator(preferences)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator(settings)).toBeFocused()
  await expect(page.locator(field)).toHaveValue('keep me')
})

test('closing a pending launcher cannot reopen it when the module arrives', async ({ page }) => {
  await prepare(page)
  let resume!: () => void
  const gate = new Promise<void>(resolve => { resume = resolve })
  await page.route('**/assets/quick-launcher-*.js', async route => { await gate; await route.continue() })
  await page.goto('./')
  const button = page.locator('[data-widget-trigger="quick-access"]')
  await button.click()
  await expect(page.locator('[data-start-pending] button')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button).toBeFocused()
  const done = page.waitForResponse('**/assets/quick-launcher-*.js')
  resume()
  await done
  await expect(page.locator('[data-start-pending], [data-quick-launcher]')).toHaveCount(0)
  await button.click()
  await expect(page.locator('[data-quick-launcher]')).toBeVisible()
})
