import { expect, test, type Page } from '@playwright/test'
import { defaultMaterialPreferences, readMaterialPreferences, materialFactors, refractionFactor } from '../src/start-materials'

const key = 'gofurry.start.preferences.v1'
const saved = (page: Page) => page.evaluate(k => JSON.parse(localStorage.getItem(k)!), key)
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true })
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true })
const reset = (page: Page) => page.getByRole('button', { name: 'Reset to defaults' })

test('missing, malformed and out-of-step fields fall back individually', () => {
  for (const invalid of [NaN, Infinity, -5, 105, 32, '65', null, false, [], {}]) {
    expect(readMaterialPreferences({
      frosted: { blur: invalid, transparency: 25 }, liquid: { refraction: 0 }, transparent: { transparency: 100 },
    })).toEqual({
      frosted: { transparency: 25, blur: 50 }, liquid: { transparency: 50, refraction: 0 }, transparent: { transparency: 100 },
    })
  }
  expect(readMaterialPreferences(undefined)).toEqual(defaultMaterialPreferences)
})

test('original tint, blur radii and Fast thickness anchor the midpoint', () => {
  const levels = [0, 25, 50, 75, 100]
  const factors = (value: number) => materialFactors('frosted', {
    ...defaultMaterialPreferences, frosted: { transparency: value, blur: value },
  })
  expect(levels.map(n => factors(n).blurFactor)).toEqual([0, .5, 1, 1.375, 1.75])
  expect(levels.map(refractionFactor)).toEqual([0, .5, 1, 1.25, 1.5])
  expect(factors(50)).toMatchObject({ cover: 0, weight: 1, panelCover: 0, panelWeight: 1 })
  for (const base of [.18, .33, .64, .86]) {
    const alphas = Array.from({ length: 21 }, (_, index) => {
      const f = factors(index * 5)
      expect(f.panelCover + base * f.panelWeight).toBeGreaterThanOrEqual(base * .85)
      return f.cover + base * f.weight
    })
    expect(alphas[10]).toBe(base)
    expect(alphas[20]).toBe(0)
    expect(alphas).toEqual([...alphas].sort((a, b) => b - a))
  }
})

async function settings(page: Page) {
  await page.locator('[data-start-settings]').click()
  await page.getByRole('tab', { name: 'Materials' }).click()
}

async function open(page: Page, prefs = {}) {
  await page.route('https://**/*', route => route.abort())
  await page.addInitScript(({ key, prefs }) => {
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, JSON.stringify({ themePreference: 'light', quickAccess: true, showAdd: true, engineDisplay: 'list', ...prefs }))
    localStorage.setItem('gofurry.start.wallpaper.v1', JSON.stringify({ version: 1, mode: 'off', source: 'official' }))
    localStorage.setItem('gofurry.start.widgets.v1', JSON.stringify({ widgets: ['tools', 'quick-access'], layout: 'dock', appearance: 'dark' }))
    localStorage.setItem('gofurry.start.quick-access.v1', JSON.stringify({ folders: [], launcherOrder: ['s'], desktopIds: ['s'], sites: [{ id: 's', name: 'Site', url: 'https://s.example/' }] }))
  }, { key, prefs })
  await page.goto('./')
  await settings(page)
}

