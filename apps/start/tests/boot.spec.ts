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
    localStorage.setItem('gofurry.start.wallpaper.v1', JSON.stringify({ version: 1, mode: 'off', source: 'official' }))
    localStorage.setItem('gofurry.cookieNotice', 'seen')
  }, { key, values })
}

// Hold the actual production entry, without assumptions about CPU or network speed.
async function pauseEntry(page: Page, holdStyles = false) {
  let resume!: () => void
  const gate = new Promise<void>(resolve => { resume = resolve })
  if (holdStyles) await page.route('**/assets/index-*.css', async route => { await gate; await route.continue() })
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
  await expect(page.getByRole('button', { name: 'Refresh page' })).toBeVisible()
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

for (const width of [360, 1280]) {
  test('early Enter opens one real result and preserves bottom clock geometry at ' + width, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 800 })
    await prepare(page, { searchMode: 'typing', searchPosition: 'bottom', searchLayout: 'search-clock',
      searchShape: 'pill', searchWidth: width === 360 ? 720 : 360 })
    const targets: string[] = []
    await context.route('https://www.bing.com/**', route => {
      targets.push(route.request().url())
      return route.fulfill({ contentType: 'text/html', body: '<title>Result</title>' })
    })
    const resume = await pauseEntry(page, true)
    await page.keyboard.press('Space')
    await page.keyboard.press('Enter')
    const draft = page.locator('[data-start-draft]')
    await draft.dispatchEvent('compositionstart')
    await page.keyboard.type('first')
    await page.keyboard.press('Enter')
    await draft.dispatchEvent('compositionend')
    await page.keyboard.type(' & second')
    expect(targets).toEqual([])
    const before = (await draft.boundingBox())!
    const opened = page.waitForEvent('popup')
    await page.keyboard.press('Enter')
    const result = await opened
    await expect(result).toHaveTitle('Result')
    // Firefox sends a blur on switching tabs even though the original field
    // remains the active element in this document.
    await draft.dispatchEvent('blur')
    await expect(draft).toHaveValue(' first & second')
    await result.close()
    resume()
    await expect(page.locator(field)).toHaveValue(' first & second')
    const after = (await page.getByRole('search').boundingBox())!
    expect(after).toEqual(before)
    expect(targets).toEqual(['https://www.bing.com/search?q=first%20%26%20second'])
  })
}

test('different tabs save their edits without undoing each other', async ({ page, context }) => {
  await page.goto('./')
  const other = await context.newPage()
  await other.goto('./')
  await page.locator(settings).click()
  await other.locator(settings).click()
  await page.getByRole('switch', { name: 'Show weather' }).click()
  await other.getByRole('switch', { name: 'Show GoFurry logo' }).click()
  await page.reload()
  await page.locator(settings).click()
  await expect(page.getByRole('switch', { name: 'Show weather' })).not.toBeChecked()
  await expect(page.getByRole('switch', { name: 'Show GoFurry logo' })).not.toBeChecked()
})

for (const failure of ['read', 'write']) {
  test(failure + ' failure keeps saved preferences and warns once on edit', async ({ page }) => {
    await prepare(page)
    await page.addInitScript(({ key, failure }) => {
      const method = failure === 'read' ? 'getItem' : 'setItem'
      const original = Storage.prototype[method]
      Object.defineProperty(Storage.prototype, method, { value(this: Storage, name: string, value: string) {
        if (name === key && (failure === 'read' || this.getItem(name))) throw new DOMException('Unavailable', 'QuotaExceededError')
        return Reflect.apply(original, this, [name, value])
      }, configurable: true })
    }, { key, failure })
    await page.goto('./')
    await page.locator(settings).click()
    await page.getByRole('switch', { name: 'Show GoFurry logo' }).click()
    await page.getByRole('switch', { name: 'Show weather' }).click()
    await expect(page.getByText(/Could not save locally/)).toHaveCount(1)
    const snapshot = (await page.context().storageState()).origins[0].localStorage.find(row => row.name === key)!
    expect(JSON.parse(snapshot.value)).toEqual({ showWeather: false, suggestions: false })
  })
}

for (const chunk of ['calculator', 'quick-launcher', 'weather-city-picker', 'wallpaper-library', 'ai-hub']) {
  test(chunk + ' can retry a missing chunk in place without losing the query', async ({ page }) => {
    await prepare(page, { showWeather: true })
    await page.addInitScript(() => localStorage.setItem('gofurry.start.widgets.v1', JSON.stringify({
      widgets: ['tools', 'quick-access', 'ai-hub'], layout: 'dock',
    })))
    let missing = true, requests = 0
    await page.route('**/assets/' + chunk + '-*.js', route => {
      requests++
      return missing ? route.fulfill({ status: 404, body: '' }) : route.continue()
    })
    await page.goto('./')
    await page.locator(field).fill('unchanged')
    let content
    if (chunk === 'weather-city-picker') {
      await page.locator('[data-start-weather]').click()
      await page.getByRole('button', { name: 'Choose city' }).click()
      content = page.locator('[data-weather-city-picker]')
    } else if (chunk === 'wallpaper-library') {
      await page.mouse.click(80, 300, { button: 'right' })
      await page.getByRole('menuitem', { name: 'Change wallpaper' }).click()
      content = page.locator('[data-wallpaper-library]')
    } else if (chunk === 'quick-launcher') {
      await page.locator('[data-widget-trigger="quick-access"]').click()
      content = page.locator('[data-quick-launcher]')
    } else if (chunk === 'calculator') {
      await page.locator('[data-widget-trigger="tools"]').click()
      await page.locator('[data-tool="calculator"]').click()
      content = page.getByRole('textbox', { name: 'Expression' })
    } else {
      await page.locator('[data-widget-trigger="ai-hub"]').click()
      content = page.getByRole('link', { name: 'ChatGPT' })
    }
    await expect(page.getByRole('button', { name: 'Refresh page' })).toBeVisible()
    const failures = requests
    expect(failures).toBeGreaterThan(0)
    missing = false
    await page.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(content).toBeVisible()
    expect(requests).toBeGreaterThan(failures)
    await expect(page.locator(field)).toHaveValue('unchanged')
  })
}
