import { expect, test, type Locator, type Page } from '@playwright/test'

const section = (page: Page, index: number) => page.locator('article section').nth(index)
const button = (host: Locator, name: string) => host.getByRole('button', { name, exact: true })
const spinner = 'svg[class*="spinner"]'
async function open(page: Page, theme = 'light') {
  await page.goto('/workspace/lab/ui/?appearance=' + theme + '#loading')
  await expect(page.locator('article h1')).toHaveText('Loading')
  await page.evaluate(() => document.fonts.ready)
}
async function freeze(page: Page) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await open(page)
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
}
const geometry = (items: Locator) =>
  items.evaluateAll(els =>
    els.map(el => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return [x, y, width, height]
    }),
  )

test.describe('Workspace UI Gallery Loading', () => {
  test.use({ viewport: { width: 1440, height: 1140 } })
  test.beforeEach(({ page }) => {
    page.on('pageerror', error => {
      throw error
    })
    page.on('request', request => {
      if (request.method() !== 'GET' || request.url().includes('/api/'))
        throw Error('Unexpected business request')
    })
  })
  test('spinners rotate about a fixed center, keep control ink, dimensions and names', async ({ page }) => {
    await open(page)
    const controls = section(page, 0)
    const icons = controls.locator(spinner)
    await expect(icons).toHaveCount(9)
    const original = await geometry(controls.locator('button,input,span:has(> svg)'))
    for (const [i, size] of [12, 14, 16, 20, 24, 16, 16, 16, 16].entries()) {
      const icon = icons.nth(i)
      await expect(icon).toHaveAttribute('aria-hidden', 'true')
      await expect(icon).toHaveCSS('width', size + 'px')
      await expect(icon).toHaveCSS('height', size + 'px')
      await expect(icon).toHaveCSS('transform-origin', size / 2 + 'px ' + size / 2 + 'px')
      await expect(icon).toHaveCSS('animation-duration', '0.8s')
      await expect(icon).toHaveCSS('animation-timing-function', 'linear')
    }
    const save = button(controls, 'Saving')
    await expect(save).toBeDisabled()
    await expect(save).toHaveAttribute('aria-busy', 'true')
    for (const action of [save, button(controls, 'Refreshing')]) {
      await expect(action.locator('svg')).toHaveCSS(
        'fill',
        await action.evaluate(el => getComputedStyle(el).color),
      )
    }
    await expect(icons.first()).toHaveCSS('fill', 'rgb(85, 89, 96)')
    const xl = icons.nth(4)
    const center = () =>
      xl.evaluate(el => {
        const r = el.getBoundingClientRect()
        return [r.x + r.width / 2, r.y + r.height / 2]
      })
    const before = await center()
    const matrix = await xl.evaluate(el => getComputedStyle(el).transform)
    await expect.poll(() => xl.evaluate(el => getComputedStyle(el).transform)).not.toBe(matrix)
    const after = await center()
    for (const axis of [0, 1]) expect(after[axis]).toBeCloseTo(before[axis], 2)
    expect(await geometry(controls.locator('button,input,span:has(> svg)'))).toEqual(original)
    await expect(controls.getByRole('status')).toHaveText('Processing')
    const input = controls.getByRole('searchbox')
    await input.fill('moon')
    await expect(input).toBeFocused()
    await input.press('Escape')
    await expect(input).toHaveValue('')
    await expect(input).toHaveAttribute('aria-busy', 'true')
  })

  test('strict mount, delay changes, rapid cycles and unmount leave no stale timers', async ({ page }) => {
    await freeze(page)
    const fixture = await page.evaluateHandle(async () => {
      const path = '/workspace/tests/loading.tsx'
      const module = (await import(path)) as typeof import('../../workspace/tests/loading')
      const timers = new Set<number>()
      const host: Window = window
      const schedule = host.setTimeout,
        clear = host.clearTimeout
      host.setTimeout = (fn, ms, ...args) => {
        if (typeof fn !== 'function' || (ms !== 150 && ms !== 75)) return schedule(fn, ms, ...args)
        const id = schedule(() => {
          timers.delete(id)
          fn(...args)
        }, ms)
        timers.add(id)
        return id
      }
      host.clearTimeout = id => {
        if (id !== undefined) timers.delete(id)
        clear(id)
      }
      return { ...module.mount(), timers }
    })
    const render = (pending: boolean, delay?: number) =>
      fixture.evaluate((obj, x) => obj.render(x.pending, x.delay), { pending, delay })
    const count = () => fixture.evaluate(obj => obj.timers.size)
    const host = page.locator('#delay-fixture')
    const status = host.getByRole('status')
    await render(false)
    await expect(status).toHaveCount(0)
    await expect(host.locator('[data-shape=circle]')).toHaveCSS('width', '40px')
    await expect(host.locator('[data-shape=block]')).toHaveCSS('border-radius', '0px')
    const block = host.locator('[data-shape=block]')
    await expect(block).toHaveCSS('height', '40px')
    expect(await block.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(
      await host.evaluate(el => getComputedStyle(el).backgroundColor),
    )
    expect(await count()).toBe(0)
    await render(true)
    await expect(host.locator('[aria-busy]')).toHaveAttribute('aria-busy', 'true')
    expect(await count()).toBe(1)
    await page.clock.runFor(90)
    await render(true)
    await page.clock.runFor(59)
    await expect(status).toHaveCount(0)
    await page.clock.runFor(1)
    await expect(status).toHaveText('Reading files')
    await expect(status.locator('span')).toHaveCSS('width', '1px')
    await render(false)
    await expect(status).toHaveCount(0)
    for (let i = 0; i < 3; i++) {
      await render(true)
      await page.clock.runFor(100)
      await expect(status).toHaveCount(0)
      await render(false)
      expect(await count()).toBe(0)
    }
    await render(true)
    await page.clock.runFor(110)
    await render(true, 75)
    expect(await count()).toBe(1)
    await page.clock.runFor(74)
    await expect(status).toHaveCount(0)
    await page.clock.runFor(1)
    await expect(status).toHaveCount(1)
    await render(false)
    await render(true, 0)
    await expect(status).toHaveCount(1)
    expect(await count()).toBe(0)
    await render(true)
    await expect(status).toHaveCount(0)
    expect(await count()).toBe(1)
    await fixture.evaluate(obj => obj.stop())
    expect(await count()).toBe(0)
    await page.clock.runFor(300)
    expect(await count()).toBe(0)
    await expect(host).toHaveCount(0)
  })
  for (const theme of ['light', 'dark']) {
    test(
      theme + ' uses matching skeleton layouts, one synchronized pulse and static reduced motion',
      async ({ page }) => {
        await open(page, theme)
        const shapes = section(page, 1)
        const text = shapes.locator('[data-shape=text]')
        await expect(text).toHaveCSS('width', '92px')
        await expect(text).toHaveCSS('height', '18px')
        const block = shapes.locator('[data-shape=block]')
        await expect(block).toHaveCSS('width', '56px')
        await expect(block).toHaveCSS('height', '32px')
        await expect(block).toHaveCSS('border-radius', '6px')
        const circle = shapes.locator('[data-shape=circle]')
        await expect(circle).toHaveCSS('width', '32px')
        await expect(circle).toHaveCSS('height', '32px')
        await expect(circle).toHaveCSS('border-radius', '50%')
        const color = theme === 'light' ? 'rgb(232, 234, 237)' : 'rgb(56, 59, 65)'
        await expect(circle).toHaveCSS('background-color', color)
        await button(shapes, 'Preview in popover').click()
        const popup = page.getByRole('dialog')
        await expect(popup.locator('[data-shape=circle]')).toHaveCSS('background-color', color)
        await page.keyboard.press('Escape')
        await expect(popup).toHaveCount(0)
        const preview = section(page, 2)
        const groups = preview.getByRole('group')
        await expect(groups).toHaveCount(2)
        await expect(preview.locator('[data-shape]')).toHaveCount(48)
        await expect(
          preview.locator('[data-shape]:not([aria-hidden=true]),[role=group] [tabindex]'),
        ).toHaveCount(0)
        for (const width of [1440, 1280, 960, 390]) {
          await page.setViewportSize({ width, height: 1080 })
          const [a, b] = await groups.evaluateAll(nodes =>
            nodes.map(node => {
              const outer = node.getBoundingClientRect()
              const card = node.querySelector('[data-surface]')!
              return {
                x: outer.x,
                y: outer.y,
                width: outer.width,
                background: getComputedStyle(card).backgroundColor,
                shapes: [...node.querySelectorAll('[data-shape]')].map(el => {
                  const box = el.getBoundingClientRect()
                  return [
                    box.x - outer.x,
                    box.y - outer.y,
                    box.width,
                    box.height,
                    getComputedStyle(el).backgroundColor,
                  ]
                }),
              }
            }),
          )
          expect(a.width).toBe(b.width)
          expect(a.background).toBe(b.background)
          expect(a.shapes).toEqual(b.shapes)
          expect(a.y === b.y).toBe(width !== 390)
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        }
        const images = groups.first().locator('[data-shape=block]')
        const ratios = (await geometry(images)).map(b => b[2] / b[3])
        expect(ratios[0]).toBeCloseTo(16 / 9, 2)
        expect(ratios[1]).toBeLessThan(1)
        expect(ratios[2]).toBeCloseTo(1, 2)
        const animations = () =>
          groups.evaluateAll(nodes => nodes.map(node => node.getAnimations({ subtree: true }).length))
        expect(await animations()).toEqual([0, 1])
        const pulse = groups.last().locator('[data-surface] > div')
        await expect(pulse).toHaveCSS('animation-duration', '2s')
        const layout = await geometry(images)
        const opacity = () => pulse.evaluate(el => getComputedStyle(el).opacity)
        await expect.poll(opacity).not.toBe(await opacity())
        expect(await geometry(images)).toEqual(layout)
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await expect(pulse).toHaveCSS('opacity', '1')
        expect(await animations()).toEqual([0, 0])
        expect(await section(page, 0).evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0)
        await expect(section(page, 0).getByRole('status')).toHaveText('Processing')
      },
    )
  }
  test('first load preserves geometry, refresh retains content and focus even on failure', async ({
    page,
  }) => {
    await freeze(page)
    const panel = section(page, 2)
    const pair = panel.locator('[aria-busy]')
    const first = button(panel, 'First load')
    const refresh = button(panel, 'Refresh')
    const feedback = panel.getByRole('status')
    const layout = () =>
      geometry(pair.locator('[data-surface], [class*="row"], [class*="images"] > div > div'))
    const original = await layout()
    expect(original).toHaveLength(26)
    await first.press('Enter')
    await expect(pair).toHaveAttribute('aria-busy', 'true')
    await expect(pair.locator('[class*="skeleton"]')).toHaveCount(48)
    await page.clock.runFor(2400)
    await expect(first).toBeFocused()
    await expect(pair).toHaveAttribute('aria-busy', 'false')
    await expect(pair.locator('[class*="skeleton"]')).toHaveCount(0)
    await expect(pair.locator('[data-shape=circle] img[data-state=loaded]')).toHaveCount(8)
    const pictures = pair.locator('[class*="images"] img')
    await expect(pictures).toHaveCount(16)
    await expect(pictures.first()).toHaveCSS('background-color', 'rgb(232, 234, 237)')
    await pictures.evaluateAll(imgs => Promise.all(imgs.map(el => (el as HTMLImageElement).decode())))
    expect(await layout()).toEqual(original)
    const data = () =>
      pair.evaluate(el => [el.textContent, ...Array.from(el.querySelectorAll('img'), img => img.src)])
    const old = await data()
    await refresh.press('Space')
    await expect(pair).toHaveAttribute('aria-busy', 'true')
    await page.clock.runFor(149)
    await expect(feedback.locator('svg')).toHaveCount(0)
    await page.clock.runFor(1)
    await expect(feedback.locator('svg')).toHaveCount(1)
    expect(await data()).toEqual(old)
    await button(panel, 'Simulate failure').click()
    await expect(feedback).toContainText('Refresh failed')
    await expect(refresh).toBeFocused()
    await page.clock.runFor(3000)
    expect(await data()).toEqual(old)
    await refresh.press('Enter')
    await page.clock.runFor(2400)
    await expect(pair).toHaveAttribute('aria-busy', 'false')
    await expect(refresh).toBeFocused()
    expect(await data()).not.toEqual(old)
    expect(await layout()).toEqual(original)
    await first.click()
    await button(panel, 'Reset').click()
    await page.clock.runFor(3000)
    await expect(pair.locator('[class*="skeleton"]')).toHaveCount(48)
  })
  test('reload delays only the cue, handles replacement, cancel, completion and reset', async ({ page }) => {
    await freeze(page)
    const panel = section(page, 3)
    const load = button(panel, 'Reload')
    const region = panel.locator('[aria-busy]')
    const cue = panel.getByRole('status')
    const duration = (ms: number) => panel.getByRole('radio', { name: ms + ' ms', exact: true }).click()
    const initial = await geometry(region)
    for (const ms of [50, 150, 300, 1000, 3000]) {
      await duration(ms)
      await load.press('Enter')
      await expect(region).toHaveAttribute('aria-busy', 'true')
      await page.clock.runFor(Math.min(ms, 149))
      await expect(cue).toHaveCount(0)
      if (ms > 150) {
        await page.clock.runFor(1)
        await expect(cue).toHaveText('Reading')
        await expect(cue.locator('svg')).toHaveCSS('width', '20px')
        await expect(load).toBeFocused()
        expect(await geometry(region)).toEqual(initial)
        await page.clock.runFor(ms - 150)
      } else if (ms === 150) await page.clock.runFor(1)
      await expect(region).toHaveAttribute('aria-busy', 'false')
      await expect(cue).toHaveCount(0)
      await expect(region).toHaveText('Read in ' + ms + ' ms')
    }
    await load.click()
    await page.clock.runFor(120)
    await load.click()
    await page.clock.runFor(130)
    await expect(cue).toHaveCount(0)
    await page.clock.runFor(20)
    await expect(cue).toBeVisible()
    await button(panel, 'Cancel').press('Enter')
    await expect(cue).toHaveCount(0)
    await expect(load).toBeFocused()
    await load.click()
    await button(panel, 'Reset').click()
    await page.clock.runFor(3200)
    await expect(region).toHaveText('Ready to read')
    expect(await geometry(region)).toEqual(initial)
  })
})
