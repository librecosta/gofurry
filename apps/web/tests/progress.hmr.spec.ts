import { expect, test, type Page, type Locator } from '@playwright/test'

const section = (p: Page, index: number) => p.locator('article section').nth(index)
const button = (host: Page | Locator, name: string) => host.getByRole('button', { name, exact: true })
const group = (p: Page, sectionIndex: number, name = 'A · Neutral') =>
  section(p, sectionIndex).getByRole('group', { name })
const bar = (host: Page | Locator, name: string) => host.getByRole('progressbar', { name, exact: true })
const item = (p: Page, i: number) => group(p, 1).getByRole('listitem').nth(i)
const geometry = (l: Locator) =>
  l.evaluateAll(els =>
    els.map(el => {
      const b = el.getBoundingClientRect()
      return [b.x, b.y, b.width, b.height]
    }),
  )
async function open(p: Page, theme = 'light') {
  await p.goto('/workspace/lab/ui/?appearance=' + theme + '#progress')
  await expect(p.locator('article h1')).toHaveText('Progress')
  await p.evaluate(() => document.fonts.ready)
}
const ratio = (el: Locator) =>
  el.evaluate(track => {
    const bar = track.getBoundingClientRect()
    const fill = track.firstElementChild!.getBoundingClientRect()
    return Math.max(0, Math.min(bar.right, fill.right) - Math.max(bar.left, fill.left)) / bar.width
  })

