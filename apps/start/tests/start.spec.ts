import { expect, test, type Page } from '@playwright/test'

const key = 'gofurry.start.preferences.v1'
const guest = { authenticated: false }
const signed = {
  authenticated: true, uid: 85730461, display_name: 'Cedar', session_tag: 'fixture', avatar: null,
  membership: { product_tier: 'free', ecosystem_tier: 'none', effective_tier: 'free' },
}
const headers = { 'X-GoFurry-Content-Mode': 'SFW' }
const city = { city_id: '1815286', name: 'Chengdu', names: { en: 'Chengdu', zh: '成都' }, admin: 'Sichuan', country_code: 'CN' }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/me', route => route.fulfill({ json: guest }))
  await page.route('**/api/v1/start/backgrounds/**', route => route.fulfill({ status: 503 }))
  await page.route('**/api/v1/start/weather?*', route => route.fulfill({ status: 503 }))
})

test('corrupt preferences, browser language and in-place changes', async ({ page }) => {
  await page.addInitScript(key => {
    Object.defineProperty(navigator, 'languages', { value: ['zh-SG'] })
    if (!localStorage.getItem(key)) localStorage.setItem(key, '{')
  }, key)
  await page.goto('./')
  const root = page.locator('html')
  await expect(root).toHaveAttribute('lang', 'zh-Hans')
  await expect(root).toHaveAttribute('data-start-material', 'frosted')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await button(page, '设置').click()
  await radio(page, 'English').click()
  await expect(page.locator('[data-start-preferences]')).toBeVisible()
  await expect(root).toHaveAttribute('lang', 'en')
  await radio(page, 'Light').click()
  await page.getByRole('switch', { name: 'Show Set as homepage shortcut' }).click()
  await page.getByRole('tab', { name: 'Materials' }).click()
  await radio(page, 'Glacier').click()
  await radio(page, 'Solid').click()
  await expect(page).toHaveURL(/\/start\/$/)
  await page.reload()
  await expect(root).toHaveAttribute('data-start-material', 'solid')
  await expect(root).toHaveAttribute('data-start-color-theme', 'glacier')
  await expect(root).toHaveAttribute('data-theme', 'light')
  await expect(root).toHaveAttribute('lang', 'en')
  await expect(page.locator('[data-start-homepage]')).toHaveCount(0)
  expect((await page.context().cookies()).map(c => c.name).sort()).toEqual([])
})

