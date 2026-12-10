import { expect, test } from '@playwright/test'
import { calculate, displayNumber } from '../src/start/tools/calculate'
import { parseCandidates, parseInteger, randomDecimalRange, randomInteger } from '../src/start/tools/random-values'
import { convertUnit, parseQuantity } from '../src/start/tools/unit-values'
import { readWidgetOrder, sameWidgetSet, toggleWidgetInOrder } from '../src/start/widget-order'
import { moveSortableItem } from '../src/start/ui/sort-order'
import { sampleMotion } from './motion'

const region = process.env.WEB_REGION === 'INTL' ? 'INTL' : 'CN'
const english = region === 'CN' ? '/en/start' : '/start'
const chinese = region === 'CN' ? '/start' : '/zh/start'
const key = `gf-widget-rails:${region}`
const tools = '[data-start-tools]'
const widgets = '[data-start-widgets]'
const manager = '[data-widget-manager]'
const managerTrigger = '[data-widget-manager-trigger]'
const panel = '[data-rail-panel]'
const trigger = (id: string) => `[data-rail-trigger="${id}"]`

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

test('official tool arithmetic, range and unit boundaries', () => {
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

test('desktop rails and manager keep search in place, manage AI Hub and synchronize regional state', async ({ page, context, baseURL }, info) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error' && /hydrat|react error #(418|423)/i.test(message.text())) errors.push(message.text())
  })
  await page.goto(english)
  await expect(page.locator('html')).toHaveCSS('scrollbar-width', 'none')
  const search = page.getByRole('search')
  const initial = await search.boundingBox()
  await expect(page.locator(tools).getByRole('button')).toHaveCount(3)
  expect(await page.locator(tools).getByRole('button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label'))))
    .toEqual(['Calculator', 'Random tools', 'Unit converter'])
  await expect(page.locator(widgets).getByRole('button')).toHaveCount(1)
  const left = (await page.locator(trigger('calculator')).boundingBox())!
  const right = (await page.locator(managerTrigger).boundingBox())!
  expect(left.x).toBeLessThan(30)
  expect(right.x + right.width).toBeGreaterThan(1410)
  expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([1440, 900])

  const tab = await context.newPage()
  await tab.goto(english)
  await expect(tab.locator(managerTrigger)).toBeVisible()
  await page.locator(managerTrigger).click()
  const dialog = page.locator(manager)
  await expect(dialog.getByRole('tab', { name: 'Library' })).toHaveAttribute('aria-selected', 'true')
  const input = dialog.getByRole('searchbox', { name: 'Search widgets' })
  const card = dialog.locator('[data-widget-card="ai-hub"]')
  expect((await input.boundingBox())!.x).toBeLessThan((await card.boundingBox())!.x)
  await expect(dialog.locator('[data-widget-card]')).toHaveCount(3)
  const categoryRail = dialog.getByRole('group', { name: 'Widget categories' })
  const all = categoryRail.getByRole('button', { name: 'All widgets' })
  const navigation = categoryRail.getByRole('button', { name: 'Navigation', exact: true })
  const activeHook = categoryRail.locator('[data-widget-category-active]')
  const previewHook = categoryRail.locator('[data-widget-category-preview]')
  await expect(categoryRail.getByRole('button')).toHaveCount(2)
  await expect(categoryRail.locator('line')).toHaveCSS('stroke-dasharray', '2px, 2px')
  const initialHook = await activeHook.getAttribute('d')
  await navigation.hover()
  await expect(previewHook).toHaveCSS('opacity', '1')
  expect(await activeHook.getAttribute('d')).toBe(initialHook)
  await input.hover()
  await expect(previewHook).toHaveCSS('opacity', '0')
  await all.press('ArrowDown')
  await expect(navigation).toBeFocused()
  await expect(navigation).toHaveCSS('outline-style', 'solid')
  await expect(previewHook).toHaveCSS('opacity', '1')
  await expect(all).toHaveAttribute('aria-pressed', 'true')
  await input.fill('unmatched')
  await expect(dialog.getByText('No matching widgets.')).toBeVisible()
  await input.fill('aI hUb')
  await dialog.getByRole('tab', { name: 'Added' }).click()
  await expect(dialog.getByText('No widgets added yet.')).toBeVisible()
  await navigation.click()
  await expect(navigation).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => activeHook.getAttribute('d')).not.toBe(initialHook)
  await expect(dialog.getByRole('tab', { name: 'Library' })).toHaveAttribute('aria-selected', 'true')
  const add = card.getByRole('button', { name: 'Add AI Hub' })
  const [cardBox, addBox] = await Promise.all([card.boundingBox(), add.boundingBox()])
  expect(addBox!.x - cardBox!.x).toBeCloseTo(cardBox!.x + cardBox!.width - addBox!.x - addBox!.width, 0)
  expect(addBox!.width).toBeGreaterThan(cardBox!.width * 0.8)
  expect((await dialog.boundingBox())!.height).toBeLessThan(320)
  await add.click()
  await expect(card.getByRole('img', { name: 'Added' })).toBeVisible()
  await expect(tab.locator(trigger('ai-hub'))).toBeVisible()
  await page.screenshot({ path: info.outputPath('desktop-widget-manager.png') })
  await dialog.getByRole('tab', { name: 'Added' }).click()
  await expect(dialog.getByRole('tabpanel')).toHaveCount(1)
  const addedPanel = dialog.getByRole('tabpanel')
  await expect(addedPanel.getByRole('button')).toHaveCount(1)
  const remove = addedPanel.getByRole('button', { name: 'Remove AI Hub' })
  await expect(remove).toBeVisible()
  await expect(remove).toHaveText('')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator(managerTrigger)).toBeFocused()
  await expect(page.locator(widgets).getByRole('button').nth(0)).toHaveAccessibleName('AI Hub')
  await expect(page.locator(widgets).getByRole('button').nth(1)).toHaveAccessibleName('Manage widgets')
  expect(await search.boundingBox()).toEqual(initial)
  await page.screenshot({ path: info.outputPath('desktop-rails.png') })

  await page.locator('[data-start-settings]').click()
  await page.getByRole('tab', { name: 'Advanced' }).click()
  const leftSwitch = page.getByRole('switch', { name: 'Show official tools' })
  const rightSwitch = page.getByRole('switch', { name: 'Show widget rail' })
  await expect(page.getByRole('switch', { name: 'Show Set as homepage shortcut' })).toBeChecked()
  await leftSwitch.click()
  await expect(tab.locator(tools)).toHaveCount(0)
  await expect(tab.locator(trigger('ai-hub'))).toBeVisible()
  await rightSwitch.click()
  await expect(tab.locator(widgets)).toHaveCount(0)
  await leftSwitch.click()
  await expect(tab.locator(tools)).toBeVisible()
  await rightSwitch.click()
  await expect(tab.locator(trigger('ai-hub'))).toBeVisible()
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.locator(trigger('ai-hub'))).toBeVisible()
  const other = region === 'CN' ? 'INTL' : 'CN'
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), `gf-widget-rails:${other}`)).toBeNull()
  await page.locator(managerTrigger).click()
  await dialog.getByRole('tab', { name: 'Added' }).click()
  await dialog.getByRole('tabpanel').getByRole('button', { name: 'Remove AI Hub' }).click()
  await expect(tab.locator(trigger('ai-hub'))).toHaveCount(0)
  expect(errors).toEqual([])
  await tab.close()
  expect(baseURL).toBeTruthy()
})

