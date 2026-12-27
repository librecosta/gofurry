import { expect, test, type Locator, type Page } from '@playwright/test'

async function open(page: Page, theme = 'light') {
  await page.goto('/workspace/lab/ui/?appearance=' + theme + '#list')
  await expect(page.locator('article h1')).toHaveText('List')
  await page.evaluate(() => document.fonts.ready)
}
// ContextMenu hides the background from assistive technology while we inspect its visual state.
const resources = (page: Page) => page.locator('article > section:has([aria-label="List scenario"])')
const group = (page: Page, i = 0) => resources(page).locator('ul').nth(i)
const row = (page: Page, index: number, side = 0) => group(page, side).locator('li').nth(index)
const pick = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).click()
const toast = (page: Page) => page.locator('[data-toast]')
const size = (loc: Locator) =>
  loc.evaluate(el => {
    const { width, height } = el.getBoundingClientRect()
    return { width, height }
  })
const first = 'Arctic Wolf — Winter Portrait.webp'
const button = (target: Locator, name: string) => target.getByRole('button', { name, exact: true })
async function fits(page: Page) {
  expect(
    await page
      .locator('article')
      .evaluate(article =>
        [document.documentElement, article, ...article.querySelectorAll('ul,li')].every(
          el => el.scrollWidth <= el.clientWidth,
        ),
      ),
  ).toBe(true)
}

