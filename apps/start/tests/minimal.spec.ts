import { expect, test, type Page } from '@playwright/test'
import { clockText } from '../src/clock-time'
import { clockLayout } from '../src/search-layout'
import { desktopLayout } from '../src/desktop-layout'
import { quickCell, quickLayout, quickSlot } from '../src/quick-layout'
import type { LayoutPreferences } from '../src/preferences'

const prefs = 'gofurry.start.preferences.v1'
const layout: LayoutPreferences = {
  showLogo: false, toolbarPosition: 'bottom-right', avatarShape: 'circle', avatarSize: 'large',
  searchMode: 'visible', searchPosition: 'bottom', searchLayout: 'search-clock', clockFormat: '24h',
  searchWidth: 360, searchHeight: 48, searchShape: 'pill', engineDisplay: 'dropdown', suggestions: true,
  quickPosition: 'follow', quickLines: 3, showNames: true, showAdd: true, quickSize: 56,
}
const field = (page: Page) => page.locator('input[name=q]')
const clock = (page: Page) => page.locator('[data-search-clock]')
async function start(page: Page, overrides = {}) {
  await page.route('**/api/v1/me', r => r.fulfill({ json: {
    authenticated: true, uid: 85730461, display_name: 'Cedar', session_tag: 'fixture', avatar: null,
    membership: { product_tier: 'free', ecosystem_tier: 'none', effective_tier: 'free' },
  } }))
  await page.route('**/api/v1/start/weather?*', r => r.fulfill({ status: 503 }))
  await page.route('**/api/v1/start/search/suggestions?*', r => r.fulfill({
    headers: { 'X-GoFurry-Content-Mode': 'SFW' }, json: { suggestions: ['fox', 'foxes'] },
  }))
  await page.addInitScript(({ key, values }) => {
    if (localStorage.getItem(key)) return
    localStorage.setItem('gofurry.cookieNotice', 'seen')
    localStorage.setItem('gofurry.start.wallpaper.v1', JSON.stringify({ version: 1, mode: 'off', source: 'official' }))
    localStorage.setItem('gofurry.start.widgets.v1', JSON.stringify({ widgets: ['tools'], layout: 'hidden' }))
    localStorage.setItem(key, JSON.stringify(values))
  }, { key: prefs, values: { ...layout, showWeather: false, showHomepageEntry: false, ...overrides } })
  await page.goto('./')
  await expect(page.locator('[data-start-actions] img')).toBeVisible()
}

test('local format covers midnight, noon and localized dates without seconds', () => {
  const at = (hour: number) => new Date(2026, 11, 22, hour, 5)
  expect(clockText(at(0), 'en', '24h')).toEqual({ time: '00:05', full: 'Tue, Dec 22, 2026', short: 'Tue, Dec 22' })
  expect(clockText(at(0), 'en', '12h').time).toBe('12:05 AM')
  expect(clockText(at(12), 'en', '12h').time).toBe('12:05 PM')
  expect(clockText(at(8), 'zh', '12h')).toEqual({ time: '上午8:05', full: '2026年12月22日 星期二', short: '12月22日 星期二' })
  expect(clockText(at(22), 'zh', '12h').time).toBe('下午10:05')
  expect(clockText(at(22), 'zh', '24h').time).toBe('22:05')
})

test('only resting footprints affect clock tiers and quick access slots', () => {
  for (const [available, mode] of [[600, 'full'], [575, 'short'], [500, 'time']] as const) {
    expect(clockLayout(available, layout, false)).toMatchObject({ mode, field: 360, stack: false })
  }
  expect(clockLayout(328, layout, false)).toMatchObject({ mode: 'time', field: 328, stack: true })
  for (const width of [360, 768, 960, 1440]) {
    const view = { width, height: 720, margin: 16, safeBottom: 0, preferredTop: 190,
      logo: { x: 16, y: 16, width: 0, height: 0 }, actions: { width: 180, height: 40 }, platforms: { width: 0, height: 0 } }
    for (const position of ['top-right', 'middle-right', 'bottom-right', 'follow'] as const) {
      const options = { ...layout, quickPosition: position }
      const bounds = desktopLayout(view, options, {
        layout: 'dock', widgets: ['tools', 'quick-access'], floatingPosition: 'bottom-right', sidebarPosition: 'right',
      }, true)
      expect(bounds.formTop + 48).toBeLessThan(720 - 64 - bounds.edge)
      const grid = quickLayout(bounds, options, 24)
      expect(grid.capacity).toBeGreaterThan(0)
      expect(grid.x + grid.gridWidth).toBeLessThanOrEqual(width)
      if (position === 'follow') expect(grid.y + grid.boxHeight).toBeLessThan(bounds.searchTop)
      else for (let i = 0; i < grid.capacity; ++i) {
        const cell = quickCell(grid, i)!
        expect(quickSlot(grid, cell.gridColumn - 1, cell.gridRow - 1)).toBe(i)
      }
    }
  }
})

