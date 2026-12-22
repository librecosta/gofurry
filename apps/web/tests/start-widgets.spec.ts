import { expect, test, type Page } from '@playwright/test'
import { calculate, displayNumber } from '../../start/src/tools/calculate'
import { parseCandidates, parseInteger, randomDecimalRange, randomInteger } from '../../start/src/tools/random-values'
import { convertUnit, parseQuantity } from '../../start/src/tools/unit-values'
import { readWidgetOrder, sameWidgetSet, toggleWidgetInOrder } from '../../start/src/widget-order'
import { moveSortableItem } from '../../start/src/ui/sort-order'

const storageSuffix = 'INTL'
const english = '/start'
const chinese = '/zh/start'
const key = `gf-widget-rails:${storageSuffix}`
const widgets = '[data-start-widgets]'
const manager = '[data-widget-manager]'
const panel = '[data-widget-panel]'
const trigger = (id: string) => `[data-widget-trigger="${id}"]`

test('widget order rejects unregistered and duplicate IDs, enforces capacity and keeps a stable reorder', () => {
  const registered = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  const order = readWidgetOrder(['b', 'unknown', 'b', null, 'a', 'c', 'd', 'e', 'f', 'g', 'h'], registered)
  expect(order).toEqual(['b', 'a', 'c', 'd', 'e', 'f', 'g'])
  expect(toggleWidgetInOrder(order, 'h', registered)).toBe(order)
  expect(toggleWidgetInOrder(toggleWidgetInOrder(order, 'a', registered), 'h', registered)).toEqual(['b', 'c', 'd', 'e', 'f', 'g', 'h'])
  expect(toggleWidgetInOrder([], 'unknown', registered)).toEqual([])
  expect(moveSortableItem(order, 'b', -1)).toBe(order)
  const moved = moveSortableItem(order, 'b', 1)
  expect(moved.slice(0, 3)).toEqual(['a', 'b', 'c'])
  expect(sameWidgetSet(order, moved)).toBe(true)
  expect(sameWidgetSet(order, ['b', 'b', 'c', 'd', 'e', 'f', 'g'])).toBe(false)
  expect(sameWidgetSet(order, [...order.slice(0, -1), 'h'])).toBe(false)
})

test('tool arithmetic, range and unit boundaries', () => {
  for (const [expression, expected] of [['3 + 2 × (4.5 − 1)', 10], ['-.5 * -4 + 12 / 3 / 2', 4], ['0.1 + 0.2', 0.3]] as const) {
    const result = calculate(expression)
    expect('value' in result && displayNumber(result.value)).toBe(String(expected))
  }
  expect(calculate('1/(3-3)')).toEqual({ error: 'zero' })
  expect(calculate('1e308 * 2')).toEqual({ error: 'overflow' })
  for (const input of ['1+)', '1 2', 'Math.random()', '2**3', '2y3', '3abc', '('.repeat(161)]) expect(calculate(input)).toEqual({ error: 'invalid' })
  expect(parseInteger('1.5', -10, 10)).toBeNull()
  expect(parseInteger('1e2', -100, 100)).toBeNull()
  expect(() => randomInteger(2, 1)).toThrow(RangeError)
  expect(randomInteger(-5, -5)).toBe(-5)
  for (let i = 0; i < 16; i++) expect([-2, -1, 0, 1]).toContain(randomInteger(-2, 1))
  expect(randomDecimalRange('-0.201', '-0.199', 2)).toEqual({ value: '-0.20' })
  expect(randomDecimalRange('0.1000001', '0.1000009', 6)).toEqual({ error: 'range' })
  expect(randomDecimalRange('0.1000001', '0.100001', 6)).toEqual({ value: '0.100001' })
  expect(randomDecimalRange('0.9', '1.1', 0)).toEqual({ value: '1' })
  expect(randomDecimalRange('1000000000.00000001', '1000000000', 6)).toEqual({ error: 'bounds' })
  expect(randomDecimalRange('-1', '1', 1.2)).toEqual({ error: 'places' })
  for (let i = 0; i < 16; i++) {
    const result = randomDecimalRange('-1000000000', '1000000000', 6)
    expect('value' in result && result.value).toMatch(/^-?\d+\.\d{6}$/)
    const value = 'value' in result ? Number(result.value) : NaN
    expect(value).toBeGreaterThanOrEqual(-1_000_000_000)
    expect(value).toBeLessThanOrEqual(1_000_000_000)
  }
  expect(parseCandidates(' A \r\n\nB ')).toEqual(['A', 'B'])
  expect(parseCandidates('   ')).toBeNull()
  expect(parseCandidates('x'.repeat(4001))).toBeNull()
  expect(parseCandidates('a\n'.repeat(101))).toBeNull()
  expect(convertUnit('length', 1, 'mi', 'm')).toBe(1609.344)
  expect(convertUnit('area', 1, 'acre', 'm²')).toBe(4046.8564224)
  expect(convertUnit('mass', 1, 'lb', 'kg')).toBe(0.45359237)
  expect(convertUnit('volume', 1, 'US gal', 'L')).toBe(3.785411784)
  expect(convertUnit('temperature', 212, '°F', '°C')).toBe(100)
  expect(convertUnit('temperature', -40, '°C', '°F')).toBe(-40)
  expect(convertUnit('temperature', 0, 'K', '°C')).toBe(-273.15)
  expect(convertUnit('length', 1e308, 'km', 'mm')).toBeNull()
  expect(parseQuantity('0x10')).toBeNull()
})