test.describe('Workspace UI Gallery Progress', () => {
  test.use({ viewport: { width: 1440, height: 1120 } })
  test.beforeEach(({ page }) => {
    page.on('pageerror', err => {
      throw err
    })
    page.on('request', req => {
      if (req.method() !== 'GET' || /\/api\/|\/v1\/uploads\//.test(req.url()))
        throw Error('Unexpected business request')
    })
  })
  for (const theme of ['light', 'dark']) {
    test(
      theme + ' compares only running color and keeps geometry in narrow containers',
      async ({ page: p }) => {
        await open(p, theme)
        const article = p.locator('article')
        await expect(
          article.locator('[role=progressbar][tabindex],[role=meter][tabindex],[aria-live]'),
        ).toHaveCount(0)
        for (const width of [1440, 1280, 960, 390]) {
          await p.setViewportSize({ width, height: 1080 })
          for (const index of [0, 1]) {
            const pairs = await section(p, index)
              .getByRole('group')
              .evaluateAll(groups =>
                groups.map(g => {
                  const box = g.getBoundingClientRect()
                  return {
                    width: box.width,
                    height: box.height,
                    surface: getComputedStyle(g).backgroundColor,
                    labels: Array.from(g.querySelectorAll('li'), li => li.textContent),
                    bars: Array.from(g.querySelectorAll('[role=progressbar]'), el => {
                      const b = el.getBoundingClientRect(),
                        style = getComputedStyle(el)
                      return [
                        b.x - box.x,
                        b.y - box.y,
                        b.width,
                        b.height,
                        style.backgroundColor,
                        el.ariaValueNow,
                        el.getAttribute('data-status'),
                        el.ariaLabel,
                        getComputedStyle(el.firstElementChild!).animationName,
                      ]
                    }),
                  }
                }),
              )
            expect(pairs).toHaveLength(2)
            expect(pairs[0]).toEqual(pairs[1])
          }
          expect(
            await article.evaluate(
              e => e.scrollWidth <= e.clientWidth && document.documentElement.scrollWidth <= innerWidth,
            ),
          ).toBe(true)
        }
        const a = group(p, 0),
          b = group(p, 0, 'B · Brand')
        for (const [size, h] of [
          ['SM', 3],
          ['MD', 5],
          ['LG', 8],
        ] as const) {
          await expect(bar(a, size)).toHaveCSS('height', h + 'px')
          await expect(bar(b, size)).toHaveCSS('height', h + 'px')
          await expect(bar(a, size)).toHaveCSS(
            'color',
            theme === 'light' ? 'rgb(48, 50, 56)' : 'rgb(214, 215, 218)',
          )
          await expect(bar(b, size)).toHaveCSS(
            'color',
            theme === 'light' ? 'rgb(166, 78, 29)' : 'rgb(232, 163, 111)',
          )
        }
        const errors = section(p, 1).locator('[data-status=error]')
        expect(await errors.evaluateAll(els => new Set(els.map(el => getComputedStyle(el).color)).size)).toBe(
          1,
        )
        await expect(bar(p, 'Disabled')).toHaveAttribute('aria-disabled', 'true')
        await expect(bar(p, 'Completed')).toHaveAttribute('data-status', 'success')
        await expect(bar(p, 'Paused')).toHaveAttribute('aria-valuenow', '42')
        await expect(bar(p, 'Transfer failed')).toHaveAttribute('aria-valuenow', '61')
      },
    )
  }
  test('both controls follow the same scale, with exact endpoints and no layout changes', async ({
    page: p,
  }) => {
    await open(p)
    const first = group(p, 0),
      second = group(p, 0, 'B · Brand')
    const md = bar(first, 'MD')
    await expect(md).toHaveAttribute('aria-valuemin', '0')
    await expect(md).toHaveAttribute('aria-valuemax', '100')
    const layout = await geometry(section(p, 0).locator('button,[role=progressbar]'))
    for (const [name, steps] of [
      ['Decrease progress', [42, 15, 1, 0]],
      ['Increase progress', [1, 15, 42, 68, 99, 100]],
    ] as const) {
      const change = button(name === 'Decrease progress' ? second : first, name)
      for (const value of steps) {
        await change.click()
        for (const host of [first, second]) {
          const track = bar(host, 'MD')
          await expect(track).toHaveAttribute('aria-valuenow', String(value))
          await expect.poll(() => ratio(track)).toBeCloseTo(value / 100, 3)
        }
      }
      await expect(change).toBeDisabled()
      expect(await geometry(section(p, 0).locator('button,[role=progressbar]'))).toEqual(layout)
    }
    await expect(md).toHaveAttribute('data-status', 'running')
  })
  test('custom maximum, rapid updates, immediate reset and switching between modes', async ({ page: p }) => {
    await open(p)
    const fixture = await p.evaluateHandle(async () => {
      const path = '/workspace/tests/progress.tsx'
      return (await import(path)).mount() as ReturnType<typeof import('../../workspace/tests/progress').mount>
    })
    const work = bar(p, 'Work')
    const initial = await geometry(work)
    await expect(work).toHaveAttribute('aria-valuemax', '200')
    await expect(work.locator('span')).toHaveCSS('transition-duration', '0.15s')
    expect(await ratio(work)).toBeCloseTo(0.5)
    await expect(p.getByRole('meter', { name: /Unknown|Invalid/ })).toHaveCount(0)
    const meter = p.getByRole('meter', { name: 'Total' })
    await expect(meter).toHaveAttribute('data-tone', 'warning')
    await expect(meter).toHaveAttribute('aria-valuetext', 'Example quota')
    await fixture.evaluate(({ render }) => {
      for (let n = 0; n <= 200; n++) render(n)
    })
    expect(await ratio(work)).toBe(1)
    await fixture.evaluate(({ render }) => render(0))
    expect(await ratio(work)).toBe(0)
    for (const status of ['running', 'paused', 'disabled', 'error', 'success'] as const) {
      await fixture.evaluate(({ render }, s) => render(0, true, s), status)
      await expect(work).not.toHaveAttribute('aria-valuenow')
      await expect(work.locator('span')).toHaveCount(1)
      expect(await work.evaluate(e => e.getAnimations({ subtree: true }).length)).toBe(
        status === 'running' ? 1 : 0,
      )
    }
    await fixture.evaluate(({ render }) => render(42))
    expect(await work.evaluate(e => e.getAnimations({ subtree: true }).length)).toBe(0)
    expect(await ratio(work)).toBeCloseTo(0.21)
    expect(await geometry(work)).toEqual(initial)
    await fixture.evaluate(({ stop }) => stop())
  })
  test('processing is one moving 30% block, stationary with reduced motion', async ({ page: p }) => {
    await open(p)
    const work = bar(group(p, 0), 'Processing image')
    const block = work.locator('span')
    await expect(work).not.toHaveAttribute('aria-valuenow')
    await expect(block).toHaveCSS('animation-duration', '1.5s')
    expect(await ratio(work)).toBeCloseTo(0.3)
    const start = await geometry(block)
    await expect.poll(() => geometry(block)).not.toEqual(start)
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await expect(block).toHaveCSS('animation-name', 'none')
    await expect(bar(group(p, 0), 'MD').locator('span')).toHaveCSS('transition-duration', '0s')
    expect(await work.evaluate(e => e.getAnimations({ subtree: true }).length)).toBe(0)
    await expect(item(p, 1)).toContainText('Processing image')
    await expect(item(p, 1)).not.toContainText('%')
  })
  test('usage displays raw used, reserved and remaining once and clamps only the visual segments', async ({
    page: p,
  }) => {
    await open(p)
    const meters = section(p, 2).getByRole('meter')
    await expect(meters).toHaveCount(10)
    for (const [i, label] of ['Compact', 'Detailed'].entries()) {
      const meter = p.getByRole('meter', { name: label })
      await expect(meter).toHaveCSS('height', i ? '8px' : '5px')
      await expect(meter).toHaveAttribute('aria-valuemin', '0')
      await expect(meter).toHaveAttribute('aria-valuenow', '75000000')
      await expect(meter).toHaveAttribute('aria-valuemax', '100000000')
      await expect(meter).toHaveAttribute(
        'aria-valuetext',
        'Used 63 MB / 100 MB · Reserved 12 MB · Available 25 MB',
      )
      const [used, reserved] = await geometry(meter.locator('span'))
      const [x, , width] = (await geometry(meter))[0]
      expect(used[0]).toBe(x)
      expect(used[2] / width).toBeCloseTo(0.63, 3)
      expect(reserved[0]).toBe(used[0] + used[2])
      expect(reserved[2] / width).toBeCloseTo(0.12, 3)
      await expect(meter.locator('span').last()).toHaveCSS('opacity', '0.5')
    }
    await expect(section(p, 2)).toContainText('Occupied 75%')
    for (const [index, [percent, tone]] of (
      [
        [0, 'normal'],
        [32, 'normal'],
        [79, 'normal'],
        [85, 'warning'],
        [97, 'critical'],
        [100, 'full'],
        [105, 'full'],
        [46, 'normal'],
      ] as const
    ).entries()) {
      const meter = meters.nth(index + 2)
      await expect(meter.locator('span')).toHaveCount(1)
      await expect(meter).toHaveAttribute('data-tone', tone)
      expect(await ratio(meter)).toBeCloseTo(Math.min(1, percent / 100), 3)
    }
    await expect(p.getByRole('meter', { name: 'Over limit' })).toHaveAttribute(
      'aria-valuetext',
      /Used 105 MB.*Available 0 byte/,
    )
    await expect(meters.last()).toHaveAttribute('aria-valuetext', /4.6 GB.*5.4 GB/)
  })
  test('one simulation advances through processing, reservation, transfer and confirmation, pauses and cleans up', async ({
    page: p,
  }) => {
    await p.clock.install()
    await open(p)
    await p.clock.pauseAt(new Date(Date.now() + 1000))
    const timers = await p.evaluateHandle(() => {
      const ids = new Set<number>()
      const timers: Window = window
      const schedule = timers.setInterval,
        clear = window.clearInterval
      timers.setInterval = (fn, ms, ...args) => {
        const id = schedule(fn, ms, ...args)
        ids.add(id)
        return id
      }
      timers.clearInterval = id => {
        if (id !== undefined) ids.delete(id)
        clear(id)
      }
      return ids
    })
    const count = () => timers.evaluate(ids => ids.size)
    const rows = section(p, 1).locator('li')
    const initial = await geometry(rows)
    const phases = async () => {
      const a = await rows.evaluateAll(els => els.map(el => [el.dataset.phase, el.textContent]))
      expect(a.slice(0, 7)).toEqual(a.slice(7))
    }
    await expect(item(p, 2)).not.toContainText('%')
    await expect(item(p, 3)).toContainText('Confirming100%')
    await expect(item(p, 3).getByRole('progressbar')).toHaveAttribute('data-status', 'running')
    await button(p, 'Start simulation').click()
    await expect.poll(count).toBe(1)
    await p.clock.runFor(1000)
    await expect(item(p, 0)).toContainText('83%')
    await phases()
    await button(p, 'Pause simulation').click()
    await expect.poll(count).toBe(0)
    await p.clock.runFor(4000)
    await expect(item(p, 0)).toContainText('83%')
    await expect(item(p, 1).locator('[role=progressbar] span')).toHaveCSS('animation-name', 'none')
    await button(p, 'Resume simulation').click()
    await p.clock.runFor(800)
    await expect(item(p, 1)).toContainText('Reserving storage')
    await expect(item(p, 2)).toContainText('Processing image')
    await p.clock.runFor(600)
    await expect(item(p, 0)).toContainText('Confirming100%')
    await expect(item(p, 1)).toContainText('Uploading')
    await expect(item(p, 3)).toContainText('Uploaded')
    await phases()
    await p.clock.runFor(2400)
    await expect(item(p, 0)).toContainText('Uploaded')
    await expect(item(p, 0).getByRole('progressbar')).toHaveCount(0)
    expect(await geometry(rows)).toEqual(initial)
    await button(p, 'Reset').click()
    await expect(item(p, 0)).toContainText('68%')
    await expect.poll(count).toBe(0)
    await button(p, 'Start simulation').click()
    await expect.poll(count).toBe(1)
    await p.evaluate(() => (location.hash = 'avatar'))
    await expect(p.locator('article h1')).toHaveText('Avatar')
    await expect.poll(count).toBe(0)
  })
  test('failed transfers retain their progress, keyboard retry and cancellation update both groups', async ({
    page: p,
  }) => {
    await p.clock.install()
    await open(p)
    await p.clock.pauseAt(new Date(Date.now() + 1000))
    await button(p, 'Simulate failure').press('Enter')
    await expect(item(p, 0)).toContainText('Transfer failed68%')
    const other = group(p, 1, 'B · Brand')
    const failed = other.getByRole('listitem').first()
    await expect(failed.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '68')
    await button(other, 'Retry Winter portrait.webp').press('Space')
    await expect(item(p, 0)).toContainText('Queued')
    await button(other, 'Cancel Moonrise.jpg').click()
    await expect(item(p, 2)).toContainText('Cancelled')
    await p.clock.runFor(1800)
    await expect(item(p, 0)).toContainText('Processing image')
    await p.clock.runFor(18000)
    await expect(item(p, 0)).toContainText('Uploaded')
    await expect(failed).toContainText('Uploaded')
    await expect(item(p, 2).getByRole('progressbar')).toHaveCount(0)
    await expect(button(p, 'Start simulation')).toBeDisabled()
  })
})