test('minute boundaries, resume and timezone changes keep the native input and geometry', async ({ page, context }) => {
  const client = await context.newCDPSession(page)
  await client.send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' })
  await page.clock.install({ time: new Date('2026-12-31T23:59:30Z') })
  await page.clock.pauseAt(new Date('2026-12-31T23:59:59.900Z'))
  await start(page)
  await field(page).fill('keep this')
  const before = await clock(page).boundingBox()
  await expect(clock(page).locator('strong')).toHaveText('23:59')
  await page.clock.fastForward(100)
  await expect(clock(page).locator('strong')).toHaveText('00:00')
  await expect(clock(page)).toContainText('Fri, Jan 1, 2027')
  await page.clock.setSystemTime(new Date('2027-02-01T11:03:20Z'))
  await client.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Shanghai' })
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(clock(page).locator('strong')).toHaveText('19:03')
  await expect(clock(page)).toContainText('Mon, Feb 1, 2027')
  expect(await clock(page).boundingBox()).toEqual(before)
  await expect(field(page)).toHaveValue('keep this')
  await expect(field(page)).toBeFocused()
})

test('a single clock slides with wake, immediate input, upward lists and clean view', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 680 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await start(page, { searchMode: 'typing', quickAccess: true })
  const input = field(page), card = clock(page)
  await expect(input).toBeHidden()
  const node = (await card.elementHandle())!
  const quick = page.locator('[data-quick-access]')
  const before = await quick.boundingBox()
  const rest = (await card.boundingBox())!
  expect(rest.x + rest.width / 2).toBe(480)
  await page.keyboard.type('fox')
  await expect(input).toHaveValue('fox')
  await expect(input).toBeFocused()
  const suggestions = page.locator('[data-search-panel=suggestions]')
  await expect(suggestions).toBeVisible()
  const form = (await page.getByRole('search').boundingBox())!
  const box = (await suggestions.boundingBox())!
  expect(box.y + box.height).toBeLessThan(form.y)
  expect(box.width).toBe(360)
  expect(box.x).toBe(form.x)
  expect(form.y + form.height).toBe(656)
  expect((await card.boundingBox())!.x).toBe(form.x + 370)
  expect(await quick.boundingBox()).toEqual(before)
  await page.keyboard.press('Escape')
  await page.keyboard.type('next')
  await expect(input).toHaveValue('next')
  await page.keyboard.press('Escape')
  await expect(input).toBeHidden()
  await card.click()
  await expect(input).toBeFocused()
  await page.locator('[data-mobile-platform-trigger]').click()
  const engines = (await page.locator('[data-search-panel=platforms]').boundingBox())!
  expect(engines.y + engines.height).toBeLessThan(form.y)
  await page.keyboard.press('Escape')
  await expect(input).toBeHidden()
  await card.press('Space')
  await expect(input).toBeFocused()
  await page.mouse.click(90, 300)
  await expect(input).toBeHidden()
  expect(await node.evaluate(el => el === document.querySelector('[data-search-clock]'))).toBe(true)
  await page.mouse.click(90, 300, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Clean view' }).click()
  await expect(card).toBeHidden()
  await page.keyboard.type('silent')
  await expect(input).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(card).toBeVisible()
})

test('invalid fields fall back independently and Materials is the only palette tab', async ({ page }) => {
  await start(page, { showLogo: null, searchLayout: 'bad', toolbarPosition: 'left', clockFormat: 12, avatarShape: 'round', avatarSize: 40 })
  await expect(page.locator('[data-start-logo]')).toBeVisible()
  await expect(clock(page)).toHaveCount(0)
  await expect(page.locator('[data-start-actions]')).toHaveAttribute('data-start-actions', 'top-right')
  await expect(page.locator('header [data-shape=soft-square]')).toHaveCSS('width', '32px')
  await expect(page.getByRole('search')).toHaveCSS('width', '360px')
  await page.getByRole('button', { name: 'User menu' }).click()
  await page.getByRole('button', { name: 'Preferences', exact: true }).click()
  await expect(page.getByRole('radiogroup', { name: 'Color Theme' })).toBeHidden()
  await page.getByRole('radio', { name: 'Circle', exact: true }).click()
  await page.getByRole('radio', { name: 'Large', exact: true }).click()
  await page.getByRole('radio', { name: 'Settings icon' }).click()
  await expect(page.getByRole('radiogroup', { name: 'Avatar size' })).toHaveCount(0)
  await page.getByRole('radio', { name: 'Avatar', exact: true }).click()
  await page.getByRole('tab', { name: 'Materials' }).click()
  await expect(page.getByRole('radiogroup', { name: 'Color Theme' })).toBeVisible()
  await page.reload()
  await expect(page.locator('header [data-shape=circle]')).toHaveCSS('width', '40px')
})

for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right']) test('toolbar and inward popup anchors at ' + corner, async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 })
  await start(page, { showLogo: true, toolbarPosition: corner, showWeather: true, showHomepageEntry: true })
  const toolbar = page.locator('[data-start-actions]')
  const account = toolbar.locator('[data-shape=circle]')
  const pos = (await account.boundingBox())!
  const left = corner.endsWith('left'), top = corner.startsWith('top')
  expect(pos.x < 480).toBe(left)
  expect(pos.y < 300).toBe(top)
  if (left && top) expect(pos.x).toBeGreaterThan(72)
  for (const target of [account, page.locator('[data-start-weather]'), page.locator('[data-start-homepage]')]) {
    await target.click()
    const popup = page.getByRole('dialog')
    await expect(popup).toHaveAttribute('data-side', top ? 'bottom' : 'top')
    if (target === account) await expect(popup.locator('[data-shape=soft-square]')).toHaveCSS('width', '44px')
    const bounds = (await popup.boundingBox())!
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(960)
    await page.keyboard.press('Escape')
    await expect(popup).toHaveCount(0)
  }
})
