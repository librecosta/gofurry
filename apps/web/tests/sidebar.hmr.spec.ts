import { test, expect, type Page, type Locator } from '@playwright/test'
const root = (p: Page, i = 0) => p.locator('article [data-collapsed]').nth(i)
const nav = (p: Page, i = 0) => root(p, i).locator('nav')
const current = (list: Locator) => list.locator('[aria-current=page]')
const btn = (p: Page | Locator, name: string) => p.getByRole('button', { name, exact: true })
const link = (p: Page | Locator, name: string) => p.getByRole('link', { name, exact: true })
const toggle = (p: Page, i = 0) => root(p, i).locator('button[aria-expanded]').last()
const tip = (p: Page) => p.getByRole('tooltip')
const box = async (el: Locator) => (await el.boundingBox())!
const offset = (el: Locator) => el.evaluate(n => n.scrollTop)
const longName = 'Shared resources and reference collections'
async function open(p: Page, theme = 'light') {
  await p.goto('/workspace/lab/ui/?appearance=' + theme + '#sidebar-navigation')
  await expect(nav(p)).toBeVisible()
  await p.evaluate(() => document.fonts.ready)
}
async function fits(p: Page) {
  expect(
    await p
      .locator('article,article nav')
      .evaluateAll(els =>
        Math.max(
          document.documentElement.scrollWidth - innerWidth,
          ...els.map(el => el.scrollWidth - el.clientWidth),
        ),
      ),
  ).toBeLessThanOrEqual(1)
}
async function setRail(p: Page, i: number, collapsed: boolean) {
  const button = toggle(p, i)
  await button.click()
  await expect(button).toHaveAttribute('aria-expanded', String(!collapsed))
  await expect(root(p, i)).toHaveCSS('width', collapsed ? '56px' : '248px')
}
async function rows(n: Locator) {
  return n.getByRole('link').evaluateAll(links =>
    links.map(el => {
      const item = el.getBoundingClientRect(),
        svg = el.querySelector('svg')!,
        icon = svg.getBoundingClientRect()
      return {
        width: item.width,
        height: item.height,
        start: item.left - el.closest('nav')!.getBoundingClientRect().left,
        icon: svg.outerHTML,
        size: icon.width,
        center: icon.y + icon.height / 2 - item.y,
        text: el.textContent,
      }
    }),
  )
}
async function within(el: Locator, viewport: Locator) {
  await expect
    .poll(() =>
      el.evaluate(e => {
        const item = e.getBoundingClientRect(),
          nav = e.closest('nav')!.getBoundingClientRect()
        return item.y >= nav.y - 1 && item.bottom <= nav.bottom + 1
      }),
    )
    .toBe(true)
  await expect(viewport).toBeVisible()
}