async function manage(page: Page, label = 'Widgets') {
  await page.locator('[data-start-settings]').click()
  await page.getByRole('tab', { name: label, exact: true }).click()
  await expect(page.locator('[data-widget-settings]')).toBeVisible()
}

test('one ordered widget list survives layout changes, clearing and later restoration across tabs', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(english)
  const search = page.getByRole('search')
  await expect(search).toBeVisible()
  const initial = await search.boundingBox()
  const tab = await context.newPage()
  await tab.goto(baseURL + english)
  const stage = tab.locator(widgets)
  const order = () => stage.locator('[data-widget-trigger]').evaluateAll(buttons => buttons.map(el => el.getAttribute('data-widget-trigger')))
  await expect.poll(order).toEqual(['tools', 'quick-access'])
  await expect(stage).toHaveAttribute('data-start-widgets', 'dock')
  await expect(tab.locator('[data-widget-manager-trigger], [data-start-tools]')).toHaveCount(0)
  await manage(page)
  const dialog = page.locator('[data-widget-settings]')
  const library = page.locator(manager)
  const entry = dialog.getByRole('button', { name: 'Manage widgets' })
  const choose = (name: string) => dialog.getByRole('radio', { name, exact: true }).click()
  const action = (name: string) => library.getByRole('button', { name, exact: true })
  await expect(dialog.getByRole('switch', { name: 'Magnify on hover' })).toBeChecked()
  await expect(dialog.getByRole('switch', { name: 'Smart collapse' })).not.toBeChecked()
  await expect(dialog.locator('[data-widget-card]')).toHaveCount(0)
  await entry.click()
  await expect(library.getByRole('tab', { name: 'Library' })).toHaveAttribute('aria-selected', 'true')
  const cards = library.locator('[data-widget-card]')
  await expect(cards).toHaveCount(5)
  await action('Remove Quick Access').click()
  await expect.poll(order).toEqual(['tools'])
  await action('Navigation').hover()
  const hook = library.locator('[data-widget-category-preview]')
  await expect(hook).toHaveCSS('opacity', '1')
  await expect(hook).toHaveAttribute('d', /^M2 0 V/)
  const row = (await action('Navigation').boundingBox())!
  await expect.poll(async () => {
    const bounds = (await hook.boundingBox())!
    return bounds.y + bounds.height
  }).toBeCloseTo(row.y + row.height / 2, 0)
  await action('Navigation').click()
  await expect(cards).toHaveCount(3)
  await action('All widgets').click()
  const filter = library.getByRole('searchbox')
  await filter.fill('小工具')
  await expect(cards).toHaveCount(1)
  await expect(cards).toHaveAttribute('data-widget-card', 'tools')
  await filter.fill('missing')
  await expect(library).toContainText('No matching widgets.')
  await filter.fill('ai hub')
  await action('Add AI Hub').click()
  await expect(action('Add AI Hub')).toHaveCount(0)
  await library.getByRole('tab', { name: 'Added' }).click()
  await action('Reorder AI Hub').press('ArrowUp')
  await expect.poll(order).toEqual(['ai-hub', 'tools'])
  await expect(action('Reorder AI Hub')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(entry).toBeFocused()
  await choose('Sidebar')
  await expect(stage).toHaveAttribute('data-edge', 'right')
  await choose('Left')
  await expect(stage).toHaveAttribute('data-edge', 'left')
  await expect(dialog.getByRole('switch')).toHaveCount(2)
  await choose('Dark')
  await expect(stage).toHaveAttribute('data-widget-theme', 'dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await choose('Floating button')
  await expect(stage).toHaveAttribute('data-edge', 'right')
  await choose('Bottom left')
  await expect(stage).toHaveAttribute('data-edge', 'left')
  await expect(dialog.getByRole('switch')).toHaveCount(1)
  await expect(dialog.getByRole('switch', { name: 'Magnify on hover' })).toBeChecked()
  await choose('Hidden')
  await expect(stage).toHaveCount(0)
  await expect(dialog.getByRole('radio')).toHaveCount(4)
  await entry.click()
  await action('Remove Tools').click()
  await page.reload()
  await expect(page.locator(widgets)).toHaveCount(0)
  await manage(page)
  await choose('Dock')
  await expect(dialog.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked()
  await expect.poll(order).toEqual(['ai-hub'])
  await entry.click()
  await action('Remove AI Hub').click()
  await library.getByRole('tab', { name: 'Added' }).click()
  await expect(library).toContainText('No widgets added yet.')
  await page.keyboard.press('Escape')
  await expect(stage).toHaveCount(0)
  await choose('Floating button')
  await expect(stage).toHaveCount(0)
  await entry.click()
  await library.getByRole('tab', { name: 'Library' }).click()
  await action('Add Tools').click()
  await library.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(library).toHaveCount(0)
  await expect(stage).toHaveAttribute('data-edge', 'left')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-start-settings]')).toBeFocused()
  expect(await search.boundingBox()).toEqual(initial)
  expect(await page.evaluate(() => localStorage.getItem('gf-widget-rails:CN'))).toBeNull()
  await tab.close()
})

test('dock magnifies neighboring icons continuously and keeps the open anchor still', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({
    version: 1, widgets: ['ai-hub', 'asset-hub', 'ai-hub', 'unknown', 'game-data-hub'],
  })), key)
  await page.goto(english)
  const items = page.locator('[data-widget-trigger]')
  await expect(items).toHaveCount(4)
  const geometry = () => items.evaluateAll(els => els.map(el => {
    const { width, height, left, bottom, right } = el.getBoundingClientRect()
    return { width, height, left, bottom, right, icon: el.querySelector('svg')!.getBoundingClientRect().width }
  }))
  const before = await geometry()
  const plate = page.locator('[data-widget-plate]')
  const { x, y, width, height } = (await plate.boundingBox())!
  expect([width, height]).toEqual([240, 64])
  await page.mouse.move(x + width / 2, y + height / 2)
  await expect.poll(async () => (await geometry())[1].width).toBeGreaterThan(67)
  const result = await geometry()
  expect(result[1].width).toBeCloseTo(result[2].width, 1)
  expect(result[0].left).toBeLessThan(before[0].left)
  expect(result[3].right).toBeGreaterThan(before[3].right)
  for (const [i, circle] of result.entries()) {
    expect(circle.width).toBeCloseTo(circle.height, 1)
    expect(circle.icon * 2).toBeCloseTo(circle.width, 1)
    expect(circle.bottom).toBeCloseTo(before[i].bottom, 1)
    if (i) expect(circle.left - result[i - 1].right).toBeCloseTo(16, 1)
  }
  await page.mouse.move(x + 26, y + height / 2)
  await expect(page.getByRole('tooltip')).toHaveText('Tools')
  await expect.poll(async () => (await geometry())[0].width).toBeGreaterThan(79)
  const tools = page.locator(trigger('tools'))
  await tools.click()
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  const popup = page.locator(panel)
  await expect(popup).toHaveCSS('opacity', '1')
  const bounds = await popup.boundingBox()
  await popup.hover()
  await expect.poll(geometry).toEqual(before)
  expect(await popup.boundingBox()).toEqual(bounds)
  await page.locator(trigger('ai-hub')).click()
  await expect(popup).toHaveCount(1)
  await expect(popup).toHaveAttribute('data-widget-panel', 'ai-hub')
  await page.locator(trigger('ai-hub')).click()
  await expect(popup).toHaveCount(0)
  await manage(page)
  await page.getByRole('switch', { name: 'Magnify on hover' }).click()
  await page.getByRole('switch', { name: 'Smart collapse' }).click()
  await page.keyboard.press('Escape')
  await page.mouse.move(2, 2)
  const viewport = page.viewportSize()!
  const handle = page.getByRole('button', { name: 'Show widgets' })
  await expect(handle).toHaveAttribute('aria-expanded', 'false')
  await expect(plate).toHaveCSS('height', '12px')
  await page.mouse.move(viewport.width / 2, viewport.height - 2)
  await expect(plate).toHaveCSS('height', '64px')
  // The pointer is still below the expanded dock. It must keep the bar awake.
  await page.waitForTimeout(700)
  await expect(handle).toHaveAttribute('aria-expanded', 'true')
  await tools.hover()
  await expect(page.getByRole('tooltip')).toHaveText('Tools')
  expect(await geometry()).toEqual(before)
  await tools.click()
  await page.mouse.move(2, 2)
  await page.waitForTimeout(900)
  await expect(tools).toBeInViewport({ ratio: 1 })
  await page.mouse.click(2, 2)
  await expect(tools).toBeHidden()
  await expect(plate).toHaveCSS('width', '72px')
  await page.keyboard.press('Tab')
  await handle.focus()
  await expect(tools).toBeFocused()
  await tools.press('Escape')
  await expect(handle).toBeFocused()
  await expect(tools).toBeHidden()
})