test('mobile rails stack below quick access and grow the whole page on short screens', async ({ page, context, baseURL }, info) => {
  await context.addCookies([{ name: `gf-quick-access-${region}`, value: '1', url: baseURL! }])
  await page.addInitScript(storageKey => localStorage.setItem(storageKey, JSON.stringify({
    version: 1, leftEnabled: true, rightEnabled: true, widgets: ['fake', 'ai-hub', 'ai-hub'],
  })), key)
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.goto(chinese, { waitUntil: 'networkidle' })
  for (const [width, height] of [[320, 280], [375, 667], [390, 620], [768, 640], [937, 380]]) {
    await page.setViewportSize({ width, height })
    const official = (await page.locator(tools).boundingBox())!
    const self = (await page.locator(widgets).boundingBox())!
    const search = (await page.locator('[data-start-search]').boundingBox())!
    expect(official.y).toBeGreaterThanOrEqual(search.y + search.height)
    expect(self.y).toBeGreaterThan(official.y + official.height)
    await expect(page.locator(widgets).getByRole('button')).toHaveCount(2)
    // A viewport resize can reflow and adjust scroll between browser calls.
    // Compare the row and button geometry from the same layout frame.
    const row = await page.locator(widgets).evaluate(rail => ({
      y: rail.getBoundingClientRect().y,
      buttons: Array.from(rail.querySelectorAll('button'), button => {
        const { x, y, width } = button.getBoundingClientRect()
        return { x, y, width }
      }),
    }))
    for (const bounds of row.buttons) {
      expect(bounds.x).toBeGreaterThanOrEqual(0)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
      expect(bounds.y).toBe(row.y)
    }
    await expect(page.locator('html')).toHaveCSS('scrollbar-width', 'none')
    expect(await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth, window.scrollX])).toEqual([width, width, 0])
    if (region === 'CN') expect((await page.locator('[data-start-filing]').boundingBox())!.y).toBeGreaterThan(self.y + self.height)
    if (height === 280) {
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(height)
      await page.mouse.move(width / 2, height - 10)
      await page.mouse.wheel(0, height)
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
      await page.locator(managerTrigger).scrollIntoViewIfNeeded()
      expect(await page.locator('[data-start-background]').evaluate(element => {
        const { x, y, width, height } = element.getBoundingClientRect()
        return [x, y, width, height]
      })).toEqual([0, 0, width, height])
    }
    if (region === 'CN' && height === 380) {
      const filing = page.locator('[data-start-filing]')
      await filing.scrollIntoViewIfNeeded()
      const bounds = (await filing.boundingBox())!
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(height + 1)
      expect(await page.evaluate(() => window.scrollX)).toBe(0)
    }
  }
  await page.setViewportSize({ width: 375, height: 667 })
  await page.locator(trigger('ai-hub')).click()
  const hub = page.locator(panel)
  await expect(hub.getByRole('link')).toHaveCount(10)
  const bounds = (await hub.boundingBox())!
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(375)
  expect(bounds.y + bounds.height).toBeCloseTo(659, 0)
  await page.screenshot({ path: info.outputPath('mobile-ai-hub.png') })
  await page.keyboard.press('Escape')
  await expect(page.locator(trigger('ai-hub'))).toBeFocused()
  await page.locator(managerTrigger).click()
  const dialog = page.locator(manager)
  const search = (await dialog.getByRole('searchbox', { name: '搜索组件' }).boundingBox())!
  const tab = (await dialog.getByRole('tab', { name: '组件库' }).boundingBox())!
  expect(tab.y).toBeGreaterThan(search.y + search.height)
  const bounds375 = (await dialog.boundingBox())!
  expect(bounds375.x).toBeGreaterThanOrEqual(0)
  expect(bounds375.x + bounds375.width).toBeLessThanOrEqual(375)
  const activeHook = dialog.locator('[data-widget-category-active]')
  const initialHook = await activeHook.getAttribute('d')
  await dialog.getByRole('button', { name: '导航', exact: true }).click()
  expect(await activeHook.getAttribute('d')).not.toBe(initialHook)
  await page.screenshot({ path: info.outputPath('mobile-widget-manager.png') })
})

