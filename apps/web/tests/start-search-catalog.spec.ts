import { test, expect, type Page } from '@playwright/test'

const english = '/start/'
const field = (page: Page) => page.locator('input[name=q]')
const row = (page: Page) => page.locator('[data-desktop-platforms]')
const dialog = (page: Page) => page.locator('[data-start-preferences]')
async function settings(page: Page) { await page.locator('[data-start-settings]').click(); await expect(dialog(page)).toHaveCSS('opacity', '1') }
async function close(page: Page) { await page.keyboard.press('Escape'); await expect(dialog(page)).toHaveCount(0) }
test.use({ viewport: { width: 1280, height: 720 } })

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/start/backgrounds/**', route => route.fulfill({ status: 503, json: {} }))
  await page.route('**/api/v1/start/weather?*', route => route.fulfill({ status: 503, json: {} }))
  await page.route('**/api/v1/start/search/suggestions?*', route => route.fulfill({ headers: { 'X-GoFurry-Content-Mode': 'SFW' }, json: { suggestions: ['furry art', 'furry games'] } }))
  await page.addInitScript(() => {
    const opened: { url: string; target?: string; features?: string }[] = []
    Object.assign(window, { opened })
    window.open = (url, target, features) => { opened.push({ url: String(url), target, features }); return null }
  })
})

test('catalog UI: old content cookies cannot expand public destinations or enable prompts', async ({ page, baseURL }) => {
  const cookies = ['gf-content-preference', 'gf-main-content', 'gf-nsfw-confirmation'].map(name => ({ name, value: 'NSFW', url: baseURL! }))
  await page.context().addCookies(cookies)
  const response = await page.goto(english)
  expect(await response!.text()).not.toContain('start-preview')
  await expect(page.locator('[data-categories], [data-content-mode]')).toHaveCount(0)
  const labels = ['Bing', 'Google', 'DuckDuckGo', 'YouTube', 'X', 'Bluesky', 'Reddit']
  const buttons = row(page).getByRole('button')
  await expect(buttons).toHaveText(labels)
  const query = ' 熊 + 100% & # '
  for (const label of labels) {
    await row(page).getByRole('button', { name: label, exact: true }).click()
    await field(page).fill(query)
    await field(page).press('Enter')
  }
  const opened = await page.evaluate(() => (window as unknown as { opened: { url: string; target: string; features: string }[] }).opened)
  expect(opened.map(o => new URL(o.url).hostname)).toEqual(['www.bing.com', 'www.google.com', 'duckduckgo.com', 'www.youtube.com', 'x.com', 'bsky.app', 'www.reddit.com'])
  for (const { url, target, features } of opened) {
    expect([...new URL(url).searchParams.values()]).toEqual([query.trim()])
    expect([target, features]).toEqual(['_blank', 'noopener,noreferrer'])
  }
  await settings(page)
  await expect(dialog(page)).not.toContainText(/NSFW|External link warnings|Show furry search options/)
  await page.getByRole('radio', { name: '简体中文', exact: true }).click()
  await close(page)
  await expect(buttons).toHaveText(['必应', ...labels.slice(1)])
  const after = await page.context().cookies()
  for (const cookie of cookies) expect(after.find(c => c.name === cookie.name)?.value).toBe(cookie.value)
})

test('catalog UI: typed HTTP addresses open directly, unsafe and ambiguous addresses do not', async ({ page }) => {
  await page.goto(english)
  for (const value of ['https://例子.测试/路径', 'http://example.org/a?q=ok', 'javascript:alert(1)', 'data:text/html,x',
    'file:///tmp', 'https://user:pass@example.org', 'https://bad\\host.org', '//example.org']) {
    await field(page).fill(value)
    await field(page).press('Enter')
  }
  expect(await page.evaluate(() => (window as unknown as { opened: { url: string }[] }).opened.map(o => o.url)))
    .toEqual([new URL('https://例子.测试/路径').href, 'http://example.org/a?q=ok'])
})