test('vertical dock reverses smart collapse and scopes the palette to the bar and its portals', async ({ page }) => {
  await page.addInitScript(key => {
    localStorage.setItem('gofurry.cookieNotice', 'seen')
    localStorage.setItem('gofurry.start.preferences.v1', JSON.stringify({
      themePreference: 'light', colorTheme: 'glacier', startMaterial: 'solid',
    }))
    localStorage.setItem(key, JSON.stringify({
      version: 2, widgets: ['tools', 'ai-hub', 'asset-hub'], layout: 'sidebar', appearance: 'dark', autoHide: true,
    }))
  }, key)
  await page.goto(english)
  const stage = page.locator(widgets)
  await expect(stage).toHaveAttribute('data-widget-theme', 'dark')
  await expect(stage).toHaveAttribute('data-start-color-theme', 'glacier')
  const plate = page.locator('[data-widget-plate]')
  await expect(plate).toHaveCSS('width', '12px')
  const handle = stage.getByRole('button', { name: 'Show widgets' })
  const hub = stage.locator(trigger('ai-hub'))
  const handleBounds = (await handle.boundingBox())!
  const middle = handleBounds.y + handleBounds.height / 2
  await page.mouse.move(handleBounds.x + handleBounds.width / 2, middle)
  await page.mouse.move(handleBounds.x - 22, middle, { steps: 3 })
  await expect(plate).toHaveCSS('width', '64px')
  await expect(hub).toHaveCSS('height', '40px')
  await expect(plate).toHaveCSS('height', '184px')
  const bounds = (await hub.boundingBox())!
  await page.mouse.move(bounds.x + 20, middle + 1)
  await expect.poll(async () => (await hub.boundingBox())!.height).toBeGreaterThan(79)
  const enlarged = (await hub.boundingBox())!
  expect(enlarged.x + enlarged.width).toBeCloseTo(bounds.x + bounds.width, 1)
  await page.mouse.move(20, 200)
  await expect(handle).toHaveAttribute('aria-expanded', 'false')
  await handle.hover()
  await expect(plate).toHaveCSS('width', '64px')
  await stage.locator(trigger('tools')).click()
  await page.locator('[data-tool="units"]').click()
  const nested = page.getByRole('combobox', { name: 'From' })
  await nested.click()
  await expect(page.locator('[data-widget-theme="dark"]').getByRole('listbox')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-widget-panel="units"]')).toBeVisible()
})