test('official tools: calculator accepts typed multiplication and keeps its result and copy feedback stable', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(english, { waitUntil: 'networkidle' })
  const calculator = page.locator(trigger('calculator'))
  await calculator.press('Enter')
  const calc = page.locator('[data-rail-panel="calculator"]')
  const expression = calc.getByLabel('Expression')
  const result = calc.locator('output')
  const row = result.locator('..')
  const copy = calc.getByRole('button', { name: 'Copy result' })
  expect((await calc.boundingBox())!.x).toBeGreaterThan((await calculator.boundingBox())!.x + (await calculator.boundingBox())!.width)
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
})

test('official tools: four random modes retain inputs and only generate on demand', async ({ page, context }, info) => {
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
  await page.locator(trigger('calculator')).click()
  await expect(page.locator('[data-rail-panel="calculator"]')).toBeVisible()
  await page.locator(trigger('random')).click()
  await expect(page.locator(panel)).toHaveCount(1)
  const random = page.locator('[data-rail-panel="random"]')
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

test('official tools: unit selectors layer above the tool and have independent keyboard dismissal', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 937, height: 380 })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto(english, { waitUntil: 'networkidle' })
  const unitTrigger = page.locator(trigger('units'))
  await unitTrigger.click()
  const units = page.locator('[data-rail-panel="units"]')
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

test('official tools: Chinese tabs and nested selectors fit a touch viewport', async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 375, height: 667 }, colorScheme: 'dark', reducedMotion: 'reduce' })
  try {
    const page = await context.newPage()
    await page.goto(baseURL + chinese)
    await page.locator(trigger('random')).tap()
    const random = page.locator('[data-rail-panel="random"]')
    await expect(random.getByRole('tab')).toHaveText(['随机密码', '随机数', '掷骰子', '随机抽取'])
    const length = random.getByRole('slider', { name: '密码长度' })
    await length.locator('../..').tap({ position: { x: 1, y: 1 } })
    await expect(length).toHaveValue('1')
    await random.getByRole('tab', { name: '随机抽取' }).tap()
    await expect(random.getByLabel('候选项（每行一项）')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.locator(trigger('units')).tap()
    const units = page.locator('[data-rail-panel="units"]')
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
  await context.addCookies([{ name: `gf-quick-access-${region}`, value: '1', url: baseURL! }])
  await page.addInitScript(storageKey => localStorage.setItem(storageKey, JSON.stringify({
    version: 1, leftEnabled: true, rightEnabled: true, widgets: ['ai-hub'],
  })), key)
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(english, { waitUntil: 'networkidle' })
  expect(assets.filter(url => /\/(calculator|units|random|ai-hub)-/.test(url))).toEqual([])
  const hubTrigger = page.locator(trigger('ai-hub'))
  await hubTrigger.click()
  const hub = page.locator('[data-rail-panel="ai-hub"]')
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
  expect(bounds.x + bounds.width).toBeLessThan((await hubTrigger.boundingBox())!.x)
  expect(outbound).toEqual([])
  expect(await hub.getByRole('link').evaluateAll(links => links.map(link => [link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel')])))
    .toEqual(hosts.map(host => [`https://${host}/`, '_blank', 'noopener noreferrer']))
  await context.route('https://chatgpt.com/**', route => route.fulfill({ body: 'Official destination test' }))
  const [opened] = await Promise.all([page.waitForEvent('popup'), hub.getByRole('link', { name: 'ChatGPT' }).click()])
  await opened.waitForLoadState()
  expect(opened.url()).toBe('https://chatgpt.com/')
  expect(await opened.evaluate(() => [document.referrer, window.opener])).toEqual(['', null])
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), `gf-quick-access:${region}`)).toBeNull()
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
    return url.origin === baseURL && url.pathname.startsWith('/assets/') && url.pathname.endsWith('.webp')
  })
  await page.addInitScript(storageKey => {
    if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify({
      version: 1, leftEnabled: true, rightEnabled: true, widgets: ['ai-hub'],
    }))
  }, key)
  await page.goto(english)
  const order = () => page.locator(widgets).locator('[data-rail-trigger]').evaluateAll(buttons =>
    buttons.map(button => button.getAttribute('data-rail-trigger')))
  await expect.poll(order).toEqual(['ai-hub'])
  await page.locator(managerTrigger).click()
  const dialog = page.locator(manager)
  await expect(dialog.locator('[data-widget-card] h3')).toHaveText(['AI Hub', ...hubs.map(([, title]) => title)])
  for (const [, title] of hubs) await dialog.getByRole('button', { name: `Add ${title}` }).click()
  const added = ['ai-hub', ...hubs.map(([id]) => id)]
  await expect.poll(order).toEqual(added)
  expect(requested.some(url => /\/(asset-hub|game-data-hub)-[^/]+\.js$/.test(url))).toBe(false)
  expect(localIcons()).toEqual([])
  await dialog.getByRole('tab', { name: 'Added' }).click()
  const first = (await dialog.getByRole('button', { name: 'Reorder AI Hub' }).boundingBox())!
  const last = (await dialog.getByRole('button', { name: 'Reorder Game Data Hub' }).boundingBox())!
  await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2)
  await page.mouse.down()
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2 - 8, { steps: 18 })
  await page.mouse.up()
  const reordered = ['game-data-hub', 'ai-hub', 'asset-hub']
  await expect.poll(order).toEqual(reordered)
  await page.reload()
  await expect.poll(order).toEqual(reordered)
  expect(localIcons()).toEqual([])

  for (const [id, title, destinations] of hubs) {
    await page.locator(trigger(id)).click()
    const nav = page.getByRole('navigation', { name: title })
    await expect(nav.getByRole('link')).toHaveText(destinations.map(([name]) => name))
    expect(await nav.getByRole('link').evaluateAll(links => links.map(link =>
      [link.getAttribute('href'), link.getAttribute('target'), link.getAttribute('rel'), link.hasAttribute('data-quick-ignore')])))
      .toEqual(destinations.map(([, href]) => [href, '_blank', 'noopener noreferrer', true]))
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
  await expect.poll(order).toEqual(reordered)
  await page.locator(trigger('game-data-hub')).click()
  await expect(page.getByRole('navigation', { name: 'Game Data Hub' }).getByRole('link')).toHaveCount(5)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  await page.screenshot({ path: info.outputPath('mobile-game-data-hub.png') })
  await page.keyboard.press('Escape')
  await page.locator(managerTrigger).click()
  await dialog.getByRole('tab', { name: '已添加' }).click()
  for (const id of reordered) {
    const name = id === 'ai-hub' ? 'AI Hub' : hubs.find(([hub]) => hub === id)![1]
    await dialog.getByRole('button', { name: `移除 ${name}` }).click()
    await expect(page.locator(trigger(id))).toHaveCount(0)
  }
})

