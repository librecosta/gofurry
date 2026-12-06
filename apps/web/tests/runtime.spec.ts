import { test, expect } from '@playwright/test'

test('SSR sends metadata, content and extracted CSS before hydration', async ({ request, browser }) => {
  const response = await request.get('/')
  expect(response.status()).toBe(200)
  const html = await response.text()
  expect(html).toContain('<title>GoFurry</title>')
  expect(html).toContain('name="description"')
  expect(html).toContain('rel="canonical"')
  expect(html).toMatch(/hreflang="en"/i)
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
  await expect(page.locator('[aria-labelledby="homepage-title"]')).toHaveCSS('padding-top', '20px')
  await expect(page.getByRole('main').getByRole('link', { name: /GoFurry Start/ })).toHaveCount(1)
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(page.locator('[data-page-dots]')).toHaveCount(0)
  await context.close()
})

test('health probes and direct SSR navigation', async ({ request }) => {
  for (const path of ['/livez', '/readyz']) expect((await request.get(path)).status()).toBe(200)
  expect(await (await request.get('/status')).text()).toContain('Web SSR ready')
  const missing = await request.get('/does-not-exist')
  expect(missing.status()).toBe(404)
  expect(await missing.text()).toMatch(/aria-label="(?:GoFurry footer|GoFurry 页脚)"/)
})

test('footer information pages have localized routes and noindex responses', async ({ request }) => {
  const prefix = process.env.WEB_REGION === 'INTL' ? '/zh' : '/en'
  const alternate = prefix.slice(1)
  for (const path of ['/about', '/advertising', '/contact', '/terms', '/privacy', '/legal']) {
    for (const target of [path, prefix + path]) {
      const response = await request.get(target)
      expect(response.status()).toBe(200)
      expect(response.headers()['x-robots-tag']).toBe('noindex')
      const html = await response.text()
      expect(html).toContain('name="robots" content="noindex"')
      expect(html).toContain('href="' + target + '"')
      expect(html).not.toContain('data-variant="channel"')
      if (target.startsWith(prefix + '/')) expect(html).toContain('<html lang="' + alternate + '"')
    }
  }
  expect((await request.get(prefix)).status()).toBe(200)
  expect((await request.get('/fr/about')).status()).toBe(404)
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
  const page = await request.get(process.env.WEB_REGION === 'INTL' ? '/search' : '/en/search')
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