test('weather and session failures stay local without modern helpers', async ({ page }) => {
  await page.addInitScript(() => {
    for (const [target, names] of [
      [Object, ['hasOwn']], [Array.prototype, ['at']], [URL, ['parse']],
      [AbortSignal, ['any', 'timeout']], [AbortSignal.prototype, ['reason', 'throwIfAborted']],
    ] as const) for (const name of names) Reflect.deleteProperty(target, name)
  })
  let reads = 0
  await page.route('**/api/v1/me', route => ++reads <= 2 ? route.fulfill({ status: 503 }) : route.fulfill({ json: guest }))
  await page.goto('./')
  await button(page, 'Retry').click()
  await expect(page.getByText('Account service unavailable. Please try again.')).toBeVisible()
  await button(page, 'Retry').click()
  await expect(button(page, 'Sign in')).toBeVisible()
  await page.locator('[data-start-weather]').click()
  await expect(page.getByText('Weather unavailable', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'GoFurry brand').click()
  await expect(page.getByRole('link', { name: 'Games' })).toHaveAttribute('href', 'http://127.0.0.1:17320/games')
  await page.keyboard.press('Escape')
  await button(page, 'Settings').click()
  await expect(page.locator('[data-start-preferences]')).toBeVisible()
  expect(reads).toBe(3)
})

for (const input of ['mouse', 'keyboard', 'touch']) {
  test.describe(input, () => {
    test.use({ hasTouch: input === 'touch', viewport: { width: input === 'touch' ? 360 : 1440, height: 800 } })
    test('city selection restores appropriate focus', async ({ page }) => {
      const cities: string[] = []
      await page.route('**/api/v1/start/weather?*', route => {
        const id = new URL(route.request().url()).searchParams.get('city_id')
        cities.push(id ?? 'auto')
        return route.fulfill({ headers, json: {
          state: 'ready', location_source: id ? 'manual' : 'ip', city_id: id,
          location: { city: id ? city.names : { en: 'Shanghai', zh: '上海' } },
          attribution: { weather_attributions: [] },
          weather: { temperature_c: 22, condition_code: '101', condition_text: 'Cloudy', fetched_at: new Date().toISOString() },
        } })
      })
      await page.route('**/api/v1/start/cities?*', route => route.fulfill({ headers, json: { state: 'ready', cities: [city] } }))
      await page.goto('./')
      const weather = page.locator('[data-start-weather]')
      await expect(weather).toHaveAttribute('aria-label', /Shanghai/)
      await weather.click()
      const choose = button(page, 'Choose city')
      await choose.click()
      const search = page.locator('[data-weather-city-picker]').getByRole('combobox')
      await expect(search).toBeFocused()
      const picker = page.locator('[data-weather-city-picker]')
      await expect.poll(() => picker.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      await search.fill('Cheng')
      const option = page.getByRole('option')
      await expect(option).toBeVisible()
      if (input === 'keyboard') await search.press('Enter')
      else if (input === 'mouse') await option.click()
      else await option.tap()
      await expect(weather).toHaveAttribute('aria-label', /Chengdu/)
      await expect(choose).toBeVisible()
      if (input === 'keyboard') await expect(choose).toBeFocused()
      else await expect(page.locator('[data-start-weather-details]')).toBeFocused()
      expect(await choose.evaluate(element => element.matches(':focus-visible'))).toBe(input === 'keyboard')
      expect(cities).toEqual(['auto', city.city_id])
      await expect(choose).toHaveText('Chengdu')
      await expect(page.locator('[data-start-weather-details] time')).toHaveText(/\d\d:\d\d/)
      await page.keyboard.press('Escape')
      await expect(weather).toBeFocused()
      if (input === 'mouse') {
        await button(page, 'Settings').click()
        const toggle = page.getByRole('switch', { name: 'Show weather' })
        await toggle.click()
        await expect(weather).toHaveCount(0)
        await page.reload()
        await button(page, 'Settings').click()
        await expect(toggle).not.toBeChecked()
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
        expect(cities).toEqual(['auto', city.city_id])
        await toggle.click()
        await expect(weather).toHaveAttribute('aria-label', /Chengdu/)
        expect(cities).toEqual(['auto', city.city_id, city.city_id])
      }
    })
  })
}

test('sign-in return, avatar, settings and logout use the product session', async ({ page }) => {
  let active = false
  await page.route('**/api/v1/me', route => route.fulfill({ json: active ? signed : guest }))
  await page.route('**/api/v1/auth/login?*', route => {
    expect(new URL(route.request().url()).searchParams.get('return_to')).toBe('/start/')
    active = true
    return route.fulfill({ status: 303, headers: { location: '/start/' } })
  })
  await page.route('**/api/v1/auth/logout', route => {
    expect(route.request().method()).toBe('POST')
    expect(route.request().headers()['x-gofurry-session']).toBe(signed.session_tag)
    active = false
    return route.fulfill({ status: 204 })
  })
  await page.goto('./')
  await button(page, 'Sign in').click()
  const menu = button(page, 'User menu')
  await expect(menu.locator('img[data-default]')).toBeVisible()
  await menu.press('Enter')
  await expect(page.getByText('Cedar')).toBeVisible()
  await button(page, 'Preferences').click()
  await expect(page.locator('[data-start-preferences]')).toBeVisible()
  await radio(page, 'Settings icon').click()
  const account = button(page, 'Account and preferences')
  await page.keyboard.press('Escape')
  await expect(account).toBeFocused()
  await page.reload()
  await expect(account).toBeVisible()
  await expect(account.locator('img')).toHaveCount(0)
  await expect(page.locator('[data-start-settings]')).toHaveCount(0)
  await account.click()
  await expect(page.getByText('Cedar')).toBeVisible()
  await expect(page.getByText('UID ' + signed.uid)).toBeVisible()
  await expect(page.getByRole('dialog').locator('img[data-default]')).toBeVisible()
  await button(page, 'Sign out').click()
  await expect(button(page, 'Settings')).toBeVisible()
  await expect(button(page, 'Sign in')).toBeVisible()
  expect(await page.evaluate(key => localStorage.getItem(key), key)).not.toContain(signed.session_tag)
})

test('Gallery supports deep links without changing Start preferences or shipping previews', async ({ page, request }) => {
  const url = 'http://127.0.0.1:17323/start/lab/ui/'
  await page.goto(url)
  for (const name of ['Liquid', 'Transparent', 'Solid', 'Frosted']) {
    await radio(page, name).click()
    await expect(page.locator('[data-gallery-material]')).toHaveAttribute('data-gallery-material', name.toLowerCase())
  }
  await page.getByRole('link', { name: 'Overlays', exact: true }).click()
  await expect(page).toHaveURL(url + '?section=overlays')
  await page.reload()
  await button(page, 'Open dialog').click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull()
  expect((await request.get('lab/ui/')).status()).toBe(404)
})

test('widget gallery uses isolated layouts and sample sizes without persisting them', async ({ page }) => {
  await page.goto('http://127.0.0.1:17323/start/lab/ui/?section=widgets')
  const stage = page.locator('[data-start-widgets]')
  const items = stage.locator('[data-widget-trigger]')
  for (const count of [1, 3, 6, 7, 10]) {
    await radio(page, String(count)).click()
    await expect(items).toHaveCount(count)
    if (count === 7) {
      const plate = stage.locator('[data-widget-plate]')
      await expect(plate).toHaveCSS('width', '408px')
      await expect(plate).toHaveCSS('height', '64px')
      await expect(plate).toHaveCSS('border-radius', '16px')
      await expect(plate).toHaveCSS('background-color', 'rgb(23, 23, 23)')
      await expect(items.first()).toHaveCSS('background-color', 'rgb(38, 38, 38)')
      await expect(items.first()).toHaveCSS('color', 'rgb(212, 212, 212)')
    }
  }
  await items.first().hover()
  await expect(page.getByRole('tooltip')).toHaveText('Tools')
  expect((await items.first().locator('svg').boundingBox())!.width).toBe(20)
  await page.setViewportSize({ width: 360, height: 760 })
  await items.last().scrollIntoViewIfNeeded()
  await expect(items.last()).toBeInViewport({ ratio: 0.95 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await radio(page, 'Sidebar').click()
  await radio(page, 'Left').click()
  await expect(stage).toHaveAttribute('data-edge', 'left')
  await radio(page, 'Floating button').click()
  await button(page, 'Show widgets').click()
  await expect(items).toHaveCount(10)
  await button(page, 'Collapse widgets').click()
  await expect(items.first()).toBeHidden()
  await radio(page, 'Dock').click()
  await button(page, 'Manage widgets').click()
  await button(page, 'Add AI Hub').click()
  await page.keyboard.press('Escape')
  await expect(items).toHaveCount(3)
  await button(page, 'Tools').click()
  await expect(page.locator('[data-tool]')).toHaveCount(3)
  expect(await page.evaluate(() => localStorage.getItem('gofurry.start.widgets.v1'))).toBeNull()
})

test('workspace gallery previews use the real manager and keep samples out of saved sites', async ({ page }) => {
  const saved = 'gofurry.start.quick-access.v1'
  await page.addInitScript(saved => localStorage.setItem(saved, JSON.stringify({ sites: [], launcherOrder: [], desktopIds: [], folders: [] })), saved)
  await page.goto('http://127.0.0.1:17323/start/lab/ui/?section=compositions')
  for (const count of [0, 1, 4, 12, 24]) {
    await page.getByRole('radiogroup', { name: 'Sample sites' }).getByRole('radio', { name: String(count), exact: true }).click()
    await button(page, 'Manage quick access').last().click()
    await expect(page.locator('[data-quick-launcher]')).toContainText(count + ' / 24')
    const dialog = page.locator('[data-quick-launcher]')
    await expect(dialog.locator('[data-quick-id]')).toHaveCount(count)
    if (count) {
      await button(page, 'Site 1').click()
      await page.getByRole('menuitem', { name: 'Delete' }).click()
      await button(page, 'Delete').click()
      await expect(dialog.locator('[data-quick-id]')).toHaveCount(count - 1)
    }
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-quick-launcher]')).toHaveCount(0)
  }
  expect(await page.evaluate(saved => JSON.parse(localStorage.getItem(saved)!), saved)).toEqual({ sites: [], launcherOrder: [], desktopIds: [], folders: [] })
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull()
})