test('cold tool and manager panels show compact loading, then reveal content without loading on reopen', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.addInitScript(storageKey => localStorage.setItem(storageKey, JSON.stringify({
    version: 1, leftEnabled: true, rightEnabled: true, widgets: ['ai-hub', 'asset-hub', 'game-data-hub'],
  })), key)
  await page.goto(english, { waitUntil: 'networkidle' })
  for (const [module, id, title, content] of [
    ['calculator', 'calculator', 'Calculator', 'input'],
    ['random', 'random', 'Random tools', '[role=tablist]'],
    ['units', 'units', 'Unit converter', '[role=combobox]'],
    ['ai-hub', 'ai-hub', 'AI Hub', 'nav'],
    ['asset-hub', 'asset-hub', 'Asset Hub', 'nav'],
    ['game-data-hub', 'game-data-hub', 'Game Data Hub', 'nav'],
    ['widget-manager', 'manager', 'Manage widgets', '[role=tablist]'],
  ] as const) {
    if (id === 'manager') await page.emulateMedia({ reducedMotion: 'reduce' })
    const moduleURL = new RegExp(`/assets/${module}-[^/]+\\.js$`)
    let release = () => {}
    const hold = new Promise<void>(resolve => { release = resolve })
    let requests = 0
    await page.route(moduleURL, async route => { requests++; await hold; await route.continue() })
    const opener = page.locator(id === 'manager' ? managerTrigger : trigger(id))
    const surface = page.locator(id === 'manager' ? manager : `[data-rail-panel="${id}"]`)
    try {
      await opener.click()
      await expect(surface.getByRole('heading', { name: title })).toBeVisible()
      const loading = surface.getByRole('status').filter({ hasText: 'Loading…' })
      await expect(loading).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      expect((await loading.boundingBox())!.height).toBeLessThan(48)
      expect((await surface.boundingBox())!.height).toBeLessThan(140)
      expect(requests).toBe(1)
      if (id === 'manager') await expect(loading.locator('span')).toHaveCSS('transform', 'none')
      if (id === 'calculator') {
        const [frames] = await Promise.all([sampleMotion(surface, 720), release()])
        const [first, last] = [frames[0].h, frames.at(-1)!.h]
        expect(frames.filter(frame => frame.h > first + 5 && frame.h < last - 5).length).toBeGreaterThan(1)
      } else release()
      await expect(surface.locator(content).first()).toBeVisible()
      await expect(loading).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(surface).toHaveCount(0)
      await expect(opener).toBeFocused()
      await opener.click()
      await expect(surface.locator(content).first()).toBeVisible()
      await expect(loading).toHaveCount(0)
      expect(requests).toBe(1)
      await page.keyboard.press('Escape')
      await expect(surface).toHaveCount(0)
    } finally {
      release()
      await page.unroute(moduleURL)
    }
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
  const calculator = page.locator(trigger('calculator'))
  const surface = page.locator('[data-rail-panel="calculator"]')
  await calculator.click()
  await expect(surface.getByRole('alert')).toContainText('Could not load')
  await expect(surface.getByRole('status')).toHaveCount(0)
  expect(failures).toBeGreaterThan(0)
  blocked = false
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), surface.getByRole('button', { name: 'Refresh page' }).click()])
  await calculator.click()
  await expect(surface.getByRole('textbox', { name: 'Expression' })).toBeVisible()
})

test('invalid storage restores defaults and denied storage still supports widgets in memory', async ({ page, browser, baseURL }) => {
  await page.addInitScript(storageKey => localStorage.setItem(storageKey, '{bad'), key)
  await page.goto(english, { waitUntil: 'networkidle' })
  await expect(page.locator(tools).getByRole('button')).toHaveCount(3)
  await expect(page.locator(widgets).getByRole('button')).toHaveCount(1)

  const context = await browser.newContext()
  try {
    const blocked = await context.newPage()
    await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage denied', 'SecurityError') },
    }))
    await blocked.goto(baseURL + english, { waitUntil: 'networkidle' })
    await blocked.locator(managerTrigger).click()
    await blocked.getByRole('button', { name: 'Add AI Hub' }).click()
    await blocked.keyboard.press('Escape')
    await expect(blocked.locator(trigger('ai-hub'))).toBeVisible()
  } finally { await context.close() }
})
