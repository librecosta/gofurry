import { expect, test } from '@playwright/test'

test('public pages share the centered shell without changing other layouts', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 920 })
  await page.route('**/api/v1/me', route => route.fulfill({ json: { authenticated: false } }))
  for (const path of ['/search', '/zh/contribute', '/submit', '/zh/support', '/zh/announcements', '/zh/announcements/release']) {
    await page.goto(path)
    const content = page.locator('main[data-centered] > div')
    await expect(content).toHaveCSS('width', '1200px')
    await expect(content).toHaveCSS('padding-top', '16px')
    await expect(page.locator('div[data-channel][data-centered]')).toHaveCount(0)
  }
  const back = page.locator('article header').getByRole('link', { name: '官方公告', exact: true })
  await expect(back).toHaveCSS('text-decoration-line', 'none')
  await expect(back).toHaveAttribute('href', '/zh/announcements')
  await back.press('Enter')
  await expect(page).toHaveURL(/\/zh\/announcements$/)
  const title = await page.locator('main h1').boundingBox()
  const first = await page.locator('main time').first().boundingBox()
  expect(first!.y - title!.y - title!.height).toBeCloseTo(12, 0)
  for (const path of ['/about', '/zh/support/tickets/0123456789abcdef']) {
    await page.goto(path)
    await expect(page.locator('main[data-centered]')).toHaveCount(0)
  }
})

test('search reflows and guest submission centers between heading and footer', async ({ page }) => {
  await page.route('**/api/v1/me', route => route.fulfill({ json: { authenticated: false } }))
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 920 })
    await page.goto('/search')
    const title = await page.locator('main h1').boundingBox()
    const form = await page.locator('main form').boundingBox()
    const header = await page.locator('main header').boundingBox()
    expect(form!.x + form!.width).toBeCloseTo(header!.x + header!.width, 0)
    if (width === 390) expect(form!.y).toBeGreaterThan(title!.y + title!.height)
    else expect(form!.y + form!.height / 2).toBeCloseTo(title!.y + title!.height / 2, 0)
    await page.goto('/submit?kind=game_fix&target=0123456789abcdef')
    const login = page.getByRole('button', { name: 'Sign in to continue' })
    await expect(login).toBeVisible()
    const button = await login.boundingBox()
    const heading = await page.locator('main header').boundingBox()
    const footer = await page.locator('footer').boundingBox()
    expect(button!.x + button!.width / 2).toBeCloseTo(width / 2, 0)
    expect(button!.y + button!.height / 2).toBeCloseTo((heading!.y + heading!.height + footer!.y) / 2, 0)
  }
})

test('announcement SSR and indexing use only the available released language', async ({ request, page }) => {
  const response = await request.get('/zh/announcements/release')
  expect(response.status()).toBe(200)
  const html = await response.text()
  expect(html).toContain('<h2>服务时间</h2>')
  expect(html).toContain('GoFurry 官方')
  expect(html).toContain('维护时间说明')
  expect((await request.get('/announcements/not-live')).status()).toBe(404)
  await page.goto('/announcements/release')
  await expect(page).toHaveURL(/\/zh\/announcements\/release$/)
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', /\/zh\/announcements\/release$/)
  await expect(page.locator('link[hreflang=en]')).toHaveCount(0)
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /上线公告/)
  const sitemap = await (await request.get('/sitemap.xml')).text()
  expect(sitemap).toContain('/zh/announcements/release')
  expect(sitemap).not.toContain('/notifications')
  expect(sitemap).not.toContain('17560/announcements/release')
})
