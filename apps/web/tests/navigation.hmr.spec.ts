import { test, expect, type Page, type Locator } from '@playwright/test'

const tabs = (p: Page, name: string) => p.getByRole('tablist', { name, exact: true })
const nav = (p: Page, name: string) => p.getByRole('navigation', { name, exact: true })
const btn = (p: Page | Locator, name: string) => p.getByRole('button', { name, exact: true })
const selected = (list: Locator) => list.locator('[aria-selected=true], [aria-current=page]')
const entry = (list: Locator, i: number) => list.getByRole('tab').nth(i)
const line = (list: Locator) => list.locator('[data-indicator]')
const press = (p: Page, key: string) => p.keyboard.press(key)
const details = (p: Page) => tabs(p, 'Image information')
const categories = (p: Page) => tabs(p, 'Image categories')
const slider = (p: Page) => p.getByRole('slider', { name: 'Container width' })

async function open(p: Page, id = 'tabs', mode = 'light') {
  await p.goto('/workspace/lab/ui/?appearance=' + mode + '#' + id)
  await expect(p.locator('article h1')).toBeVisible()
  await p.evaluate(() => document.fonts.ready)
}
async function fixture(p: Page) {
  await open(p)
  const cleanup = await p.evaluateHandle(async () => {
    const path = '/workspace/tests/navigation.tsx'
    return (await import(path)).mount() as () => void
  })
  await expect(tabs(p, 'Dynamic')).toBeVisible()
  return cleanup
}
async function geometry(list: Locator) {
  await expect(line(list)).toHaveCount(1)
  await expect
    .poll(() =>
      list.evaluate(el => {
        const active = el.querySelector('[aria-selected=true], [aria-current=page]')!
        const area = active.firstElementChild!.getBoundingClientRect()
        const mark = el.querySelector('[data-indicator]')!.getBoundingClientRect()
        return Math.max(
          Math.abs(area.left - mark.left),
          Math.abs(area.right - mark.right),
          Math.abs(active.getBoundingClientRect().bottom - mark.bottom),
          Math.abs(mark.height - 2),
        )
      }),
    )
    .toBeLessThan(0.8)
}
async function inView(item: Locator) {
  await expect
    .poll(() =>
      item.evaluate(el => {
        const viewport = el.parentElement!.parentElement!.getBoundingClientRect()
        const r = el.getBoundingClientRect()
        return r.left >= viewport.left - 1 && r.right <= viewport.right + 1
      }),
    )
    .toBe(true)
}
async function fits(p: Page) {
  expect(
    await p
      .locator('article,article nav ol')
      .evaluateAll(els =>
        Math.max(
          document.documentElement.scrollWidth - innerWidth,
          ...els.map(el => el.scrollWidth - el.clientWidth),
        ),
      ),
  ).toBeLessThanOrEqual(1)
}
async function newTab(p: Page, link: Locator, middle = false) {
  const popup = p.context().waitForEvent('page')
  await link.click(middle ? { button: 'middle' } : { modifiers: ['ControlOrMeta'] })
  const child = await popup
  await expect(child).toHaveURL((await link.getAttribute('href'))!)
  await child.close()
}