test.describe('Workspace List', () => {
  test.use({ viewport: { width: 1440, height: 960 } })
  test.beforeEach(({ page }) => {
    page.on('pageerror', error => {
      throw error
    })
    page.on('request', req => {
      if (req.method() !== 'GET' || req.url().includes('/api/')) throw Error('Unexpected business request')
    })
  })
  test('semantic empty and single lists, size overrides, wrapping and a display-only row with an action', async ({
    page,
  }) => {
    await open(page)
    const samples = page.locator('article section').first().getByRole('list')
    for (const [i, height] of [32, 40, 52].entries()) {
      const entry = samples.nth(i).getByRole('listitem')
      await expect(entry).toHaveCount(1)
      expect((await size(entry)).height).toBe(height)
      await expect(entry).toHaveCSS('list-style-type', 'none')
      await expect(entry).toHaveCSS('cursor', 'auto')
      await expect(entry.locator('button,a,[tabindex]')).toHaveCount(0)
    }
    const fixture = await page.evaluateHandle(async () => {
      const path = '/workspace/tests/list.tsx'
      const module = (await import(path)) as typeof import('../../workspace/tests/list')
      return module.mount()
    })
    await expect(page.getByRole('list', { name: 'Empty' })).toBeAttached()
    expect((await size(page.getByRole('list', { name: 'Empty' }))).height).toBe(0)
    const list = page.getByRole('list', { name: 'Narrow' })
    const items = list.getByRole('listitem')
    expect((await size(items.first())).height).toBe(32)
    expect((await size(items.nth(1))).height).toBeGreaterThan(52)
    expect((await size(items.nth(2))).height).toBe(52)
    const read = items.nth(2)
    await read.getByText('Metadata').hover()
    await expect(read).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(read.getByRole('button')).toHaveCount(1)
    await button(read, 'Edit').press('Enter')
    await expect(list.locator('..')).toHaveAttribute('data-edited', 'true')
    await expect(items.last().getByRole('link')).not.toHaveAttribute('href')
    expect(await list.evaluate(el => el.scrollWidth === 180)).toBe(true)
    await fixture.evaluate(stop => stop())
  })

  for (const theme of ['light', 'dark']) {
    test(
      theme + ' keeps inset dividers and row density on every surface, including both selection samples',
      async ({ page }) => {
        await open(page, theme)
        await expect(page.locator('article')).not.toContainText('A · Clean')
        await expect(page.locator('article')).not.toContainText('B · Subtle Divider')
        const read = (panel: Locator) =>
          panel.locator('li').evaluateAll(nodes =>
            nodes.map(li => {
              const origin = li.parentElement!.getBoundingClientRect()
              const bounds = li.getBoundingClientRect()
              const parts = [
                li,
                ...li.querySelectorAll(
                  'img,time,button,[role=checkbox],[role=progressbar],[class*="_title_"]',
                ),
              ]
              return {
                text: li.textContent,
                selected: li.hasAttribute('data-selected'),
                fill: getComputedStyle(li).backgroundColor,
                layout: parts.map(el => {
                  const box = el.getBoundingClientRect(),
                    css = getComputedStyle(el)
                  return [
                    box.width ? box.x - origin.x : null,
                    box.height ? box.y - origin.y : null,
                    box.width,
                    box.height,
                    css.font,
                    css.padding,
                    el.getAttribute('src'),
                  ]
                }),
                height: bounds.height,
                step: bounds.y - origin.y,
              }
            }),
          )
        for (const [scene, count, height] of [
          ['Files', 10, 40],
          ['People', 6, 52],
          ['Tasks', 7, 32],
          ['Card', 5, 40],
        ] as const) {
          await pick(page, scene)
          await page.mouse.move(1, 1)
          for (const width of [1440, 1280, 960, 390]) {
            await page.setViewportSize({ width, height: 980 })
            const a = await read(group(page))
            expect(a).toHaveLength(count)
            expect(a.every((r, i) => r.height === height && r.step === i * (height + 2))).toBe(true)
            if (scene === 'Files') {
              expect(a).toEqual(await read(group(page, 1)))
              const positions = await page
                .locator('article [role=group]:has(ul)')
                .evaluateAll(els => els.map(el => el.getBoundingClientRect().y))
              expect(positions[0] === positions[1]).toBe(width >= 1280)
            }
            await fits(page)
          }
          const rule = (item: Locator) =>
            item.evaluate(el => {
              const line = getComputedStyle(el, '::before')
              return [line.content, line.height, line.top, line.backgroundColor]
            })
          expect((await rule(row(page, 0)))[0]).toBe('none')
          const divider = await rule(row(page, 3))
          expect(divider.slice(1, 3)).toEqual(['1px', '-2px'])
          expect(divider[3]).toBe(theme === 'light' ? 'rgb(237, 238, 240)' : 'rgb(46, 48, 53)')
          await expect(resources(page).locator(':scope > [data-surface]')).toHaveCount(
            scene === 'Card' ? 1 : 0,
          )
          await page.setViewportSize({ width: 1440, height: 960 })
        }
      },
    )
  }

  test('hover, press, selection, toolbar reveal and checkboxes leave geometry and primary action independent', async ({
    page,
  }) => {
    await open(page)
    const entry = row(page, 0)
    const main = button(entry, first),
      more = button(entry, 'More actions for ' + first)
    const check = entry.getByRole('checkbox')
    const geometry = () =>
      entry
        .locator('img,time,button,[class*="_title_"]')
        .evaluateAll(els => els.map(el => el.getBoundingClientRect().toJSON()))
    const baseline = await geometry()
    await expect(more).toHaveCSS('opacity', '0')
    await expect(more).toHaveCSS('pointer-events', 'none')
    await main.hover()

    await expect(entry).toHaveCSS('background-color', 'rgb(240, 241, 243)')
    await expect(more).toHaveCSS('opacity', '1')
    expect(await geometry()).toEqual(baseline)
    await page.mouse.down()
    await expect(entry).toHaveCSS('background-color', 'rgb(231, 232, 235)')
    await page.mouse.move(1, 1)
    await page.mouse.up()
    await check.click()
    await expect(check).toBeChecked()
    await expect(row(page, 0, 1).getByRole('checkbox')).toBeChecked()
    await main.hover()
    await expect(entry).toHaveCSS('background-color', 'rgb(255, 243, 233)')
    await expect(entry).not.toHaveAttribute('aria-selected')
    await expect(toast(page)).toHaveCount(0)
    await main.click()
    await expect(check).not.toBeChecked()
    await expect(toast(page)).toHaveCount(0)
    await main.press('Escape')
    await main.click()
    await expect(toast(page)).toHaveText('Demo · Opened · ' + first)
    await expect(check).not.toBeChecked()
    expect(await geometry()).toEqual(baseline)
  })

  test('row, checkbox, action and both menu triggers have separate keyboard focus paths', async ({
    page,
  }) => {
    await open(page, 'dark')
    const item = row(page, 0)
    const main = item.locator('button').first(),
      more = item.locator('button').last()
    const check = item.getByRole('checkbox')
    const menu = page.getByRole('menu')
    await expect(
      page.locator(
        'article button button,article a button,article [role=listbox],article [role=grid],article li[aria-selected]',
      ),
    ).toHaveCount(0)
    await check.focus()
    await page.keyboard.press('Tab')
    await expect(main).toBeFocused()
    await expect(more).toHaveCSS('opacity', '1')
    const focus = () =>
      main.evaluate(el => {
        const style = getComputedStyle(el, '::before')
        return style.outlineStyle === 'none' ? 'none' : style.outlineStyle + ' ' + style.outlineWidth
      })
    expect(await focus()).toBe('solid 2px')
    await expect(more).toHaveCSS('outline-style', 'none')
    await page.keyboard.press('Tab')
    await expect(more).toBeFocused()
    expect(await focus()).toBe('none')
    await expect(more).toHaveCSS('outline-style', 'solid')
    await expect(more).toHaveCSS('outline-width', '2px')
    await page.keyboard.press('Shift+Tab')
    await expect(main).toBeFocused()
    await page.keyboard.press('Shift+F10')
    await expect(menu).toHaveAccessibleName('More actions for ' + first)
    await page.keyboard.press('Escape')
    await expect(main).toBeFocused()
    await main.click({ button: 'right' })
    await expect(menu).toBeVisible()
    await page.mouse.move(1, 1)
    await expect(more).toHaveCSS('opacity', '1')
    await page.keyboard.press('Escape')
    await expect(main).toBeFocused()
    await more.press('Enter')
    await expect(menu).toBeVisible()
    await expect(more).toHaveCSS('opacity', '1')
    await page.keyboard.press('Escape')
    await expect(more).toBeFocused()
    await expect(toast(page)).toHaveCount(0)
    await more.click()
    await menu.getByRole('menuitem', { name: 'Move to' }).click()
    await expect(toast(page)).toHaveText('Demo · Move to · ' + first)
    await expect(more).toBeFocused()
    await expect(check).not.toBeChecked()
  })

  test('long file and author names stay accessible and only clipped names get a tooltip', async ({
    page,
  }) => {
    await open(page)
    const tip = page.getByRole('tooltip')
    const name = 'WinterLandscapeExpeditionNorthernLightsPanorama2026.webp'
    const long = row(page, 5)
    await row(page, 3).getByText('北境雪原与灰狼.webp').hover()
    await page.waitForTimeout(600)
    await expect(tip).toHaveCount(0)
    await expect(button(long, name)).toHaveAccessibleName(name)
    await long.getByText(name).hover()
    await expect(tip).toHaveText(name)
    await page.keyboard.press('Escape')
    await expect(tip).toHaveCount(0)
    await page.setViewportSize({ width: 390, height: 980 })
    await pick(page, 'People')
    const user = row(page, 4)
    const title = user.locator('[class*="_title_"]')
    await expect(title).toHaveCSS('text-overflow', 'ellipsis')
    expect(await title.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true)
    await title.hover()
    await expect(tip).toHaveText('青岚 · Aozora — Field Notes from Hokkaido')
    const avatar = user.locator('img')
    expect(await size(avatar)).toEqual({ width: 32, height: 32 })
    expect(
      await user.evaluate(el => {
        const mid = (node: Element) => {
          const b = node.getBoundingClientRect()
          return b.y + b.height / 2
        }
        return ['img', '[class*="_copy_"]', 'button:last-child'].every(
          q => mid(el.querySelector(q)!) === mid(el),
        )
      }),
    ).toBe(true)
  })

  test('independent switches, disabled options, pending action and normal navigation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await open(page)
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    const panel = page.locator('article > section').nth(2)
    const toggle = panel.getByRole('switch')
    await toggle.press('Space')
    await expect(toggle).not.toBeChecked()
    const blocked = button(panel, 'Archive.webp')
    await expect(blocked).toBeDisabled()
    await expect(panel.getByRole('checkbox', { name: 'Select Archive.webp' })).toBeDisabled()
    await blocked.click({ force: true })
    await expect(toast(page)).toHaveCount(0)
    const read = button(panel, 'Read image details')
    const item = read.locator('..')
    const initial = await size(item)
    await read.press('Enter')
    await expect(item).toHaveAttribute('aria-busy', 'true')
    await expect(item).toContainText('3840 × 2160')
    await expect(read).toBeDisabled()
    await expect(read).toBeFocused()
    await expect(item.locator('svg')).toHaveCSS('animation-name', 'none')
    expect(await size(item)).toEqual(initial)
    await page.clock.runFor(900)
    await page.keyboard.press('Space')
    await page.clock.runFor(700)
    await expect(read).toBeEnabled()
    await expect(read).toBeFocused()
    expect(await size(item)).toEqual(initial)
    const link = panel.getByRole('link', { name: 'Content states' })
    await expect(link).toHaveAttribute('href', '#content-states')
    await link.press('Enter')
    await expect(page.locator('article h1')).toHaveText('States')
  })

  test('tasks share one simulation, keep their height and stop the timer when switching scenes', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
    await open(page)
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
    const timers = await page.evaluateHandle(() => {
      const ids = new Set<number>()
      const w: Window = window
      const start = w.setInterval,
        stop = w.clearInterval
      w.setInterval = (fn, ms, ...args) => {
        const id = start(fn, ms, ...args)
        if (ms === 200) ids.add(id)
        return id
      }
      w.clearInterval = id => {
        if (id !== undefined) ids.delete(id)
        stop(id)
      }
      return ids
    })
    await pick(page, 'Tasks')
    const heights = () =>
      group(page)
        .locator('li')
        .evaluateAll(els => els.map(el => el.clientHeight))
    const initial = await heights()
    const retry = button(group(page), 'Retry Tundra.webp')
    await retry.click()
    expect(await timers.evaluate(ids => ids.size)).toBe(1)
    await page.clock.runFor(2400)

    await expect(row(page, 0)).toContainText('Confirming')
    await expect(row(page, 0).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    await expect(row(page, 5)).not.toContainText('Transfer failed')
    await button(group(page), 'Cancel Tundra.webp').click()
    await expect(row(page, 5)).toContainText('Cancelled')
    expect(await heights()).toEqual(initial)
    await pick(page, 'Card')
    expect(await timers.evaluate(ids => ids.size)).toBe(0)
    await expect(resources(page).locator('[data-surface=subtle]')).toBeVisible()
    await row(page, 0).getByRole('button').click()
    await expect(toast(page)).toHaveText('Demo · Opened · Faolan')
  })

  test.describe('touch', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    test('actions stay visible, fit narrow rows and do not fire the file action', async ({ page }) => {
      await open(page)
      const item = row(page, 0)
      const more = button(item, 'More actions for ' + first)
      await expect(more).toHaveCSS('opacity', '1')
      await expect(item.locator('time')).toBeHidden()
      expect((await size(item)).height).toBeGreaterThanOrEqual(40)
      await item.getByRole('checkbox').tap()
      await expect(row(page, 0, 1).getByRole('checkbox')).toBeChecked()
      await more.tap()
      await expect(page.getByRole('menu')).toBeInViewport({ ratio: 0.99 })
      await page.getByRole('menuitem', { name: 'Rename' }).tap()
      await expect(toast(page)).toHaveText('Demo · Rename · ' + first)
      await fits(page)
      await page.getByRole('radio', { name: 'Tasks' }).tap()
      const heights = await group(page)
        .locator('li')
        .evaluateAll(els => els.map(el => el.clientHeight))
      expect(new Set(heights).size).toBe(1)
      expect(heights[0]).toBeGreaterThanOrEqual(40)
      await fits(page)
      await page.setViewportSize({ width: 960, height: 820 })
      await page.locator('article').evaluate(el => {
        el.style.zoom = '2'
      })
      const scenario = page.getByRole('radiogroup', { name: 'List scenario' })
      await expect
        .poll(() =>
          scenario.evaluate(el => {
            const active = el.querySelector('[aria-checked=true]')!.getBoundingClientRect()
            const indicator = el.firstElementChild!.getBoundingClientRect()
            return Math.abs(active.left - indicator.left) + Math.abs(active.width - indicator.width)
          }),
        )
        .toBeLessThan(0.1)
      await fits(page)
    })
  })
})