test('touch layouts keep every widget accessible, even with smart collapse and reduced motion', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 360, height: 680 }, reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    await page.addInitScript(key => {
      localStorage.setItem('gofurry.cookieNotice', 'seen')
      localStorage.setItem(key, JSON.stringify({ version: 2, autoHide: true, widgets: ['tools', 'ai-hub', 'asset-hub', 'game-data-hub'] }))
    }, key)
    await page.goto(baseURL + english)
    const items = page.locator('[data-widget-trigger]')
    await expect(items).toHaveCount(4)
    await expect(items.first()).toBeHidden()
    await page.getByRole('button', { name: 'Show widgets' }).tap()
    await expect(items.last()).toHaveCSS('width', '40px')
    await expect(items.last()).toBeInViewport({ ratio: 1 })
    await manage(page)
    await page.getByRole('radio', { name: 'Floating button' }).tap()
    await page.keyboard.press('Escape')
    const ball = page.locator(widgets).getByRole('button', { name: /widgets/ })
    const initial = await ball.boundingBox()
    await ball.tap()
    await expect(items).toHaveCount(4)
    expect(await ball.boundingBox()).toEqual(initial)
    const plate = (await page.locator('[data-widget-plate]').boundingBox())!
    const close = (await ball.locator('span').boundingBox())!
    expect(close.width).toBe(40)
    expect(plate.y + plate.height - close.y - close.height).toBe(12)
    expect(close.x - plate.x).toBe(12)
    await items.last().tap()
    await expect(page.locator(panel)).toBeVisible()
    const bounds = (await page.locator(panel).boundingBox())!
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThan(initial!.x)
    await page.keyboard.press('Escape')
    await expect(items.last()).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(items.first()).toBeHidden()
    await expect(ball).toBeFocused()
    await ball.tap()
    await page.touchscreen.tap(12, 106)
    await expect(items.first()).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  } finally { await context.close() }
})

test('tools: calculator accepts typed multiplication and keeps its result and copy feedback stable', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(english, { waitUntil: 'networkidle' })
  const calculator = page.locator('[data-tool="calculator"]')
  await page.locator(trigger('tools')).press('Enter')
  await calculator.press('Enter')
  const calc = page.locator('[data-widget-panel="calculator"]')
  const expression = calc.getByLabel('Expression')
  const result = calc.locator('output')
  const row = result.locator('..')
  const copy = calc.getByRole('button', { name: 'Copy result' })
  await expect(expression).toBeVisible()
  await expect(calc).toHaveCSS('transform', 'none')
  await expect.poll(async () => (await calc.boundingBox())!.y + (await calc.boundingBox())!.height).toBeLessThan((await page.locator(trigger('tools')).boundingBox())!.y)
  await expect(result).toHaveText('—')
  await expect(copy).toBeDisabled()
  await expect(row).toHaveCSS('border-top', /2px dashed/)
  await expect(row).toHaveCSS('border-bottom', /2px dashed/)
  const height = (await row.boundingBox())!.height
  await expression.pressSequentially('4523x23x23X23')
  await expression.press('Enter')
  await expect(result).toHaveText('55031341')
  for (const [input, expected] of [['2x(3+4)', '14'], ['1.5X2', '3'], ['(2+3)x4', '20'], ['3*(4−2)×2', '12']]) {
    await expression.fill(input)
    await expression.press('Enter')
    await expect(result).toHaveText(expected)
  }
  await copy.click()
  await expect(calc.getByText('Copied', { exact: true })).toHaveCount(1)
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('12')
  expect((await row.boundingBox())!.height).toBe(height)
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error('Permission denied') }
  })
  await copy.click()
  await expect(calc.getByText('Could not copy')).toHaveCount(1)
  expect((await row.boundingBox())!.height).toBe(height)
  await page.screenshot({ path: info.outputPath('desktop-calculator.png') })
  await expression.fill('5/0')
  await expression.press('Enter')
  await expect(result).toHaveText('Cannot divide by zero.')
  await expect(copy).toBeDisabled()
  expect((await row.boundingBox())!.height).toBe(height)
  await calc.getByRole('button', { name: 'Backspace' }).click()
  await expect(expression).toHaveValue('5/')
  await calc.getByRole('button', { name: 'Clear' }).click()
  await expect(expression).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(calc).toHaveCount(0)
  await expect(calculator).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator(trigger('tools'))).toBeFocused()
})