test.describe('Workspace UI Gallery Navigation', () => {
  test.beforeEach(({ page }) => {
    page.on('pageerror', e => {
      throw e
    })
    page.on('console', message => {
      if (['warning', 'error'].includes(message.type()))
        expect(message.text()).not.toMatch(
          /ResizeObserver|unique.*key|same key|validateDOMNesting|unmounted component/i,
        )
    })
  })
  test('connected panels, single keyboard stop and independent content-width indicators', async ({
    page: p,
  }) => {
    await open(p)
    await expect(p.locator('article').getByRole('tablist')).toHaveCount(4)
    await expect(p.locator('article h2').first()).toHaveText('Underline')
    await expect(selected(details(p))).toHaveText('Basic information')
    await expect(selected(categories(p))).toHaveAccessibleName('All images 128')
    for (const list of [details(p), categories(p)]) {
      await expect(list.locator('[role=tab][tabindex="0"]')).toHaveCount(1)
      await expect(entry(list, 0)).toHaveCSS('height', '36px')
      await expect(entry(list, 0)).toHaveCSS('font-size', '13px')
      await expect(list).toHaveCSS('gap', '8px')
      await geometry(list)
    }
    const a = details(p)
    await entry(a, 0).focus()
    await press(p, 'ArrowRight')
    await expect(entry(a, 1)).toBeFocused()
    await expect(selected(a)).toHaveText('Source')
    for (const list of [a, categories(p)]) {
      const tab = selected(list)
      const panel = p.locator('[id="' + (await tab.getAttribute('aria-controls')) + '"]')
      await expect(panel).toHaveRole('tabpanel')
      await expect(panel).toHaveAttribute('aria-labelledby', (await tab.getAttribute('id'))!)
      await expect(panel).toContainText(list === a ? 'Local import' : 'All files')
    }
    await press(p, 'Tab')
    await expect(p.getByRole('tabpanel', { name: 'Source' }).first()).toBeFocused()
    await press(p, 'Shift+Tab')
    await expect(entry(a, 1)).toBeFocused()
    await press(p, 'End')
    await press(p, 'ArrowLeft')
    await press(p, 'Home')
    await expect(entry(a, 0)).toBeFocused()
    await entry(details(p), 3).click()
    await expect(selected(a)).toHaveText('Display settings')
    await expect(selected(tabs(p, 'Collections'))).toHaveText('All')
    await entry(a, 2).hover()
    await geometry(a)
    await geometry(categories(p))
    await expect(p.locator('article button button, article a button')).toHaveCount(0)
    expect(
      await p.locator('article [id]').evaluateAll(els => new Set(els.map(e => e.id)).size === els.length),
    ).toBe(true)
  })
  test('short, mixed scripts, icons, changing counts, disabled and rapid switching', async ({ page: p }) => {
    await open(p, 'tabs', 'dark')
    for (const list of [details(p), categories(p)]) {
      await entry(list, 0).focus()
      for (const key of ['ArrowRight', 'ArrowRight', 'Home', 'ArrowRight', 'ArrowRight']) await press(p, key)
      await geometry(details(p))
      await geometry(categories(p))
      await expect(line(details(p))).toHaveCSS('background-color', 'rgb(232, 163, 111)')
    }
    const tab = selected(categories(p))
    await expect(tab).toHaveAccessibleName('Unfiled 8')
    await expect(tab.locator('svg')).toHaveCSS('width', '16px')
    await press(p, 'ArrowRight')
    await expect(entry(categories(p), 3)).toBeDisabled()
    await press(p, 'Enter')
    await expect(tab).toHaveAccessibleName('Unfiled 8')
    await btn(p, 'Update counts').click()
    await expect(tab).toHaveAccessibleName('Unfiled 0')
    await expect(entry(categories(p), 0)).toHaveAccessibleName('All images 1024')
    await geometry(details(p))
    await geometry(categories(p))
    await btn(p, '简体中文').click()
    await expect(selected(tabs(p, '图片分类'))).toHaveAccessibleName('未分类 0')
    await geometry(tabs(p, '图片信息'))
    await geometry(tabs(p, '图片分类'))
  })
  test('controlled updates, repeated activation, focus fallback, reorder and retained panel state', async ({
    page: p,
  }) => {
    const cleanup = await fixture(p)
    const controlled = tabs(p, 'External'),
      local = tabs(p, 'Dynamic')
    const output = p.locator('[data-workspace-design] > output')
    await inView(selected(controlled))
    await expect(selected(controlled)).toHaveText('Entry end')
    await btn(p, 'First').click()
    await inView(selected(controlled))
    await expect(selected(controlled)).toHaveText('Entry one')
    await entry(controlled, 0).click()
    await expect(output).toHaveText('')
    await entry(controlled, 1).click()
    await entry(controlled, 1).click()
    await expect(output).toHaveText('two')
    await btn(p, 'Last').click()
    await btn(p, 'Rename').click()
    await expect(selected(controlled)).toHaveAccessibleName('保存先 • 文件 0')
    await geometry(controlled)
    await inView(selected(controlled))
    await expect(selected(local)).toHaveText('Entry two')
    const input = p.getByLabel('Edit two')
    await input.fill('retained')
    await entry(local, 0).click()
    await expect(input).toBeHidden()
    await input.evaluate(el => el.focus())
    await expect(input).not.toBeFocused()
    await entry(local, 1).click()
    await expect(input).toHaveValue('retained')
    // Model removal by the caller while focus is still on the selected tab.
    await btn(p, 'Remove').evaluate(button => (button as HTMLButtonElement).click())
    await expect(selected(local)).toBeFocused()
    await expect(selected(local)).toHaveText('Entry one')
    await expect(output).toHaveText('two,one,two,one')
    await btn(p, 'Reorder').click()
    await expect(entry(local, 4)).toHaveText('Entry new')
    await expect(selected(local)).toHaveText('Entry one')
    await geometry(local)
    await geometry(controlled)
    await cleanup.evaluate(unmount => unmount())
    await expect(local).toHaveCount(0)
  })
  test('manual activation keeps focus distinct and arrows scroll only the local viewport', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 1440, height: 900 })
    await open(p)
    const list = tabs(p, 'Settings sections')
    const back = btn(p, 'Scroll left'),
      forward = btn(p, 'Scroll right')
    await expect(back).toBeDisabled()
    const offset = () => list.evaluate(el => el.parentElement!.scrollLeft)
    const position = () => list.evaluate(el => el.getBoundingClientRect().top)
    const top = await position()
    await forward.click()
    await expect.poll(offset).toBeGreaterThan(100)
    await expect(selected(list)).toHaveText('Information')
    await back.click()
    await expect.poll(offset).toBe(0)
    await entry(list, 0).focus()
    await press(p, 'End')
    await expect(entry(list, 7)).toBeFocused()
    await inView(entry(list, 7))
    await expect(entry(list, 7)).toHaveCSS('outline-style', 'solid')
    await expect(selected(list)).toHaveText('Information')
    await geometry(list)
    await press(p, 'Enter')
    await expect(selected(list)).toHaveText('Shortcuts')
    await press(p, 'ArrowLeft')
    await press(p, 'Space')
    await expect(selected(list)).toHaveText('Storage')
    await press(p, 'Home')
    await press(p, 'Space')
    await expect(selected(list)).toHaveText('Information')
    await press(p, 'End')
    await press(p, 'Enter')
    await slider(p).press('End')
    await expect(forward).toHaveCount(0)
    const original = await list.evaluate(el => el.getBoundingClientRect().width)
    await slider(p).press('Home')
    await inView(selected(list))
    await expect(forward).toBeDisabled()
    expect(await list.evaluate(el => el.getBoundingClientRect().width)).toBe(original)
    expect(await position()).toBe(top)
    await geometry(list)
    await fits(p)
  })

  test('native links, history and new tabs with optional client navigation', async ({ page: p }) => {
    await open(p)
    const links = nav(p, 'Workspace sections')
    await expect(links.locator('[role=tab],[aria-selected],[aria-controls]')).toHaveCount(0)
    const wallpaper = links.getByRole('link', { name: 'Wallpapers' })
    await expect(wallpaper).toHaveAttribute('href', /section=wallpaper#tabs$/)
    await newTab(p, wallpaper, true)
    await newTab(p, wallpaper)
    await expect(selected(links)).toHaveText('Library')
    await wallpaper.click()
    await expect(p).toHaveURL(/section=wallpaper#tabs$/)
    await expect(selected(links)).toHaveText('Wallpapers')
    await geometry(links)
    await expect(line(links)).toHaveCSS('height', '2px')
    await press(p, 'Tab')
    await expect(links.getByRole('link', { name: 'Preferences' })).toBeFocused()
    await p.goBack()
    await expect(selected(links)).toHaveText('Library')
    await p.goForward()
    await expect(selected(links)).toHaveText('Wallpapers')
    const cleanup = await fixture(p)
    const local = nav(p, 'Local links')
    await expect(selected(local)).toHaveCSS('height', '32px')
    await expect(line(local)).toBeHidden()
    await inView(selected(local))
    await local.getByRole('link', { name: 'four 0' }).click()
    await expect(p.locator('[data-workspace-design] > output')).toHaveText('four')
    await nav(p, 'Local path').getByRole('button', { name: 'Show ancestors' }).click()
    await p.getByRole('menuitem', { name: 'Long folder two' }).click()
    await expect(p.locator('[data-workspace-design] > output')).toHaveText('four,two')
    await cleanup.evaluate(unmount => unmount())
  })
  test('semantic paths and native ancestor links, repeated names and inert measurement', async ({
    page: p,
  }) => {
    await open(p, 'breadcrumb')
    await expect(nav(p, 'Root').getByRole('listitem')).toHaveCount(1)
    await expect(nav(p, 'Two levels').getByRole('button')).toHaveCount(0)
    const repeated = nav(p, 'Repeated names')
    await expect(repeated.locator('ol > li')).toHaveCount(4)
    await expect(selected(repeated)).toHaveText('Art')
    await expect(selected(repeated)).not.toHaveAttribute('href')
    const link = repeated.getByRole('link', { name: 'Art' })
    await expect(link).toHaveAttribute('href', /folder=repeat-a#breadcrumb$/)
    await newTab(p, link, true)
    await link.click()
    await expect(repeated.getByRole('listitem')).toHaveCount(2)
    await expect(selected(repeated)).toHaveText('Art')
    await expect(nav(p, 'Deep path').getByRole('listitem')).toHaveCount(7)
    await expect(nav(p, 'Collection').getByRole('link')).toHaveCount(2)
    await expect(p.locator('article nav [inert] :is(a,button,[id],[tabindex])')).toHaveCount(0)
    await expect(p.locator('article ol li > svg:not([aria-hidden=true])')).toHaveCount(0)
    const long = nav(p, 'Long name')
    const end = selected(long)
    await expect(end).toHaveText(/^WinterLandscape.*OriginalResolution$/)
    expect(
      await end
        .locator('span')
        .evaluate(el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis'),
    ).toBe(true)
    await nav(p, 'Mixed names').getByRole('button').click()
    await expect(p.getByRole('menuitem')).toHaveText([
      '冬季旅行素材与高分辨率插画收藏',
      '北海道 · 冬の風景と街並み',
    ])
    await press(p, 'Escape')
    await fits(p)
  })
  test('responsive path restores ancestors and exposes a single keyboard menu in source order', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 1440, height: 720 })
    await open(p, 'breadcrumb', 'dark')
    const path = nav(p, 'Adjustable path'),
      more = btn(path, 'Show ancestors')
    const ancestors = ['Gallery', 'Illustrations', 'Wolves', 'Winter', '2026', 'Europe']
    await expect(more).toHaveCount(1)
    await expect(path.getByRole('link').first()).toHaveText('Gallery')
    await slider(p).press('End')
    await expect(more).toHaveCount(0)
    await expect(path.getByRole('link')).toHaveText(ancestors)
    await slider(p).press('Home')
    await expect(path.getByRole('link')).toHaveCount(0)
    await expect(selected(path)).toHaveText('Snow')
    await more.press('Enter')
    await expect(p.getByRole('menuitem')).toHaveText(ancestors)
    await press(p, 'Escape')
    await expect(more).toBeFocused()
    await more.press('Space')
    await expect(p.getByRole('menuitem').nth(2)).toHaveAttribute('href', /folder=fit-wolf#breadcrumb$/)
    await p.getByRole('menuitem').nth(2).click()
    await expect(p.getByRole('menu')).toHaveCount(0)
    await expect(selected(path)).toHaveText('Wolves')
    await slider(p).press('End')
    await expect(path.getByRole('link')).toHaveText(ancestors.slice(0, 2))
    await btn(p, 'Reset paths').click()
    await expect(path.getByRole('link')).toHaveText(ancestors)
    await p.setViewportSize({ width: 390, height: 510 })
    await expect(more).toHaveCount(1)
    await fits(p)
    await p.setViewportSize({ width: 1440, height: 480 })
    await expect(more).toHaveCount(0)
    await fits(p)
  })
  test('resizing, zoom-equivalent reflow, forced colors and reduced motion', async ({ page: p }) => {
    await p.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
    await open(p)
    await entry(categories(p), 2).click()
    await entry(details(p), 3).click()
    for (const width of [1440, 960, 720, 390, 1440]) {
      await p.setViewportSize({ width, height: 510 })
      await fits(p)
      await inView(selected(details(p)))
      await inView(selected(categories(p)))
      await geometry(details(p))
      await geometry(categories(p))
    }
    await expect(line(details(p))).toHaveCSS('transition-duration', /^(0s|0.001s)(, (0s|0.001s))*$/)
    await expect(selected(details(p))).toHaveCSS('text-decoration-line', 'underline')
    await expect(line(details(p))).toHaveCSS('forced-color-adjust', 'none')
    const soft = tabs(p, 'Collections')
    await expect(soft).toHaveCSS('gap', '4px')
    await entry(soft, 1).click()
    await expect(selected(soft)).toHaveCSS('text-decoration-line', 'underline')
    await open(p, 'breadcrumb')
    await expect(selected(nav(p, 'Root'))).toHaveCSS('text-decoration-line', 'underline')
  })
  test('late font metrics and a resizing drawer keep the active tab and current path visible', async ({
    page: p,
  }) => {
    let release!: () => void
    const pending = new Promise<void>(resolve => {
      release = resolve
    })
    await p.route(/\.woff2(?:\?|$)/, async route => {
      await pending
      await route.continue()
    })
    try {
      await p.goto('/workspace/lab/ui/#tabs', { waitUntil: 'domcontentloaded' })
      await details(p).waitFor()
      await expect.poll(() => p.evaluate(() => document.fonts.status)).toBe('loading')
      await geometry(details(p))
      await geometry(categories(p))
    } finally {
      release()
    }
    await p.evaluate(() => document.fonts.ready)
    await geometry(details(p))
    await geometry(categories(p))
    const cleanup = await fixture(p)
    await btn(p, 'Show drawer').click()
    const list = tabs(p, 'Drawer tabs')
    const path = nav(p, 'Drawer path')
    await expect(path.getByRole('button', { name: 'Show ancestors' })).toBeVisible()
    await inView(selected(list))
    await geometry(list)
    await btn(p, 'Resize').click()
    await expect(path.getByRole('link')).toHaveCount(4)
    await expect(path.getByRole('button')).toHaveCount(0)
    await inView(selected(list))
    await btn(p, 'Resize').click()
    await expect(path.getByRole('button')).toHaveCount(1)
    await geometry(list)
    await inView(selected(list))
    await path.getByRole('button').press('Enter')
    await expect(p.getByRole('menu')).toBeVisible()
    await press(p, 'Escape')
    await expect(path.getByRole('button')).toBeFocused()
    await press(p, 'Escape')
    await expect(p.getByRole('dialog')).toHaveCount(0)
    await cleanup.evaluate(unmount => unmount())
  })
  test('touch swipe does not activate items or move the page, tap and narrow breadcrumb remain usable', async ({
    browser,
    baseURL,
  }) => {
    const p = await browser.newPage({
      baseURL,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    })
    try {
      await open(p)
      const list = tabs(p, 'Settings sections')
      await list.scrollIntoViewIfNeeded()
      const area = (await list.boundingBox())!
      const top = area.y
      const session = await p.context().newCDPSession(p)
      for (let step = 0; step <= 10; step++) {
        await session.send('Input.dispatchTouchEvent', {
          type: step ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: 330 - step * 26, y: top + 18 }],
        })
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect.poll(() => list.evaluate(el => el.parentElement!.scrollLeft)).toBeGreaterThan(100)
      expect((await list.boundingBox())!.y).toBeCloseTo(top)
      await expect(selected(list)).toHaveText('Information')
      await expect(btn(p, 'Scroll left')).toBeHidden()
      await entry(list, 7).tap()
      await expect(selected(list)).toHaveText('Shortcuts')
      await inView(selected(list))
      await fits(p)
      await open(p, 'breadcrumb', 'dark')
      await slider(p).press('Home')
      const path = nav(p, 'Adjustable path')
      const text = selected(path).locator('span')
      await expect.poll(() => text.evaluate(el => el.clientWidth >= el.scrollWidth)).toBe(true)
      await path.getByRole('button').tap()
      await p.getByRole('menuitem', { name: 'Winter', exact: true }).tap()
      await expect(selected(path)).toHaveText('Winter')
      await fits(p)
    } finally {
      await p.close()
    }
  })
})