test('catalog UI: an unknown sign-in draft target falls back to Bing without losing the draft or preferences', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('gofurry.start.login-draft.v1', JSON.stringify({ keyword: 'fox', selection: { id: 'removed' } }))
    localStorage.setItem('gofurry.start.preferences.v1', JSON.stringify({ colorTheme: 'pine', language: 'en' }))
  })
  await page.goto(english)
  await expect(field(page)).toHaveValue('fox')
  await expect(row(page).locator('[aria-pressed=true]')).toHaveText('Bing')
  await expect(page.locator('html')).toHaveAttribute('data-start-color-theme', 'pine')
  expect(await page.evaluate(() => sessionStorage.getItem('gofurry.start.login-draft.v1'))).toBeNull()
})

test('catalog UI: locale retains valid selection, suggestions stay destination-independent and IME never submits', async ({ page }) => {
  await page.goto(english)
  const name = 'DuckDuckGo', host = 'duckduckgo.com', parameter = 'q'
  await row(page).getByRole('button', { name, exact: true }).click()
  await field(page).fill('furry'); await expect(page.getByRole('option', { name: 'furry art', exact: true })).toBeVisible()
  await field(page).press('ArrowDown'); await field(page).press('Enter')
  await settings(page); await page.getByRole('radio', { name: '简体中文', exact: true }).click(); await close(page)
  await expect(row(page).locator('[aria-pressed=true]')).toHaveText('DuckDuckGo')
  await expect(field(page)).toHaveValue('furry')
  await field(page).dispatchEvent('compositionstart'); await field(page).fill('兽人'); await field(page).press('Enter')
  expect(await page.evaluate(() => (window as unknown as { opened: unknown[] }).opened.length)).toBe(1)
  await field(page).dispatchEvent('compositionend'); await field(page).press('Escape'); await field(page).press('Enter')
  const urls = await page.evaluate(() => (window as unknown as { opened: { url: string }[] }).opened.map(o => o.url))
  expect(urls).toHaveLength(2)
  for (const url of urls) expect(new URL(url).hostname).toBe(host)
  expect(new URL(urls[0]).searchParams.get(parameter)).toBe('furry games'); expect(new URL(urls[1]).searchParams.get(parameter)).toBe('兽人')
})

test('catalog UI: mobile/compact keyboard selection, desktop keyboard row, no document overflow', async ({ page }, info) => {
  await page.goto(english)
  const first = row(page).getByRole('button', { name: 'Bing', exact: true }); await first.focus(); await first.press('End')
  await expect(row(page).getByRole('button', { name: 'Reddit', exact: true })).toBeFocused()
  await page.keyboard.press('Enter'); await expect(row(page).locator('[aria-pressed=true]')).toHaveText('Reddit')
  await settings(page); await page.getByRole('tab', { name: 'Quick access' }).click(); await page.getByRole('switch', { name: 'Show quick access' }).click(); await close(page)
  for (const width of [1280, 768, 390, 375, 320]) {
    await page.setViewportSize({ width, height: width < 768 ? 667 : 720 })
    await expect(page.locator('[data-desktop-platforms]')).toHaveCount(0)
    const trigger = page.locator('[data-mobile-platform-trigger]'); await trigger.focus(); await trigger.press('ArrowDown')
    const picker = page.locator('[data-search-panel=platforms][data-open=true]'); await expect(picker).toHaveCSS('opacity', '1')
    await expect(picker.locator('[aria-selected=true]')).toBeFocused(); await page.keyboard.press('Home'); await page.keyboard.press('Enter')
    await expect(trigger).toHaveText('Bing'); await expect(trigger).toBeFocused()
    await trigger.press('ArrowDown'); await page.keyboard.press('Escape'); await expect(picker).toHaveCount(0); await expect(trigger).toBeFocused()
    if (width === 375) { await trigger.click(); await expect(picker).toHaveCSS('opacity', '1'); await page.screenshot({ path: info.outputPath('mobile-platforms.png') }); await page.keyboard.press('Escape') }
    expect(await page.evaluate(() => [document.documentElement, document.body].map(e => [e.scrollWidth, e.scrollHeight]))).toEqual([[width, width < 768 ? 667 : 720], [width, width < 768 ? 667 : 720]])
  }
})

