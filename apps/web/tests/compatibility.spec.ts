import { getEventListeners } from 'node:events'
import { expect, test, type Page } from '@playwright/test'
import { externalURL, isLocalPath, parseURL } from '../src/external-url'
import { normalizeSiteQuery } from '../src/main/search/query'
import { withRequestSignal } from '../src/request-signal'
import { shortcutID } from '../../start/src/shortcut-id'

test.describe('browser baseline', () => {
  test('URL parsing retains the caller’s protocol and path boundaries', () => {
    expect(parseURL('https://Example.org:443/a')?.href).toBe('https://example.org/a')
    expect(parseURL('../狐', new URL('https://example.org/a/'))?.pathname).toBe('/%E7%8B%90')
    expect(parseURL('/relative')).toBeNull()
    expect(parseURL('https://[')).toBeNull()
    expect(externalURL('https://例子.测试/狐')?.hostname).toBe('xn--fsqu00a.xn--0zwm56d')
    for (const value of ['file:///a', 'javascript:alert(1)', 'https://user:p@example.test', 'https://x.test/\\a', 'http://a.test/\n']) {
      expect(externalURL(value)).toBeNull()
    }
    for (const path of ['//x.test', '/\\x', '/x\t']) expect(isLocalPath(path)).toBe(false)
    const address = 'example.test/' + '狐'.repeat(90)
    expect(normalizeSiteQuery(address)).toBe(address)
    expect(normalizeSiteQuery('狐'.repeat(90))).toHaveLength(80)
    expect(shortcutID()).toMatch(/^[\da-f-]{36}$/)
  })

  test('pre-cancellation, first reason and listener cleanup', async () => {
    const a = new AbortController()
    const b = new AbortController()
    const sources = [a.signal, b.signal]
    let calls = 0
    const run = (signal: AbortSignal) => new Promise<void>((_, reject) => {
      calls++
      signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')))
    })
    const result = withRequestSignal(sources, 1000, run)
    const reason = new Error('superseded')
    b.abort(reason)
    a.abort()
    b.abort()
    await expect(result).rejects.toBe(reason)
    await expect(withRequestSignal(sources, 1000, run)).rejects.toMatchObject({ name: 'AbortError' })
    expect(calls).toBe(1)
    for (const signal of sources) expect(getEventListeners(signal, 'abort')).toHaveLength(0)
  })

  test('deadline covers response decoding and is released on completion', async () => {
    const source = new AbortController()
    const signal = await withRequestSignal([source.signal], 5, async signal => signal)
    expect(getEventListeners(source.signal, 'abort')).toHaveLength(0)
    await expect(withRequestSignal([source.signal], 15, async signal => {
      const response = new Response(new ReadableStream({
        start(body) {
          signal.addEventListener('abort', () => body.error(new DOMException('Aborted', 'AbortError')))
        },
      }))
      return response.json()
    })).rejects.toMatchObject({ name: 'TimeoutError' })
    expect(signal.aborted).toBe(false)
    const offline = new TypeError('offline')
    await expect(withRequestSignal([source.signal], 100, async () => { throw offline })).rejects.toBe(offline)
    expect(getEventListeners(source.signal, 'abort')).toHaveLength(0)
  })

  for (const group of ['url', 'abort', 'builtins', 'combined']) {
    test('hydrate and navigate without ' + group, async ({ page }) => {
      const errors = await prepare(page, group)
      await page.goto('/')
      await expect(page.locator('#homepage-title')).toHaveText(await page.title())
      await page.getByRole('button', { name: 'Preferences' }).click()
      await page.getByRole('radio', { name: '简体中文' }).click()
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh')
      await expect(page.locator('head script[type="application/ld+json"]')).toHaveCount(1)
      await page.locator('footer a[href="/zh/terms"]').first().click()
      await expect(page).toHaveURL(/\/zh\/terms$/)
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
      expect(errors).toEqual([])
    })
  }

  test('an unfilled home ad displays its house artwork inside the reserved slot', async ({ page }) => {
    await prepare(page)
    await page.route('**/api/v1/advertising**', route => route.fulfill({ json: [], headers: { 'X-GoFurry-Content-Mode': 'SFW' } }))
    await page.goto('/')
    for (const width of [360, 390, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      const slot = page.locator('[data-advertisement]:visible').first()
      await expect(slot.locator('img')).toHaveAttribute('src', /^data:image\/svg/)
      const visible = await slot.evaluate(ad => {
        const box = ad.getBoundingClientRect()
        const image = ad.querySelector('img')!.getBoundingClientRect()
        const label = ad.querySelector('[data-position]')!.getBoundingClientRect()
        return image.width >= box.width - 1 && image.height >= box.height - 1 &&
          label.left > box.left + box.width / 2 && label.bottom <= box.bottom
      })
      expect(visible).toBe(true)
    }
  })

  test('narrow confirmation stays usable and defaults to safe mode', async ({ page, baseURL }) => {
    const errors = await prepare(page)
    await page.context().addCookies([{ url: baseURL!, name: 'gf-nsfw-confirmation', value: 'invalid' }])
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto('/')
    const root = page.locator('html')
    await expect(root).toHaveAttribute('data-content-mode', 'SFW')
    const settings = page.getByRole('button', { name: 'Preferences' })
    await settings.click()
    await page.getByRole('radio', { name: 'Dark' }).click()
    await expect(root).toHaveCSS('background-color', 'rgb(24, 25, 28)')
    const nsfw = page.getByRole('radio', { name: 'NSFW' })
    await nsfw.click()
    const dialog = page.getByRole('dialog', { name: 'Enable NSFW mode' })
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(root).toHaveAttribute('data-content-mode', 'SFW')
    await expect(dialog).toHaveCount(0)
    if (!await nsfw.isVisible()) await settings.click()
    await nsfw.click()
    const accept = dialog.getByRole('button', { name: 'Enable NSFW' })
    await expect(accept).toBeDisabled()
    await dialog.getByRole('checkbox').first().check()
    await dialog.getByRole('checkbox').last().check()
    await expect(accept).toBeInViewport()
    await accept.click()
    await expect(root).toHaveAttribute('data-content-mode', 'NSFW')
    await settings.click()
    await page.getByRole('radio', { name: 'SFW', exact: true }).click()
    await expect(root).toHaveAttribute('data-content-mode', 'SFW')
    expect(errors).toEqual([])
  })

  test('Start creates and restores a local shortcut without randomUUID', async ({ page, baseURL }) => {
    const errors = await prepare(page)
    await page.addInitScript(() => localStorage.setItem('gofurry.start.preferences.v1', JSON.stringify({ quickAccess: true })))
    await page.goto('/start')
    await page.locator('[data-quick-manage]').click()
    const manager = page.locator('[data-quick-launcher]')
    await manager.getByLabel('Name', { exact: true }).fill('Example')
    await manager.getByLabel('URL', { exact: true }).fill('https://example.org/')
    await manager.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('[data-quick-access] [data-quick-id]')).toHaveCount(1)
    const id = await page.evaluate(() => JSON.parse(localStorage.getItem('gofurry.start.quick-access.v1')!).sites[0].id)
    expect(id).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/)
    await page.reload()
    await expect(page.locator('[data-quick-site]').getByRole('link', { name: 'Example' })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('Start reads wallpapers and can close the panel without blur', async ({ page }) => {
    const errors = await prepare(page)
    const image = { url: 'https://images.example.org/sample.webp', width: 960, height: 540 }
    await page.route('**/api/v1/start/backgrounds?*', route => route.fulfill({
      headers: { 'X-GoFurry-Content-Mode': 'SFW' },
      json: { backgrounds: [{ id: 'example', title: 'Sample', sfw: true, preview: image, image }], total: 1, page: 1, page_size: 9 },
    }))
    await page.goto('/start')
    await page.addStyleTag({ content: '* { backdrop-filter: none !important }' })
    await page.locator('[data-start-settings]').click()
    await page.locator('[data-open-wallpapers]').click()
    const library = page.locator('[data-wallpaper-library]')
    await expect(library.getByRole('button', { name: 'Preview Sample' })).toBeVisible()
    await library.getByRole('button', { name: 'Close wallpaper library' }).click()
    await expect(library).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('failed lazy route offers a safe localized way out', async ({ page }) => {
    await prepare(page)
    await page.route('**/assets/*informationPage*.js', route => route.abort())
    await page.goto('/zh')
    await page.locator('footer a[href="/zh/terms"]').first().click()
    const failure = page.getByRole('alert').filter({ hasText: '页面暂时无法正常显示' })
    await expect(failure).toBeVisible()
    await expect(failure.getByRole('link', { name: '返回首页' })).toHaveAttribute('href', '/zh')
    await expect(page.locator('body')).not.toContainText(/Something went wrong|Hide Error|Show Error|TypeError|\/assets\//)
    await page.unroute('**/assets/*informationPage*.js')
    await failure.getByRole('link', { name: '重新加载' }).click()
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
  })
})

async function prepare(page: Page, group = 'combined') {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error' && /hydrat|Minified React error #41[89]|TypeError/i.test(message.text())) errors.push(message.text())
  })
  await page.route('https://**', route => route.abort())
  await page.route('**/api/v1/me', route => route.fulfill({ json: { authenticated: false } }))
  await page.addInitScript(group => {
    if (group === 'combined' || group === 'url') Reflect.deleteProperty(URL, 'parse')
    if (group === 'combined' || group === 'abort') {
      for (const key of ['any', 'timeout']) Reflect.deleteProperty(AbortSignal, key)
      for (const key of ['throwIfAborted', 'reason']) Reflect.deleteProperty(AbortSignal.prototype, key)
    }
    if (group === 'combined' || group === 'builtins') {
      Reflect.deleteProperty(Object, 'hasOwn')
      Reflect.deleteProperty(Array.prototype, 'at')
      Reflect.deleteProperty(Crypto.prototype, 'randomUUID')
      Reflect.deleteProperty(URLSearchParams.prototype, 'size')
      Reflect.deleteProperty(Intl, 'Segmenter')
      Reflect.deleteProperty(window, 'TextDecoderStream')
    }
  }, group)
  return errors
}