test('tools: four random modes retain inputs and only generate on demand', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 320, height: 560 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(english, { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    const original = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = input => {
      if (input instanceof Uint32Array) document.documentElement.dataset.randomDraws = String(Number(document.documentElement.dataset.randomDraws ?? 0) + 1)
      return original(input)
    }
  })
  await page.getByRole('button', { name: 'Got it' }).click()
  await page.locator(trigger('tools')).click()
  await page.locator('[data-tool="calculator"]').click()
  await expect(page.locator('[data-widget-panel="calculator"]')).toBeVisible()
  await page.getByRole('button', { name: 'Back to tools' }).click()
  await page.locator('[data-tool="random"]').click()
  await expect(page.locator(panel)).toHaveCount(1)
  const random = page.locator('[data-widget-panel="random"]')
  const result = random.locator('output')
  const generate = random.getByRole('button', { name: 'Generate', exact: true })
  const reroll = random.getByRole('button', { name: 'Regenerate' })
  const copy = random.getByRole('button', { name: 'Copy result' })
  const tab = (name: string) => random.getByRole('tab', { name, exact: true })
  const tabs = random.getByRole('tablist')
  await expect(tabs.getByRole('tab')).toHaveCount(4)
  const layout = await tabs.getByRole('tab').evaluateAll(items => items.map(item => ({
    y: item.getBoundingClientRect().y, fits: item.scrollWidth <= item.clientWidth,
  })))
  expect(layout.map(item => item.y)).toEqual(Array(4).fill(layout[0].y))
  expect(layout.every(item => item.fits)).toBe(true)
  await expect(tab('Password')).toHaveAttribute('aria-selected', 'true')
  await expect(random.getByRole('checkbox', { name: 'Letters' })).toBeChecked()
  await expect(random.getByRole('checkbox', { name: 'Digits' })).toBeChecked()
  await expect(random.getByRole('checkbox', { name: 'Special characters' })).not.toBeChecked()
  await expect(result).toHaveText('—')
  const length = random.getByRole('slider', { name: 'Password length' })
  const thumb = length.locator('..')
  const track = thumb.locator('..')
  await expect(length).toHaveValue('16')
  await expect(length).toHaveAttribute('min', '1')
  await expect(length).toHaveAttribute('max', '50')
  await expect(track).toHaveCSS('height', '3px')
  await tab('Password').press('Tab')
  await expect(random.getByRole('tabpanel')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(length).toBeFocused()
  await expect(thumb).toHaveCSS('outline-style', 'solid')
  await length.press('Home')
  await expect(length).toHaveValue('1')
  await generate.click()
  await expect(result).toHaveText(/^[A-Za-z0-9]$/)
  await length.press('ArrowRight')
  await expect(length).toHaveValue('2')
  await expect(copy).toBeDisabled()
  const handle = (await thumb.boundingBox())!
  const bar = (await track.boundingBox())!
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down()
  await page.mouse.move(bar.x + bar.width, bar.y + bar.height / 2, { steps: 6 })
  await page.mouse.up()
  await expect(length).toHaveValue('50')
  await random.getByRole('checkbox', { name: 'Letters' }).click()
  await random.getByRole('checkbox', { name: 'Digits' }).press('Space')
  await generate.click()
  await expect(result).toHaveText('Select at least one character type.')
  await random.getByText('#$&', { exact: true }).click()
  await expect(random.getByRole('checkbox', { name: 'Special characters' })).toBeChecked()
  await generate.click()
  const pattern = /^[!@#$%&*+=?_\-]{50}$/
  await expect(result).toHaveText(pattern)
  const first = await result.innerText()
  await copy.click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first)
  for (const action of [copy, reroll]) {
    await expect(action).toHaveCSS('width', '34px')
    await expect(action).toHaveCSS('height', '34px')
    await expect(action.locator('svg')).toHaveAttribute('width', '17')
  }
  await reroll.click()
  await expect(result).toHaveText(pattern)
  await expect(result).not.toHaveText(first)
  expect(await page.locator('html').getAttribute('data-random-draws').then(Number)).toBeGreaterThanOrEqual(100)

  await tab('Password').press('ArrowRight')
  await expect(tab('Number')).toBeFocused()
  const minimum = random.getByLabel('Minimum')
  const maximum = random.getByLabel('Maximum')
  const places = random.getByLabel('Decimal places')
  await expect(places).toHaveValue('0')
  await minimum.fill('-.20')
  await maximum.fill('-.20')
  await places.fill('2')
  await generate.click()
  await expect(result).toHaveText('-0.20')
  await minimum.fill('9.5')
  await generate.click()
  await expect(result).toContainText('No number fits')
  await minimum.fill('NaN')
  await generate.click()
  await expect(result).toContainText('Use numbers')
  await places.fill('7')
  await generate.click()
  await expect(result).toContainText('Enter 0 to 6')
  await tab('Dice').click()
  const sides = random.getByLabel('Sides per die')
  await expect(sides).toHaveValue('6')
  await sides.fill('1')
  await generate.click()
  await expect(result).toContainText('2 to 1,000 sides')
  await sides.fill('137')
  await generate.click()
  const rolls = (await result.innerText()).match(/^(\d+) \+ (\d+) · Total (\d+)$/)!
  expect(rolls).toBeTruthy()
  expect(Number(rolls[1])).toBeGreaterThanOrEqual(1)
  expect(Number(rolls[1])).toBeLessThanOrEqual(137)
  expect(Number(rolls[2])).toBeGreaterThanOrEqual(1)
  expect(Number(rolls[2])).toBeLessThanOrEqual(137)
  expect(Number(rolls[3])).toBe(Number(rolls[1]) + Number(rolls[2]))
  await tab('Pick').click()
  await generate.click()
  await expect(result).toContainText('Enter 1 to 100 candidates')
  const candidates = random.getByLabel('Candidates (one per line)')
  const baseHeight = (await candidates.boundingBox())!.height
  const text = Array.from({ length: 24 }, (_, i) => 'Candidate ' + (i + 1)).join('\n')
  await candidates.fill(text)
  await expect(candidates).toHaveValue(text)
  await expect(candidates).toHaveCSS('border-width', '0px')
  await expect(candidates).toHaveCSS('outline-style', 'none')
  const dimensions = await candidates.evaluate(el => {
    el.scrollTop = el.scrollHeight
    return [el.clientHeight, el.scrollHeight, el.scrollTop]
  })
  expect(dimensions[0]).toBeGreaterThan(baseHeight)
  expect(dimensions[0]).toBeLessThan(dimensions[1])
  expect(dimensions[2]).toBeGreaterThan(0)
  await expect(candidates).toHaveCSS('resize', 'none')
  await expect(candidates).toHaveCSS('scrollbar-width', 'none')
  await generate.click()
  await expect(result).toHaveText(/^Candidate \d+$/)
  await page.screenshot({ path: info.outputPath('mobile-pick.png') })
  await tab('Number').click()
  await expect(places).toHaveValue('7')
  await tab('Pick').click()
  await expect(candidates).toHaveValue(text)
  await tab('Password').click()
  await expect(length).toHaveValue('50')
  await expect(random.getByRole('checkbox', { name: 'Special characters' })).toBeChecked()
  await expect(result).toHaveText('—')
  await expect.poll(async () => Math.abs((await tabs.locator(':scope > span[aria-hidden]').boundingBox())!.x - (await tab('Password').boundingBox())!.x)).toBeLessThan(1)
  await page.screenshot({ path: info.outputPath('mobile-password.png') })
})

