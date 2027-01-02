import { priceMarkets, regionCookie, storeRegion } from '../src/games/markets'
import { safeImageURL } from '../src/navigation/data'
import { publicSummary, websiteMetadata } from '../src/catalog/metadata'
import { test, expect } from '@playwright/test'
import { externalURL, isProductURL } from '../src/external-url'

const initialLocale = 'en'
const alternate = 'zh'
const settings = { en: 'Preferences', zh: '偏好设置' }

test('Main follows links until an explicit language choice and persists it across navigation', async ({ page }) => {
  await page.goto('/zh/about')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh')
  await page.goto('/')
  const graph = page.locator('head script[type="application/ld+json"]')
  await expect(graph).toHaveCount(1)
  await expect(page.locator('#homepage-title')).toHaveText(await page.title())
  await expect(page.locator('html')).toHaveAttribute('lang', initialLocale)
  await page.getByRole('button', { name: settings[initialLocale] }).click()
  await page.getByRole('radio', { name: '简体中文' }).click()
  await expect(page).toHaveURL(new RegExp('/' + alternate + '$'))
  await expect(page.locator('html')).toHaveAttribute('lang', alternate)
  await expect(page).toHaveTitle('GoFurry - 兽人网站导航、社区发现与游戏资讯')
  await expect(page.locator('#homepage-title')).toHaveText(await page.title())
  await expect(graph).toHaveCount(1)
  const entities = await graph.evaluate(element => JSON.parse(element.textContent!)['@graph'])
  expect(entities.at(-1)).toMatchObject({ '@type': 'WebPage', inLanguage: 'zh', url: page.url() })
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', new URL('/brand/gofurry-og.png', page.url()).href)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', alternate)

  expect(await page.locator('html').getAttribute('data-region')).toBeNull()
  await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
  await page.goto('/about?ref=link#team')
  await expect(page).toHaveURL('/zh/about?ref=link#team')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh')
  await page.getByRole('button', { name: settings.zh }).click()
  await page.getByRole('radio', { name: 'English' }).click()
  await expect(page).toHaveURL('/about?ref=link#team')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.goto('/zh/contact')
  await expect(page).toHaveURL('/contact')
})

test('an explicit click on the current language counts and client history follows the preference', async ({ page }) => {
  await page.goto('/about')
  await page.getByRole('link', { name: 'Contact', exact: true }).first().click()
  await expect(page).toHaveURL('/contact')
  await page.getByRole('button', { name: settings.en }).click()
  await page.getByRole('radio', { name: 'English' }).click()
  await expect.poll(async () => (await page.context().cookies()).find(c => c.name === 'gf-main-locale')?.value).toBe('en')
  await page.getByRole('radio', { name: '简体中文' }).click()
  await expect(page).toHaveURL('/zh/contact')
  await page.goBack()
  await expect(page).toHaveURL('/zh/about')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh')
})

test('preference redirects are temporary, private and confined to localized Main routes', async ({ request }) => {
  const options = { headers: { Cookie: 'gf-main-locale=zh' }, maxRedirects: 0 }
  for (const path of ['/games/1234567890123457/orbit-game?tab=data', '/sites/1234567890123456/example-community',
    '/games/directory?market=us&after=old', '/sites/directory?sort=heat_7d&cursor=old&rating=sfw', '/games/rankings?page=4', '/about']) {
    const response = await request.get(path, options)
    expect(response.status(), path).toBe(307)
    expect(response.headers().location).toBe('/zh' + path.replace(/&(?:cursor|after)=old/, ''))
    expect(response.headers()['cache-control']).toMatch(/private.*no-store/)
    expect(response.headers().vary).toMatch(/cookie/i)
    expect(response.headers()['cloudflare-cdn-cache-control']).toBe('no-store')
  }
  for (const path of ['/start/', '/workspace/', '/api/v1/auth/callback', '/auth/callback', '/s/guest', '/robots.txt',
    '/sitemap.xml', '/readyz', '/lab/ui/main', '/brand/gofurry-favicon.png']) {
    const response = await request.get(path, options)
    expect(response.headers().location ?? '', path).not.toContain('/zh')
  }
  for (const path of ['/about', '/zh/about']) {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(200)
    expect(await response.text()).toContain('<html lang="' + (path.startsWith('/zh') ? 'zh' : 'en') + '"')
    expect(response.headers()['set-cookie'] ?? '').not.toContain('gf-main-locale')
  }
})

test('main preferences persist while the public document stays cacheable', async ({ page, browser, request }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await page.getByRole('button', { name: settings[initialLocale] }).click()
  await page.getByRole('radio', { name: 'Dark' }).click()
  const nsfw = page.getByRole('radio', { name: 'NSFW' })
  await expect(nsfw).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
  await page.keyboard.press('Escape')

  const context = await browser.newContext({ colorScheme: 'light' })
  await context.addCookies(await page.context().cookies())
  const beforeHydration = await context.newPage()
  await beforeHydration.route('**/*.js', route => route.abort())
  const response = await beforeHydration.goto(page.url())
  expect(await response!.text()).toContain('data-theme-preference="system"')
  await expect(beforeHydration.locator('html')).toHaveCSS('background-color', 'rgb(24, 25, 28)')
  expect(response!.headers()['cache-control']).toContain('public')
  expect(response!.headers()['cache-control']).toBe((await request.get('/')).headers()['cache-control'])
  expect(/cookie/i.test(response!.headers()['vary'] ?? '')).toBe(true)
  await context.close()

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: settings[initialLocale] }).click()
  await expect(nsfw).toBeVisible()
  await page.getByRole('radio', { name: 'Light' }).click()
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  expect(errors).toEqual([])
})