test('live preview commits once on release, restores independently and resets just this material', async ({ page }) => {
  await open(page)
  const input = slider(page, 'Transparency')
  const search = page.locator('[role=search]')
  const plate = page.locator('[data-widget-plate]')
  await expect(input).toHaveValue('50')
  await expect(search).toHaveCSS('background-color', 'rgba(250, 251, 253, 0.4)')
  await expect(plate).toHaveCSS('background-color', 'rgba(27, 31, 38, 0.32)')
  const thumb = (await input.boundingBox())!
  const y = thumb.y + thumb.height / 2
  await page.mouse.move(thumb.x + thumb.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(thumb.x + 250, y, { steps: 12 })
  await expect(input).toHaveValue('100')
  await expect(search).toHaveCSS('background-color', /, 0\)$/)
  expect(await saved(page)).not.toHaveProperty('materialPreferences')
  await page.mouse.up()
  await slider(page, 'Blur strength').press('Home')
  await expect(plate).toHaveCSS('backdrop-filter', 'none')
  await radio(page, 'Transparent Glass').click()
  await input.focus()
  await page.keyboard.down('ArrowRight')
  expect((await saved(page)).materialPreferences.transparent.transparency).toBe(50)
  await page.keyboard.up('ArrowRight')
  await radio(page, 'Solid').click()
  await expect(input).toHaveCount(0)
  await expect(reset(page)).toHaveCount(0)
  await expect(plate).toHaveCSS('background-color', 'rgb(23, 23, 23)')
  await radio(page, 'Frosted Glass').click()
  await page.reload()
  await settings(page)
  await expect(input).toHaveValue('100')
  await expect(slider(page, 'Blur strength')).toHaveValue('0')
  await reset(page).click()
  await expect(input).toHaveValue('50')
  await expect(reset(page)).toBeDisabled()
  expect((await saved(page)).materialPreferences).toEqual({
    ...defaultMaterialPreferences, transparent: { transparency: 55 },
  })
})

test('clear desktop leaves readable panels, independent optical filters and foreground', async ({ page }) => {
  await open(page)
  const tint = slider(page, 'Transparency')
  const plate = page.locator('[data-widget-plate]')
  const settingsPanel = page.locator('[data-start-preferences]')
  const surfaces = page.locator('[role=search], [data-start-liquid=search], [data-start-search] button[aria-pressed], [data-quick-icon], [data-quick-manage] span, [data-widget-plate], [data-widget-trigger]')
  for (const name of ['Frosted Glass', 'Liquid Glass', 'Transparent Glass']) {
    await radio(page, name).click()
    await tint.press('End')
    if (name === 'Frosted Glass') {
      await slider(page, 'Blur strength').press('End')
      await expect(plate).toHaveCSS('backdrop-filter', /blur\(35px\)/)
      await slider(page, 'Blur strength').press('Home')
    }
    if (name === 'Liquid Glass') {
      await expect(plate).toHaveCSS('backdrop-filter', /url\(/)
      const filter = () => plate.evaluate(node => getComputedStyle(node).backdropFilter)
      const original = await filter()
      await slider(page, 'Refraction strength').press('End')
      await expect.poll(filter).not.toBe(original)
      await expect(plate).toHaveCSS('backdrop-filter', /url\(/)
      await slider(page, 'Refraction strength').press('Home')
    }
    await expect.poll(() => surfaces.evaluateAll(nodes => nodes.every(node => {
      const style = getComputedStyle(node)
      return style.backgroundColor.endsWith(', 0)') && style.backdropFilter === 'none' && style.boxShadow === 'none'
    }))).toBe(true)
    await expect(settingsPanel).toHaveCSS('backdrop-filter', /blur\(/)
    await expect(settingsPanel).not.toHaveCSS('background-color', /, 0\)$/)
    await expect(page.locator('[data-widget-trigger=tools] svg')).toBeVisible()
  }
})

test('unsupported refraction keeps the preference and a functional CSS fallback', async ({ page }) => {
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => document.documentElement.dataset.hyalite = 'off'))
  await open(page, { materialPreferences: { liquid: { transparency: 10, refraction: 85 } } })
  await radio(page, 'Liquid Glass').click()
  await slider(page, 'Transparency').press('End')
  await expect(page.locator('[data-widget-plate]')).toHaveCSS('backdrop-filter', /blur/)
  await expect(slider(page, 'Refraction strength')).toHaveCount(0)
  expect((await saved(page)).materialPreferences.liquid).toEqual({ transparency: 100, refraction: 85 })
})

test('material gallery renders production controls and keeps previews local', async ({ page }) => {
  await page.goto('http://127.0.0.1:17323/start/lab/ui/?section=materials')
  await page.getByRole('button', { name: 'Transparency 100' }).click()
  await expect(slider(page, 'Transparency')).toHaveValue('100')
  await expect(page.locator('[data-widget-plate]')).toHaveCSS('background-color', /, 0\)$/)
  await reset(page).click()
  await radio(page, 'Liquid').click()
  await slider(page, 'Refraction strength').press('ArrowLeft')
  expect(await saved(page)).toBeNull()
})
