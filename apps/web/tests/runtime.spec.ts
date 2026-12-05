import { test, expect } from '@playwright/test'

const labels = process.env.WEB_REGION === 'INTL'
  ? { trigger: 'Check interaction', disabled: 'Disabled', close: 'Close', status: 'Runtime status', back: 'Back' }
  : { trigger: '验证交互', disabled: '禁用状态', close: '关闭', status: '运行状态', back: '返回' }

test('SSR sends metadata, content and extracted CSS before hydration', async ({ request, browser }) => {
  const response = await request.get('/')
  expect(response.status()).toBe(200)
  const html = await response.text()
  expect(html).toContain('<title>GoFurry · Runtime skeleton</title>')
  expect(html).toContain('name="description"')
  expect(html).toContain('GoFurry runtime skeleton')
  const cssURLs = [...html.matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map((m) => m[1])
  expect(cssURLs.length).toBeGreaterThan(0)
  let css = ''
  for (const url of cssURLs) {
    const asset = await request.get(url)
    expect(asset.status()).toBe(200)
    css += await asset.text()
  }
  expect(css).toMatch(/min-height:\s*100vh/)
  expect(css).toContain('#18191c')
  expect(css).toContain('Inter Variable')
  const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: 'light' })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator('main')).toHaveCSS('padding-top', '32px')
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(page.locator('[data-page-dots]')).toHaveCount(0)
  await context.close()
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`hydration, Popover keyboard/focus, navigation and ${colorScheme} theme`, async ({ page }) => {
    await page.context().addCookies([{ name: 'gf-main-theme', value: colorScheme, url: 'http://127.0.0.1:17320' }])
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (e) => { if (e.type() === 'error') errors.push(e.text()) })
    await page.goto('/')
    const trigger = page.getByRole('button', { name: labels.trigger })
    await expect(page.getByRole('button', { name: labels.disabled })).toBeDisabled()
    await expect(page.locator('html')).toHaveCSS('background-color', colorScheme === 'dark' ? 'rgb(24, 25, 28)' : 'rgb(255, 255, 255)')
    await trigger.focus()
    await page.keyboard.press('Enter')
    const popup = page.getByRole('dialog')
    await expect(popup).toBeVisible()
    await expect(page.getByRole('button', { name: labels.close })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(popup).toBeHidden()
    await expect(trigger).toBeFocused()
    await trigger.click()
    await expect(popup).toBeVisible()
    await page.getByRole('button', { name: labels.close }).click()
    await expect(popup).toBeHidden()
    await expect(trigger).toBeFocused()
    await page.evaluate(() => { (window as unknown as { navigationMarker: boolean }).navigationMarker = true })
    await page.getByRole('link', { name: labels.status }).click()
    await expect(page.getByRole('heading', { name: 'Web SSR ready' })).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { navigationMarker: boolean }).navigationMarker)).toBe(true)
    await page.getByRole('link', { name: labels.back }).click()
    await expect(trigger).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('health probes and direct SSR navigation', async ({ request }) => {
  for (const path of ['/livez', '/readyz']) expect((await request.get(path)).status()).toBe(200)
  expect(await (await request.get('/status')).text()).toContain('Web SSR ready')
  expect((await request.get('/does-not-exist')).status()).toBe(404)
})

test('production excludes the Gallery and section deep links', async ({ request }) => {
  for (const path of [
    '/lab/ui/', '/lab/ui/start?section=overlays', '/lab/ui/main?section=inputs',
    '/lab/ui/main?section=choices', '/lab/ui/main?section=navigation',
    '/lab/ui/main?section=overlays', '/lab/ui/main?section=feedback',
    '/lab/ui/main?section=editorial', '/lab/ui/main?section=media', '/lab/ui/main?section=data-display',
    '/lab/ui/main?section=reading', '/lab/ui/main?section=layouts',
  ]) {
    expect((await request.get(path)).status()).toBe(404)
  }
})

test('public search renders the requested language and only accepts a keyword and locale for suggestions', async ({ request }) => {
  const page = await request.get('/en/search')
  expect(page.status()).toBe(200)
  expect(await page.text()).toContain('<title>Search results · GoFurry</title>')
  expect(page.headers()['x-robots-tag']).toBe('noindex, follow')
  expect((await request.get('/fr/search')).status()).toBe(404)
  expect((await request.get('/search/suggestions?locale=fr&q=fox')).status()).toBe(400)
  expect((await request.get('/search/suggestions?locale=en&q=fox&mode=NSFW')).status()).toBe(400)
})

test('the document gauge follows native scrolling and stays scoped to the main site', async ({ page }) => {
  await page.goto('/')
  const gauge = page.locator('[data-document-scroll-gauge]')
  await expect(gauge).toHaveCount(1)
  await expect(gauge).toBeHidden()

  await page.locator('main').evaluate(main => { main.style.minHeight = '300vh' })
  await expect(gauge).toBeVisible()
  await expect(page.locator('html')).toHaveCSS('scrollbar-width', 'none')
  await gauge.press('End')
  await expect(gauge).toHaveAttribute('aria-valuenow', '100')
  expect(await page.evaluate(() => Math.abs(window.scrollY - (document.documentElement.scrollHeight - window.innerHeight)))).toBeLessThan(2)
  await gauge.press('Home')
  await expect(gauge).toHaveAttribute('aria-valuenow', '0')

  await page.goto('/start')
  await expect(page.locator('html')).toHaveAttribute('data-product', 'start')
  await expect(gauge).toHaveCount(0)
})
