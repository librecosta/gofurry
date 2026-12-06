import { test, expect } from '@playwright/test'

const region = process.env.WEB_REGION ?? 'CN'
const initialLocale = region === 'CN' ? 'zh' : 'en'
const alternate = initialLocale === 'en' ? 'zh' : 'en'
const settings = { en: 'Preferences', zh: '偏好设置' }

test('the deployment owns the region and the URL owns the language', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', initialLocale)
  await page.getByRole('button', { name: settings[initialLocale] }).click()
  await page.getByRole('radio', { name: alternate === 'zh' ? '简体中文' : 'English' }).click()
  await expect(page).toHaveURL(new RegExp('/' + alternate + '$'))
  await expect(page.locator('html')).toHaveAttribute('lang', alternate)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', alternate)
  await expect(page.locator('html')).toHaveAttribute('data-region', region)
  await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
  await page.goBack()
  await expect(page.locator('html')).toHaveAttribute('lang', initialLocale)
})

test('main preferences persist while the public document stays cacheable', async ({ page, browser, request }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await page.getByRole('button', { name: settings[initialLocale] }).click()
  await page.getByRole('radio', { name: initialLocale === 'zh' ? '深色' : 'Dark' }).click()
  const nsfw = page.getByRole('radio', { name: 'NSFW' })
  if (region === 'INTL') {
    await nsfw.click()
    await expect(page.locator('html')).toHaveAttribute('data-content-mode', 'SFW')
  } else await expect(nsfw).toHaveCount(0)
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
  expect(response!.headers()['vary'] ?? '').not.toMatch(/cookie/i)
  await context.close()

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: settings[initialLocale] }).click()
  if (region === 'INTL') await expect(nsfw).toBeChecked()
  await page.getByRole('radio', { name: initialLocale === 'zh' ? '浅色' : 'Light' }).click()
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  expect(errors).toEqual([])
})

test('invalid cookies cannot change region, language or appearance', async ({ page, baseURL }) => {
  await page.context().addCookies(['gf-region', 'gf-locale', 'gf-main-theme']
    .map(name => ({ name, value: 'invalid', url: baseURL! })))
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-region', region)
  await expect(page.locator('html')).toHaveAttribute('lang', initialLocale)
  await expect(page.locator('html')).toHaveAttribute('data-theme-preference', 'system')
})