test('tools: unit selectors layer above the tool and have independent keyboard dismissal', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 937, height: 380 })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto(english, { waitUntil: 'networkidle' })
  await page.locator(trigger('tools')).click()
  const unitTrigger = page.locator('[data-tool="units"]')
  await unitTrigger.click()
  const units = page.locator('[data-widget-panel="units"]')
  await expect(units.locator('select')).toHaveCount(0)
  await expect(units.getByRole('combobox')).toHaveCount(3)
  const select = (name: string) => units.getByRole('combobox', { name })
  const category = select('Category')
  const list = page.getByRole('listbox')
  await category.press('Enter')
  await expect(list.getByRole('option', { name: 'Length' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(list.getByRole('option', { name: 'Area' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(category).toBeFocused()
  await expect(units).toBeVisible()
  await category.click()
  await list.getByRole('option', { name: 'Temperature' }).click()
  await expect(category).toContainText('Temperature')
  const from = select('From unit')
  const to = select('To unit')
  await from.click()
  await list.getByRole('option', { name: 'K', exact: true }).click()
  await to.press('Enter')
  await expect(list.getByRole('option', { name: '°F' })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(list.getByRole('option', { name: '°C' })).toBeFocused()
  await page.screenshot({ path: info.outputPath('short-unit-select.png') })
  await page.keyboard.press('Enter')
  await expect(to).toContainText('°C')
  await units.getByLabel('Value').fill('273.15')
  await expect(units.locator('output')).toHaveText('0 °C')
  await units.getByRole('button', { name: 'Swap units' }).click()
  await units.getByLabel('Value').fill('100')
  await expect(units.locator('output')).toHaveText('373.15 K')
  await units.getByRole('button', { name: 'Copy result' }).click()
  await expect(units.getByText('Copied', { exact: true })).toHaveCount(1)
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('373.15 K')
  await page.keyboard.press('Escape')
  await expect(units).toHaveCount(0)
  await expect(unitTrigger).toBeFocused()
})

test('tools: Chinese tabs and nested selectors fit a touch viewport', async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 375, height: 667 }, colorScheme: 'dark', reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    await page.goto(baseURL + chinese)
    await page.getByRole('button', { name: '知道了' }).tap()
    await page.locator(trigger('tools')).tap()
    await page.locator('[data-tool="random"]').tap()
    const random = page.locator('[data-widget-panel="random"]')
    await expect(random.getByRole('tab')).toHaveText(['随机密码', '随机数', '掷骰子', '随机抽取'])
    const length = random.getByRole('slider', { name: '密码长度' })
    await length.locator('../..').tap({ position: { x: 1, y: 1 } })
    await expect(length).toHaveValue('1')
    await random.getByRole('tab', { name: '随机抽取' }).tap()
    await expect(random.getByLabel('候选项（每行一项）')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.locator('[data-tool="units"]').tap()
    const units = page.locator('[data-widget-panel="units"]')
    const from = units.getByRole('combobox', { name: '来源单位' })
    await from.tap()
    const list = page.getByRole('listbox')
    await expect(list.getByRole('option')).toHaveCount(8)
    const bounds = (await list.boundingBox())!
    expect(bounds.x).toBeGreaterThanOrEqual(0)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(375)
    const popup = list.locator('..')
    const height = await popup.evaluate(element => [element.clientHeight, element.scrollHeight])
    expect(height[1]).toBeGreaterThan(height[0])
    await list.getByRole('option', { name: 'mi', exact: true }).tap()
    await expect(from).toContainText('mi')
    await expect(units.locator('output')).toHaveText('160934.4 cm')
    await page.screenshot({ path: info.outputPath('mobile-unit-converter.png') })
    await page.goto(baseURL + '/')
    await expect(page.locator('html')).toHaveAttribute('data-product', 'main')
    await expect(page.locator('[data-start-page]')).toHaveCount(0)
    const gauge = page.locator('[data-document-scroll-gauge]')
    await expect(gauge).toHaveCount(1)
    await expect(page.locator('html')).toHaveCSS('scrollbar-width', 'none')
  } finally { await context.close() }
})

test('AI Hub loads on demand and uses ten direct official links without feeding quick access', async ({ page, context, baseURL }) => {
  const hosts = ['chatgpt.com', 'claude.ai', 'gemini.google.com', 'chat.deepseek.com', 'www.perplexity.ai', 'grok.com',
    'www.doubao.com', 'www.kimi.com', 'chat.qwen.ai', 'yuanbao.tencent.com']
  const outbound: string[] = []
  const assets: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (hosts.includes(url.hostname)) outbound.push(url.hostname)
    if (url.pathname.endsWith('.js')) assets.push(url.pathname)
  })
  await context.addCookies([{ name: `gf-quick-access-${storageSuffix}`, value: '1', url: baseURL! }])
  await page.addInitScript(storageKey => localStorage.setItem(storageKey, JSON.stringify({
    version: 1, leftEnabled: true, rightEnabled: true, widgets: ['ai-hub'],
  })), key)
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(english, { waitUntil: 'networkidle' })
  expect(assets.filter(url => /\/(calculator|units|random|ai-hub)-/.test(url))).toEqual([])
  const hubTrigger = page.locator(trigger('ai-hub'))
  await hubTrigger.click()
  const hub = page.locator('[data-widget-panel="ai-hub"]')
  await expect(hub.getByRole('link')).toHaveCount(10)
  const icons = hub.locator('img')
  await expect(icons).toHaveCount(10)
  await expect.poll(() => icons.evaluateAll(elements => elements.every(el => {
    const image = el as HTMLImageElement
    return image.complete && image.naturalWidth > 0 && (image.src.startsWith('data:image/webp;') || new URL(image.src).origin === location.origin)
      && image.width === 24 && image.height === 24 && getComputedStyle(image).objectFit === 'contain'
  }))).toBe(true)
  expect(assets.some(url => /\/ai-hub-/.test(url))).toBe(true)
  const bounds = (await hub.boundingBox())!
  expect(bounds.y + bounds.height).toBeLessThan((await hubTrigger.boundingBox())!.y)
  expect(outbound).toEqual([])
  expect(await hub.getByRole('link').evaluateAll(links => links.map(link => [link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel')])))
    .toEqual(hosts.map(host => [`https://${host}/`, '_blank', 'noopener noreferrer']))
  await context.route('https://chatgpt.com/**', route => route.fulfill({ body: 'Official destination test' }))
  const [opened] = await Promise.all([page.waitForEvent('popup'), hub.getByRole('link', { name: 'ChatGPT' }).click()])
  await opened.waitForLoadState()
  expect(opened.url()).toBe('https://chatgpt.com/')
  expect(await opened.evaluate(() => [document.referrer, window.opener])).toEqual(['', null])
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), `gf-quick-access:${storageSuffix}`)).toBeNull()
  await opened.close()
})

test('new navigation hubs preserve legacy installs, load local icons on demand and persist drag order', async ({ page, baseURL }, info) => {
  test.setTimeout(60_000)
  const hubs = [
    ['asset-hub', 'Asset Hub', [
      ['Pixabay', 'https://pixabay.com/'],
      ['Pexels', 'https://www.pexels.com/'],
      ['Poly Haven', 'https://polyhaven.com/'],
      ['ambientCG', 'https://ambientcg.com/'],
      ['Kenney', 'https://kenney.nl/assets'],
      ['Quaternius', 'https://quaternius.com/'],
      ['OpenGameArt', 'https://opengameart.org/'],
      ['Freesound', 'https://freesound.org/'],
    ]],
    ['game-data-hub', 'Game Data Hub', [
      ['Video Game Insights', 'https://app.sensortower.com/vgi'],
      ['SteamDB', 'https://steamdb.info/'],
      ['PlayTracker', 'https://playtracker.net/insight/'],
      ['Gamalytic', 'https://gamalytic.com/'],
      ['PCGamingWiki', 'https://www.pcgamingwiki.com/'],
    ]],
  ] as const
  const requested: string[] = []
  page.on('request', request => { requested.push(request.url()) })
  const localIcons = () => requested.filter(request => {
    const url = new URL(request)
    return url.origin === baseURL && url.pathname.startsWith('/start/assets/') && url.pathname.endsWith('.webp')
  })
  await page.addInitScript(storageKey => {
    if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify({
      version: 1, leftEnabled: true, rightEnabled: true, widgets: ['ai-hub'],
    }))
  }, key)
  await page.goto(english)
  const order = () => page.locator(widgets).locator('[data-widget-trigger]').evaluateAll(buttons =>
    buttons.map(button => button.getAttribute('data-widget-trigger')))
  await expect.poll(order).toEqual(['tools', 'ai-hub'])
  await manage(page)
  await page.getByRole('button', { name: 'Manage widgets' }).click()
  const dialog = page.locator(manager)
  await expect(dialog.getByRole('button', { name: /^Add / })).toHaveCount(2)
  for (const [, title] of hubs) await dialog.getByRole('button', { name: `Add ${title}` }).click()
  const added = ['tools', 'ai-hub', ...hubs.map(([id]) => id)]
  await expect.poll(order).toEqual(added)
  expect(requested.some(url => /\/(asset-hub|game-data-hub)-[^/]+\.js$/.test(url))).toBe(false)
  expect(localIcons()).toEqual([])
  await expect(dialog.getByRole('button', { name: /^Add / })).toHaveCount(0)
  await dialog.getByRole('tab', { name: 'Added' }).click()
  const handle = dialog.getByRole('button', { name: 'Reorder Game Data Hub' })
  await handle.hover()
  const first = (await dialog.getByRole('button', { name: 'Reorder AI Hub' }).boundingBox())!
  await page.mouse.down()
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2 - 8, { steps: 18 })
  await page.mouse.up()
  const reordered = ['tools', 'game-data-hub', 'ai-hub', 'asset-hub']
  await expect.poll(order).toEqual(reordered)
  await page.reload()
  await expect.poll(order).toEqual(reordered)
  expect(localIcons()).toEqual([])

  for (const [id, title, destinations] of hubs) {
    await page.locator(trigger(id)).click()
    const nav = page.getByRole('navigation', { name: title })
    await expect(nav.getByRole('link')).toHaveText(destinations.map(([name]) => name))
    expect(await nav.getByRole('link').evaluateAll(links => links.map(link =>
      [link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel')])))
      .toEqual(destinations.map(([, href]) => [href, '_blank', 'noopener noreferrer']))
    await expect.poll(() => nav.locator('img').evaluateAll(images => images.filter(element => {
      const image = element as HTMLImageElement
      return image.complete && image.naturalWidth > 0 && new URL(image.src).origin === location.origin
        && image.width === 24 && image.height === 24 && getComputedStyle(image).objectFit === 'contain'
    }).length)).toBe(destinations.length)
    const iconURLs = await nav.locator('img').evaluateAll(images => images.map(element => (element as HTMLImageElement).src))
    for (const url of iconURLs) expect(requested.filter(request => request === url)).toHaveLength(1)
    await page.keyboard.press('Escape')
    await expect(nav).toHaveCount(0)
  }
  expect(requested.some(url => /(^|\.)favicon\.im$/.test(new URL(url).hostname))).toBe(false)

  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto(chinese)
  await page.getByRole('button', { name: '知道了' }).click()
  await expect.poll(order).toEqual(reordered)
  await page.locator(trigger('game-data-hub')).click()
  await expect(page.getByRole('navigation', { name: 'Game Data Hub' }).getByRole('link')).toHaveCount(5)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  await page.screenshot({ path: info.outputPath('mobile-game-data-hub.png') })
  await page.keyboard.press('Escape')
  await manage(page, '组件')
  await page.getByRole('button', { name: '管理组件' }).click()
  await expect(dialog.getByRole('heading', { name: '小工具' })).toBeVisible()
  for (const id of reordered) {
    const name = id === 'tools' ? '小工具' : id === 'ai-hub' ? 'AI Hub' : hubs.find(([hub]) => hub === id)![1]
    await dialog.getByRole('button', { name: `移除 ${name}` }).click()
    await expect(page.locator(trigger(id))).toHaveCount(0)
  }
})

test('a rejected tool module shows a recovery action and can load after refresh', async ({ page }) => {
  let blocked = true
  let failures = 0
  await page.route(/\/assets\/calculator-[^/]+\.js$/, route => {
    if (!blocked) return route.continue()
    failures++
    return route.abort()
  })
  await page.goto(english, { waitUntil: 'networkidle' })
  const calculator = page.locator('[data-tool="calculator"]')
  const surface = page.locator('[data-widget-panel="calculator"]')
  await page.locator(trigger('tools')).click()
  await calculator.click()
  await expect(surface.getByRole('alert')).toContainText('Could not load')
  await expect(surface.getByRole('status')).toHaveCount(0)
  expect(failures).toBeGreaterThan(0)
  blocked = false
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), surface.getByRole('button', { name: 'Refresh page' }).click()])
  await page.locator(trigger('tools')).click()
  await calculator.click()
  await expect(surface.getByRole('textbox', { name: 'Expression' })).toBeVisible()
})

test('invalid storage restores defaults and denied storage still supports widgets in memory', async ({ page, browser, baseURL }) => {
  await page.addInitScript(storageKey => localStorage.setItem(storageKey, '{bad'), key)
  await page.goto(english, { waitUntil: 'networkidle' })
  await expect(page.locator(trigger('tools'))).toBeVisible()
  await expect(page.locator(widgets).getByRole('button')).toHaveCount(2)

  const context = await browser.newContext()
  try {
    const blocked = await context.newPage()
    await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage denied', 'SecurityError') },
    }))
    await blocked.goto(baseURL + english, { waitUntil: 'networkidle' })
    await manage(blocked)
    await blocked.getByRole('button', { name: 'Manage widgets' }).click()
    await blocked.getByRole('button', { name: 'Add AI Hub' }).click()
    await blocked.keyboard.press('Escape')
    await blocked.keyboard.press('Escape')
    await expect(blocked.locator(trigger('ai-hub'))).toBeVisible()
  } finally { await context.close() }
})