test.describe('Workspace UI Gallery Sidebar', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test.beforeEach(({ page }) => {
    page.on('pageerror', error => {
      throw error
    })
    page.on('console', message => {
      if (['warning', 'error'].includes(message.type()))
        expect(message.text()).not.toMatch(
          /ResizeObserver|unique.*key|same key|validateDOMNesting|unmounted component/i,
        )
    })
  })
  for (const theme of ['light', 'dark']) {
    test(
      theme + ' shares content and geometry, isolates colors, hover, press and rail focus',
      async ({ page: p }) => {
        await open(p, theme)
        const dark = theme === 'dark'
        const brand = dark ? 'rgb(232, 163, 111)' : 'rgb(166, 78, 29)'
        const neutral = dark ? 'rgb(56, 59, 65)' : 'rgb(232, 234, 237)'
        const soft = dark ? 'rgb(57, 47, 40)' : 'rgb(255, 243, 233)'
        await expect(nav(p)).toHaveAccessibleName('A · Neutral Surface')
        await expect(nav(p, 1)).toHaveAccessibleName('B · Brand Soft')
        expect((await box(nav(p))).y).toEqual((await box(nav(p, 1))).y)
        for (const collapsed of [false, true]) {
          const data = await rows(nav(p))
          expect(data).toEqual(await rows(nav(p, 1)))
          expect(data).toHaveLength(9)
          for (const row of data)
            expect(row).toMatchObject({
              width: collapsed ? 36 : 224,
              height: 36,
              start: collapsed ? 10 : 12,
              size: 18,
              center: 18,
            })
          for (const i of [0, 1]) {
            const n = nav(p, i)
            await expect(n).toHaveCSS('width', collapsed ? '56px' : '248px')
            const active = current(n)
            await expect(active).toHaveAccessibleName('Private gallery')
            await expect(active).toHaveCSS('background-color', i ? soft : neutral)
            await expect(active).toHaveCSS(
              'color',
              i ? brand : dark ? 'rgb(214, 215, 218)' : 'rgb(48, 50, 56)',
            )
            await expect(active.locator('svg')).toHaveCSS('color', brand)
            await expect(active).toHaveCSS('border-radius', '6px')
            await expect(active).toHaveCSS('font-size', '13px')
            await expect(active).toHaveCSS('font-weight', '450')
            expect(
              await active.evaluate(e => ['::before', '::after'].map(ps => getComputedStyle(e, ps).content)),
            ).toEqual(['none', 'none'])
            const other = link(n, 'Wallpaper pool')
            const before = await box(other)
            expect(before.y - (await box(active)).y).toBe(38)
            await other.hover()
            const hover = dark ? 'rgb(48, 50, 55)' : 'rgb(240, 241, 243)'
            await expect(other).toHaveCSS('background-color', hover)
            await expect(active).toHaveCSS('background-color', i ? soft : neutral)
            await p.mouse.down()
            await expect(other).toHaveCSS('background-color', dark ? 'rgb(55, 57, 63)' : 'rgb(231, 232, 235)')
            expect(await box(other)).toEqual(before)
            await expect(other).toHaveCSS('transform', 'none')
            await p.mouse.move(2, 1)
            await p.mouse.up()
            await active.hover()
            await expect(active).not.toHaveCSS('background-color', hover)
            await expect(active.locator('svg')).toHaveCSS('color', brand)
            await expect(active).toHaveCSS('box-shadow', 'none')
            await p.mouse.move(2, 1)
          }
          if (!collapsed) {
            await setRail(p, 0, true)
            await expect(nav(p, 1)).toHaveCSS('width', '248px')
            await setRail(p, 1, true)
          }
        }
        await link(nav(p, 1), 'My artwork').click()
        for (const i of [0, 1]) {
          await expect(current(nav(p, i))).toHaveAccessibleName('My artwork')
          await expect(nav(p, i).locator('span')).toHaveCount(0)
        }
        await fits(p)
      },
    )
  }
  test('groups, counts, independent auxiliary actions, truncated names and disabled links', async ({
    page: p,
  }) => {
    await open(p)
    const n = nav(p)
    await expect(n.getByRole('group')).toHaveCount(3)
    await expect(n.getByRole('group', { name: 'Personal space' })).toBeVisible()
    await expect(n.locator('hr')).toHaveCount(1)
    await expect(n.locator('hr')).toHaveCSS('border-top-width', '1px')
    await expect(n.locator('hr')).toHaveAttribute('aria-hidden', 'true')
    await expect(n.locator('[role=menu],[role=tab],[role=tree],a button,button button')).toHaveCount(0)
    const zero = link(n, 'Wallpaper pool').getByText('0', { exact: true })
    await expect(link(n, 'Wallpaper pool')).toHaveAccessibleDescription('0')
    await expect(zero).toHaveCSS('font-variant-numeric', 'tabular-nums')
    await expect(zero).toHaveCSS('font-size', '12px')
    const long = link(n, longName)
    const text = long.getByText(longName)
    await expect(text).toHaveCSS('text-overflow', 'ellipsis')
    expect(await text.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true)
    await expect(long.getByText('12')).toBeVisible()
    expect((await box(long.getByText('12'))).x + (await box(long.getByText('12'))).width).toBeCloseTo(
      (await box(zero)).x + (await box(zero)).width,
    )
    await current(n).hover()
    await p.waitForTimeout(650)
    await expect(tip(p)).toHaveCount(0)
    await long.hover()
    await expect(tip(p)).toHaveText(longName)
    const disabled = link(n, 'Offline cache')
    await expect(disabled).toBeDisabled()
    await expect(disabled).not.toHaveAttribute('href')
    await disabled.hover()
    await expect(disabled).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await disabled.click({ force: true })
    await expect(current(n)).toHaveAccessibleName('Private gallery')
    await btn(p, '简体中文').click()
    await expect(link(n, '协作素材与参考文件 · Shared resources')).toBeVisible()
    await expect(n.locator('a > svg:not([aria-hidden=true])')).toHaveCount(0)
    await fits(p)
  })
  test('keeps real addresses, standard browser gestures, history, Tab order and Enter activation', async ({
    page: p,
  }) => {
    await open(p)
    const n = nav(p),
      first = link(n, 'Overview'),
      second = link(n, 'Private gallery'),
      other = link(n, 'Wallpaper pool')
    await expect(other).toHaveAttribute('href', /product=wallpapers#sidebar-navigation$/)
    for (const middle of [true, false]) {
      const opening = p.context().waitForEvent('page')
      await other.click(middle ? { button: 'middle' } : { modifiers: ['ControlOrMeta'] })
      const child = await opening
      await expect(child).toHaveURL((await other.getAttribute('href'))!)
      await child.close()
      await expect(current(n)).toHaveAccessibleName('Private gallery')
    }
    const native = p.evaluate(
      () =>
        new Promise<boolean>(resolve =>
          window.addEventListener('contextmenu', event => resolve(!event.defaultPrevented), { once: true }),
        ),
    )
    await other.click({ button: 'right' })
    expect(await native).toBe(true)
    await first.focus()
    await p.keyboard.press('Tab')
    await expect(second).toBeFocused()
    await p.keyboard.press('Shift+Tab')
    await expect(first).toBeFocused()
    await expect(first).toHaveCSS('outline-style', 'solid')
    await p.keyboard.press('Enter')
    for (const i of [0, 1]) await expect(current(nav(p, i))).toHaveAccessibleName('Overview')
    await other.click()
    await expect(current(nav(p, 1))).toHaveAccessibleName('Wallpaper pool')
    await p.goBack()
    await expect(current(n)).toHaveAccessibleName('Overview')
    expect(
      await p.locator('article [id]').evaluateAll(els => new Set(els.map(e => e.id)).size === els.length),
    ).toBe(true)
  })
  test('right hints stay outside overflow, hand off quickly and close on Escape, click and expansion', async ({
    page: p,
  }) => {
    await open(p, 'dark')
    const n = nav(p),
      button = toggle(p)
    await setRail(p, 0, true)
    await expect(button).toHaveAccessibleName('Expand sidebar')
    const first = link(n, 'Overview')
    await first.hover()
    await p.waitForTimeout(160)
    await expect(tip(p)).toHaveCount(0)
    await expect(tip(p)).toHaveText('Overview')
    expect((await box(tip(p))).x).toBeGreaterThan((await box(n)).x + 36)
    await expect(first).not.toHaveAttribute('aria-describedby')
    await current(n).hover()
    await expect(tip(p)).toHaveText('Private gallery', { timeout: 450 })
    await current(n).click()
    await expect(tip(p)).toHaveCount(0)
    await p.keyboard.press('Tab')
    const next = link(n, 'Wallpaper pool')
    await expect(next).toBeFocused()
    await expect(tip(p)).toHaveText('Wallpaper pool', { timeout: 450 })
    await p.keyboard.press('Escape')
    await expect(tip(p)).toHaveCount(0)
    await expect(next).toBeFocused()
    await p.keyboard.press('Tab')
    await expect(tip(p)).toHaveText('Submissions')
    await setRail(p, 0, false)
    await expect(tip(p)).toHaveCount(0)
    await expect(button).toBeFocused()
  })

  test('folder disclosure, adjacent creation and the single collapsed area button are independent', async ({
    page: p,
  }) => {
    await open(p)
    const n = nav(p, 2),
      disclosure = btn(n, 'Folders')
    const section = p.locator('[id="' + (await disclosure.getAttribute('aria-controls')) + '"]')
    await expect(disclosure).toHaveAttribute('aria-expanded', 'true')
    await expect(section).toBeVisible()
    await expect(current(n)).toHaveAccessibleName('Illustrations')
    await disclosure.press('Space')
    await expect(section).toBeHidden()
    await expect(disclosure).toHaveAttribute('aria-expanded', 'false')
    const url = p.url()
    await btn(n, 'New folder').press('Enter')
    await expect(section).toBeVisible()
    await expect(section.getByRole('link')).toHaveCount(5)
    await expect(p.getByText('Added to example · New folder 1')).toBeVisible()
    await expect(p).toHaveURL(url)
    await expect(current(n)).toHaveAccessibleName('Illustrations')
    await expect(n.locator('a button,button button,button a')).toHaveCount(0)
    await link(n, 'Winter collection').click()
    await expect(current(n)).toHaveAccessibleName('Winter collection')
    await setRail(p, 2, true)
    await expect(n.getByRole('link')).toHaveCount(2)
    await expect(n.getByRole('button')).toHaveCount(1)
    await expect(current(n)).toHaveCount(0)
    await expect(disclosure).toHaveAttribute('data-active', 'true')
    await expect(disclosure).toHaveAttribute('aria-expanded', 'false')
    await disclosure.press('Space')
    await expect(root(p, 2)).toHaveCSS('width', '248px')
    await expect(toggle(p, 2)).toBeFocused()
    await expect(current(n)).toHaveAccessibleName('Winter collection')
    await within(current(n), n)
    await link(n, 'All images').click()
    await setRail(p, 2, true)
    await expect(disclosure).not.toHaveAttribute('data-active')
    await expect(current(n)).toHaveAccessibleName('All images')
  })

  test('real wheel scroll, restored offset, keyboard reveal and stable footer across rapid toggles', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 960, height: 540 })
    await open(p)
    const n = nav(p),
      t = toggle(p)
    const footer = await box(t)
    const top = (await box(n)).y
    await n.hover()
    await p.mouse.wheel(0, 146)
    await expect.poll(() => offset(n)).toBe(146)
    expect(await box(t)).toEqual(footer)
    expect(await offset(nav(p, 1))).toBe(0)
    await expect(p.locator('[id="' + (await t.getAttribute('aria-controls')) + '"]')).toBeVisible()
    await setRail(p, 0, true)
    expect(await offset(n)).toBe(0)
    await t.press('Enter')
    await expect(t).toBeFocused()
    await expect.poll(() => offset(n)).toBe(146)
    await expect(n).toHaveCSS('width', '248px')
    for (let i = 0; i < 6; i++) await p.keyboard.press('Space')
    await expect(t).toHaveAttribute('aria-expanded', 'true')
    await expect(n).toHaveCSS('width', '248px')
    await expect.poll(() => offset(n)).toBe(146)
    expect(await box(t)).toEqual(footer)
    expect((await box(n)).y).toBe(top)
    await p.keyboard.press('Shift+Tab')
    await expect(link(n, 'Preferences')).toBeFocused()
    await within(link(n, 'Preferences'), n)
    await fits(p)
  })

  test('external collapse returns focus, clamps removed content and keeps an action single-shot', async ({
    page: p,
  }) => {
    await open(p)
    const cleanup = await p.evaluateHandle(async () => {
      const path = '/workspace/tests/sidebar.tsx'
      return (await import(path)).mount() as () => void
    })
    const n = p.getByRole('navigation', { name: 'Test directory' })
    await expect(n).toHaveCSS('width', '208px')
    const out = p.locator('[data-workspace-design]>output')
    const disabled = btn(n, 'Folder 0')
    await disabled.click({ force: true })
    await expect(out).toHaveText('0')
    await btn(n, 'Extra').press('Enter')
    await expect(out).toHaveText('1')
    await btn(n, 'Folder 1').press('Space')
    await expect(out).toHaveText('2')
    await btn(n, 'Extra').focus()
    const external = btn(p, 'External toggle')
    await external.evaluate(el => (el as HTMLButtonElement).click())
    await expect(n).toHaveCSS('width', '56px')
    await expect(btn(p, 'Expand sidebar')).toBeFocused()
    await within(btn(n, 'Folder 11'), n)
    await external.click()
    await expect(n).toHaveCSS('width', '208px')
    await btn(n, 'Folder 11').click()
    await expect(out).toHaveText('3')
    expect(await offset(n)).toBeGreaterThan(0)
    await external.click()
    await btn(p, 'Shorten').click()
    await external.click()
    await expect(n).toHaveCSS('width', '208px')
    expect(await offset(n)).toBe(0)
    expect(await n.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
    await cleanup.evaluate(stop => stop())
    await expect(n).toHaveCount(0)
  })
  test('constrained content, reduced motion, forced colors and layout stability', async ({ page: p }) => {
    await open(p, 'dark')
    const path = p.getByRole('navigation', { name: 'Current location' })
    const tabs = p.getByRole('tablist', { name: 'Image details' })
    const details = tabs.locator('[aria-selected=true]')
    const button = toggle(p, 2)
    await expect(root(p, 2)).toHaveCSS('transition-duration', '0.18s')
    await expect(root(p, 2)).toHaveCSS('transform', 'none')
    await expect(path.getByRole('button')).toHaveCount(1)
    await button.click()
    await expect(root(p, 2)).toHaveCSS('width', '56px')
    await expect(path.getByRole('button')).toHaveCount(0)
    await expect
      .poll(async () =>
        Math.abs(
          (await box(details.locator('span').first())).width -
            (await box(tabs.locator('[data-indicator]'))).width,
        ),
      )
      .toBeLessThan(0.8)
    await p.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    await expect(root(p, 2)).toHaveCSS('transition-duration', '0s')
    await button.press('Space')
    await expect(root(p, 2)).toHaveCSS('width', '248px')
    await expect(root(p, 2)).not.toHaveAttribute('data-resizing')
    const active = current(nav(p, 1))
    await expect(active).toHaveCSS('forced-color-adjust', 'none')
    await active.focus()
    await expect(active).toHaveCSS('outline-style', 'solid')
    await expect(active).toHaveCSS('outline-width', '2px')
    for (const width of [960, 720, 390, 1440]) {
      await p.setViewportSize({ width, height: 495 })
      await fits(p)
      await expect(current(nav(p))).toHaveAccessibleName('Private gallery')
    }
  })

  test('left drawer has one scrolling surface, working hints, layered Escape and focus restoration', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 960, height: 500 })
    await open(p, 'dark')
    const opener = btn(p, 'Open left drawer'),
      drawer = p.getByRole('dialog', { name: 'Workspace navigation' })
    await opener.click()
    await expect(drawer).toBeVisible()
    await expect.poll(async () => (await box(drawer)).x).toBe(0)
    const list = drawer.getByRole('navigation')
    await expect(list).toHaveAccessibleName('Product directory')
    await expect(drawer.getByRole('button')).toHaveCount(1)
    await expect(p.getByRole('link', { name: 'Private gallery', exact: true })).toHaveCount(1)
    const long = link(list, longName)
    await long.hover()
    await expect(tip(p)).toHaveText(longName)
    expect(
      await tip(p).evaluate(el => {
        const b = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(b.x + 8, b.y + 8))
      }),
    ).toBeTruthy()
    await p.keyboard.press('Escape')
    await expect(tip(p)).toHaveCount(0)
    await expect(drawer).toBeVisible()
    const last = link(list, 'Preferences')
    await last.scrollIntoViewIfNeeded()
    expect(
      await list.evaluate(el => {
        const body = el.closest('[role=dialog]')!.lastElementChild!
        return [el, body, body.parentElement!].filter(n => n.scrollHeight > n.clientHeight + 1).length
      }),
    ).toBe(1)
    await last.click()
    await expect(drawer).toHaveCount(0)
    await expect(opener).toBeFocused()
    await expect(current(nav(p))).toHaveAccessibleName('Preferences')
    await expect(current(nav(p, 1))).toHaveAccessibleName('Preferences')
  })
  test.describe('touch', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
    test('phone opens the same directory and follows links without hover', async ({ page: p }) => {
      for (const theme of ['light', 'dark']) {
        await open(p, theme)
        await fits(p)
        const opener = btn(p, 'Open left drawer')
        await opener.tap()
        const drawer = p.getByRole('dialog')
        await expect(drawer).toHaveCSS('width', '390px')
        const active = current(drawer)
        await expect(active).toHaveAccessibleName('Private gallery')
        await expect(active).toHaveCSS('height', '40px')
        await link(drawer, 'Wallpaper pool').tap()
        await expect(drawer).toHaveCount(0)
        await expect(opener).toBeFocused()
        await expect(current(nav(p))).toHaveAccessibleName('Wallpaper pool')
        await expect(tip(p)).toHaveCount(0)
        await fits(p)
      }
    })
  })
})