test('invalid cookies cannot change language or appearance', async ({ page, baseURL }) => {
  await page.context().addCookies(['gf-region', 'gf-locale', 'gf-main-locale', 'gf-main-theme']
    .map(name => ({ name, value: 'invalid', url: baseURL! })))
  await page.goto('/')

  expect(await page.locator('html').getAttribute('data-region')).toBeNull()
  await expect(page.locator('html')).toHaveAttribute('lang', initialLocale)
  await expect(page.locator('html')).toHaveAttribute('data-theme-preference', 'system')
})

test('only explicit product hosts are exempt and external URLs must be plain HTTP(S)', () => {
  for (const raw of ['javascript:alert(1)', 'data:text/html,hello', '//example.org', 'https:/foo', 'https://',
    'https://u:p@example.org', 'https://@example.org', 'https://example.org\\@gofurry.com', 'https://x.test/\u202eabc']) {
    expect(externalURL(raw)).toBeNull()
  }
  for (const host of ['gofurry.com', 'www.gofurry.com', 'tool4furry.com', 'librecosta.com']) {
    expect(isProductURL(new URL('https://' + host + '/path'))).toBe(true)
  }
  for (const host of ['gofurry.com.evil.test', 'notgofurry.com', 'librecosta.com:1234', 'gоfurry.com', 'other.librecosta.com']) {
    expect(isProductURL(new URL('https://' + host + '/gofurry.com'))).toBe(false)
  }
})

test('disabling link warnings requires fresh consent and never navigates on its own', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 })
  await page.goto('/contact')
  const link = page.locator('main a[href="https://github.com/librecosta/gofurry"]').first()
  const dialog = page.getByRole('dialog')
  const disable = dialog.getByRole('button', { name: 'Disable external link warnings' })
  const confirm = dialog.getByRole('button', { name: 'Confirm and disable' })
  const checkbox = dialog.getByRole('checkbox')
  const preferences = page.getByRole('button', { name: 'Preferences' })
  const toggle = page.getByRole('switch', { name: 'External link warnings' })
  // Before hydration the real SSR anchor still has its native browser behavior.
  const gauge = page.locator('[data-document-scroll-gauge]')
  await expect(gauge).toBeAttached()
  await link.press('Enter')
  await expect(dialog).toContainText('github.com')
  await disable.click()
  await expect(dialog).toHaveCount(1)
  await expect(confirm).toBeDisabled()
  await checkbox.click()
  await page.keyboard.press('Escape')
  await expect(link).toBeFocused()
  await link.click()
  await disable.click()
  await expect(checkbox).not.toBeChecked()
  await checkbox.click()
  await confirm.click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/\/contact$/)
  await page.reload()
  await expect(gauge).toBeAttached()
  await preferences.click()
  await expect(toggle).not.toBeChecked()
  await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
  await toggle.click()
  await expect(toggle).toBeChecked()
  await toggle.click()
  await expect(confirm).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(preferences).toBeFocused()
  await link.click()
  await expect(dialog).toContainText('Leaving GoFurry')
})

test('published covers accept current and legacy assets but never signed previews', () => {
  const base = 'https://assets.example/sites/covers/' + 'a'.repeat(64)
  for (const extension of ['webp', 'avif']) {
    const image = base + '.' + extension
    expect(safeImageURL(image, 'cover')).toBe(image)
    expect(safeImageURL(image + '?signature=private', 'cover')).toBeUndefined()
    expect(safeImageURL(image + '#private', 'cover')).toBeUndefined()
  }
})

test('public summaries strip formatting without transforming third-party names', () => {
  const name = 'Studio · “Fox” — A & B | </script>'
  const description = publicSummary('  **Story** of [狼🐺](https://example.org) <br> and friends.  ', name)
  expect(description).toBe('Story of 狼🐺 and friends.')
  expect(publicSummary('<br>', name)).toBe(name)
  const page = websiteMetadata({
    title: name + ' - GoFurry', description, keywords: [name], locale: 'en', languages: ['en'],
    url: 'https://gofurry.com/games/000000000000000b/orbit-game', entity: { '@type': 'VideoGame', name },
  })
  expect(page.meta).toContainEqual({ title: name + ' - GoFurry' })
  expect(page.meta).toContainEqual({ property: 'og:image', content: 'https://gofurry.com/brand/gofurry-og.png' })
  expect(page.links.map(link => link.rel)).toEqual(['canonical', 'alternate'])
})

test('store defaults follow language until pinned and page filters override the preference', async ({ page, context }) => {
  expect(priceMarkets('zh', storeRegion('__proto__'))).toEqual(['cn', 'hk', 'us'])
  expect(priceMarkets('en', storeRegion('USD'))).toEqual(['us', 'de', 'jp'])
  expect(priceMarkets('zh', 'jp')).toEqual(['jp'])
  expect(priceMarkets('en', 'jp', 'ar')).toEqual(['ar'])
  await page.goto('/')
  const preferences = page.getByRole('button', { name: 'Preferences' })
  await preferences.click()
  await page.getByRole('combobox', { name: 'Store region' }).click()
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    page.getByRole('option', { name: 'Japan · JPY' }).click(),
  ])
  expect((await context.cookies()).find(item => item.name === regionCookie)?.value).toBe('jp')
  await page.goto('/zh')
  await page.getByRole('button', { name: '偏好设置' }).click()
  await expect(page.getByRole('combobox', { name: '商店区域' })).toHaveText(/日本 · JPY/)
})