test('typing wakes the native field once, leaves sites still and respects editing, shortcuts and IME', async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('gofurry.start.preferences.v1', JSON.stringify({
    searchMode: 'typing', quickAccess: true, quickPosition: 'center',
  })))
  await page.goto(english)
  const sites = page.locator('[data-quick-access]')
  await expect(sites).toBeVisible()
  const before = await sites.boundingBox()
  await page.keyboard.press('Control+a')
  await expect(field(page)).toBeHidden()
  await page.keyboard.type('fast')
  await expect(field(page)).toHaveValue('fast')
  await expect(field(page)).toBeFocused()
  await expect(page.locator('[data-search-panel=suggestions]')).toBeVisible()
  expect(await sites.boundingBox()).toEqual(before)
  await page.locator('[data-search-clear]').click()
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(field(page)).toBeHidden()

  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate(() => navigator.clipboard.writeText('粘贴 + paste'))
  await page.keyboard.press('Control+v')
  await expect(field(page)).toHaveValue('粘贴 + paste')
  await page.mouse.click(10, 300)
  await expect(field(page)).toBeHidden()
  await page.locator('[data-quick-manage]').click()
  await page.locator('[name=site-name]').pressSequentially('hello')
  await expect(field(page)).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-quick-launcher]')).toHaveCount(0)
  await page.mouse.click(12, 300)
  const ime = await context.newCDPSession(page)
  await ime.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Process', code: 'KeyC', windowsVirtualKeyCode: 229 })
  await expect(field(page)).toBeFocused()
  for (const text of ['c', 'cheng', 'chengdu']) {
    await ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
  }
  await expect(page.locator('[data-search-panel]')).toHaveCount(0)
  await ime.send('Input.insertText', { text: '成都' })
  await expect(field(page)).toHaveValue('成都')
  await expect(page.locator('[data-search-panel=suggestions]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(field(page)).toBeHidden()
})

test('nine independent sizes keep the search center; hidden mode disables both wake paths', async ({ page }) => {
  await page.goto(english)
  await settings(page)
  await page.getByRole('tab', { name: 'Search', exact: true }).click()
  const pick = async (name: string, option: string) =>
    dialog(page).getByRole('radiogroup', { name, exact: true }).getByRole('radio', { name: option, exact: true }).click()
  await pick('Search position', 'Center')
  const form = page.locator('form[role=search]')
  for (const [label, width] of Object.entries({ Standard: 500, L: 600, XL: 720 })) {
    await pick('Search width', label)
    for (const [name, height] of Object.entries({ Standard: 48, L: 56, XL: 64 })) {
      await pick('Search height', name)
      await expect(form).toHaveCSS('height', height + 'px')
      expect(await form.boundingBox()).toEqual({ x: (1280 - width) / 2, y: (720 - height) / 2, width, height })
    }
  }
  await pick('Search engines', 'Dropdown')
  await close(page)
  await page.reload()
  await expect(form).toHaveCSS('width', '720px')
  await expect(row(page)).toHaveCount(0)
  await page.setViewportSize({ width: 360, height: 640 })
  await expect(form).toHaveCSS('width', '328px')
  await page.setViewportSize({ width: 1280, height: 720 })
  await expect(form).toHaveCSS('width', '720px')
  await settings(page)
  await page.getByRole('tab', { name: 'Search', exact: true }).click()
  await pick('Display', 'Hidden')
  await close(page)
  await page.mouse.click(8, 320)
  await page.keyboard.type('input')
  await expect(page.locator('[data-wake-search], [data-start-search]')).toHaveCount(0)
})
