import { expect, test, type Page, type Locator } from '@playwright/test'

const button = (p: Page | Locator, name: string) => p.getByRole('button', { name, exact: true })
const input = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
const choice = (p: Page, name: string) => p.getByRole('combobox', { name, exact: true })
const option = (p: Page, name: string) => p.getByRole('option', { name, exact: true })
const radio = (p: Page, name: string) => p.getByRole('radio', { name, exact: true })
const box = async (el: Locator) => (await el.boundingBox())!
const drawer = (p: Page) => p.locator('[data-side] > [aria-modal=true]')
const child = (p: Page) => p.locator('[aria-modal=true][data-nested]')
const body = (p: Page) => drawer(p).locator('> div').nth(1)
const opener = (p: Page) => button(p, 'Edit image')
const escape = (p: Page) => p.keyboard.press('Escape')
async function ready(p: Page) {
  await expect(drawer(p)).toHaveAttribute('data-open', '')
  await expect(drawer(p)).toHaveCSS('transform', 'none')
}
async function close(p: Page) {
  await escape(p)
  await expect(drawer(p)).toHaveCount(0)
}
const fixture = (p: Page) =>
  p.evaluateHandle(async () => {
    const path = '/workspace/tests/drawer.tsx'
    return (await import(path)).mount() as () => void
  })
async function controls(p: Page) {
  const cleanup = await fixture(p)
  await button(p, 'Finish').click()
  await expect(drawer(p)).toHaveCount(0)
  await button(p, 'Controls').click()
  await ready(p)
  return cleanup
}
async function bounds(p: Page, width: number, left = false) {
  await ready(p)
  const vp = p.viewportSize()!
  expect(await box(drawer(p))).toEqual({ x: left ? 0 : vp.width - width, y: 0, width, height: vp.height })
  expect(
    await drawer(p).evaluate(el => [
      el.scrollWidth - el.clientWidth,
      document.documentElement.scrollWidth - innerWidth,
    ]),
  ).toEqual([0, 0])
}
async function command(p: Page, tag: string, command: string) {
  await button(p, 'Actions for ' + tag).click()
  await p.getByRole('menuitem', { name: command }).click()
  await expect(child(p)).toHaveCSS('opacity', '1')
  await expect(p.getByRole('menu')).toHaveCount(0)
}

test.describe('Workspace UI Gallery Drawer', () => {
  test.beforeEach(async ({ page: p }) => {
    await p.setViewportSize({ width: 1440, height: 900 })
    await p.goto('/workspace/lab/ui/#drawer')
    await expect(opener(p)).toBeVisible()
    await p.evaluate(() => document.fonts.ready)
  })

  test('four widths and either physical edge, modal name, header, no translated background', async ({
    page: p,
  }) => {
    const background = async () =>
      Promise.all(['nav', 'article', 'header'].map(s => box(p.locator(s).first())))
    const before = await background()
    for (const [size, width] of [
      ['SM', 320],
      ['MD', 400],
      ['LG', 480],
      ['XL', 640],
    ] as const) {
      await radio(p, size).click()
      const left = size === 'LG' || size === 'XL'
      await radio(p, left ? 'Left' : 'Right').click()
      await opener(p).click()
      await bounds(p, width, left)
      await expect(drawer(p)).toHaveRole('dialog')
      await expect(drawer(p)).toHaveAccessibleName('Image information')
      await expect(drawer(p)).toHaveCSS('border-radius', '0px')
      await expect(drawer(p)).toHaveCSS(
        'box-shadow',
        left ? / -1px 0px .* -?6px 0px/ : / 1px 0px .* -6px 0px/,
      )
      await expect(button(p, 'Close')).toBeFocused()
      await expect(p.getByRole('navigation')).toHaveCount(0)
      expect(await background()).toEqual(before)
      expect(
        await p.evaluate(() => {
          const ids = Array.from(document.querySelectorAll('[id]'), el => el.id)
          return ids.length - new Set(ids).size
        }),
      ).toBe(0)
      await expect(p.locator('button button')).toHaveCount(0)
      await button(p, 'Close').click()
      await expect(drawer(p)).toHaveCount(0)
      await expect(opener(p)).toBeFocused()
      expect(await background()).toEqual(before)
    }
  })

  test('default open, custom width, ref, dismissal veto, icon callbacks and removed trigger', async ({
    page: p,
  }) => {
    const cleanup = await fixture(p)
    await bounds(p, 415)
    await expect(drawer(p)).toHaveAccessibleName('Preset')
    await expect(drawer(p)).toBeFocused()
    await p.mouse.click(40, 66)
    await expect(drawer(p)).toHaveCount(1)
    await expect(p.locator('#events')).toHaveText('dialog')
    await close(p)
    const icon = button(p, 'Preset')
    await expect(icon).toBeFocused()
    await expect(button(p, 'Blocked')).toBeDisabled()
    await icon.click()
    await ready(p)
    await expect(p.locator('#events')).toHaveText('dialog,escape-key,trigger-press,dialog')
    await button(p, 'Finish').click()
    await expect(drawer(p)).toHaveCount(0)
    await expect(p.locator('#events')).toHaveText('dialog,escape-key,trigger-press,dialog,close-press')
    await button(p, 'Temporary').click()
    await bounds(p, 400)
    await expect(button(p, 'Dismiss')).toBeInViewport({ ratio: 1 })
    await button(p, 'Remove opener').click()
    await close(p)
    await expect(icon).toBeFocused()
    await cleanup.evaluate(fn => fn())
  })

  test('menu opens a controlled task, focuses the requested field and restores its surviving button', async ({
    page: p,
  }) => {
    await fixture(p)
    await ready(p)
    await close(p)
    const command = button(p, 'Commands')
    await command.press('Enter')
    await p.getByRole('menuitem', { name: 'Edit' }).click()
    await ready(p)
    await expect(input(p, 'Name')).toBeFocused()
    await expect(p.getByRole('menu')).toHaveCount(0)
    await button(p, 'Done').click()
    await expect(command).toBeFocused()
  })

  test('focus loop, no dismissal while selecting text, no backdrop click-through or leaked locks', async ({
    page: p,
  }) => {
    const panel = drawer(p)
    const original = await box(button(p, 'Manage tags'))
    const locks = () =>
      p.evaluate(() => [document.body.style.overflow, document.documentElement.style.overflow])
    const before = await locks()
    await opener(p).press('Enter')
    await ready(p)
    await p.keyboard.press('Shift+Tab')
    await expect(button(p, 'Save')).toBeFocused()
    await p.keyboard.press('Tab')
    await expect(button(p, 'Close')).toBeFocused()
    for (let i = 0; i < 12; i++) {
      await p.keyboard.press('Tab')
      await expect.poll(() => panel.evaluate(el => el.contains(document.activeElement))).toBe(true)
    }
    const name = input(p, 'File name')
    await name.hover()
    await p.mouse.down()
    await p.mouse.move(600, 120, { steps: 7 })
    await p.mouse.up()
    await expect(panel).toHaveAttribute('data-open', '')
    await p.mouse.click(original.x + 15, original.y + 14)
    await expect(panel).toHaveCount(0)
    await expect(opener(p)).toBeFocused()
    await expect(p.locator('[data-base-ui-inert]')).toHaveCount(0)
    expect(await locks()).toEqual(before)
    await button(p, 'Manage tags').click()
    await expect(panel).toHaveAccessibleName('Manage tags')
  })

  test('image draft validates, discards and commits edits, suggestions, notes and detached tags', async ({
    page: p,
  }) => {
    const file = input(p, 'File name'),
      author = choice(p, 'Author'),
      tags = choice(p, 'Tags'),
      url = input(p, 'Source URL')
    for (const method of ['Cancel', 'Escape', 'Backdrop']) {
      await opener(p).click()
      await ready(p)
      await expect(file).toHaveValue('summit.jpg')
      await file.fill('temporary')
      if (method === 'Cancel') await button(p, method).click()
      else if (method === 'Escape') await escape(p)
      else await p.mouse.click(60, 40)
      await expect(drawer(p)).toHaveCount(0)
    }
    await opener(p).click()
    await ready(p)
    await file.fill('  ')
    await button(p, 'Save').click()
    await expect(file).toHaveAccessibleDescription('Enter a file name')
    await expect(file).toBeFocused()
    const long = 'LongFilename'.repeat(7) + '.jpg'
    await file.fill(long)
    await author.fill('Arct')
    await option(p, 'Arctic Studio').click()
    await url.fill('https://example.org/' + 'foo'.repeat(40))
    await expect(tags).toHaveAccessibleDescription('3 / 20')
    await tags.click()
    const list = p.getByRole('listbox').locator('..')
    await expect(list).toHaveCSS('opacity', '1')
    const a = await box(tags.locator('..')),
      b = await box(list)
    expect(b.y - a.y - a.height).toBeCloseTo(6, 0)
    expect(a.x).toBe(b.x)
    await option(p, 'Tiger').click()
    await tags.fill('Snow')
    await option(p, 'Snow Leopard').click()
    await escape(p)
    await button(p, 'Remove Fox').click()
    await expect(tags).toHaveAccessibleDescription('4 / 20')
    await input(p, 'Notes').fill('First')
    await input(p, 'Notes').press('Enter')
    await bounds(p, 400)
    await button(p, 'Save').click()
    await expect(opener(p)).toBeFocused()
    await expect(p.locator('article strong')).toHaveText(long)
    await opener(p).click()
    await ready(p)
    await expect(file).toHaveValue(long)
    await expect(url).toHaveValue('https://example.org/' + 'foo'.repeat(40))
    await expect(author).toHaveValue('Arctic Studio')
    await expect(tags).toHaveAccessibleDescription('4 / 20')
    await expect(input(p, 'Notes')).toHaveValue('First\n')
    await expect(button(p, 'Remove Fox')).toHaveCount(0)
  })

  test('local tags support create, validation, filtered rename and safe delete with fallback focus', async ({
    page: p,
  }) => {
    await button(p, 'Manage tags').click()
    await ready(p)
    const search = p.getByRole('searchbox')
    const name = input(p, 'Tag name')
    await button(p, 'New tag').click()
    await expect(name).toBeFocused()
    await name.fill('Wolf')
    await button(p, 'Create').click()
    await expect(name).toHaveAccessibleDescription('Tag name already in use')
    await name.fill('Fox cub')
    await name.press('Enter')
    await expect(button(p, 'New tag')).toBeFocused()
    await search.fill('Fox')
    await command(p, 'Fox cub', 'Rename')
    await expect(name).toBeFocused()
    expect(
      await name.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart!, el.selectionEnd!)),
    ).toBe('Fox cub')
    await p.keyboard.type('Fox trail')
    await button(p, 'Save').click()
    const target = button(p, 'Actions for Fox trail')
    await expect(target).toBeFocused()
    await expect(search).toHaveValue('Fox')
    await command(p, 'Fox trail', 'Delete')
    await expect(child(p)).toHaveRole('alertdialog')
    await expect(button(p, 'Cancel')).toBeFocused()
    await button(p, 'Cancel').click()
    await expect(target).toBeFocused()
    await command(p, 'Fox trail', 'Delete')
    await button(p, 'Delete').click()
    await expect(target).toHaveCount(0)
    await expect(button(p, 'Actions for Fox')).toBeFocused()
    await expect(search).toHaveValue('Fox')
    await expect(drawer(p).locator('li')).toHaveCount(1)
    await command(p, 'Fox', 'Delete')
    await button(p, 'Delete').click()
    await expect(button(p, 'New tag')).toBeFocused()
    await expect(p.getByRole('status')).toHaveText('No matching tags')
  })

  test('nested confirmation dims only the drawer and preserves scroll, focus and background isolation', async ({
    page: p,
  }) => {
    for (const [theme, alpha] of [
      ['light', '0.28'],
      ['dark', '0.45'],
    ]) {
      await p.setViewportSize({ width: 960, height: 540 })
      await p.goto('/workspace/lab/ui/?appearance=' + theme + '#drawer')
      const launch = button(p, 'Manage tags')
      await launch.click()
      await ready(p)
      await expect(drawer(p)).toHaveAccessibleDescription('Edit tag names and review image counts.')
      const anchor = button(p, 'Actions for Forest')
      await anchor.scrollIntoViewIfNeeded()
      const scroll = () => body(p).evaluate(el => el.scrollTop)
      const y = await scroll()
      expect(y).toBeGreaterThan(0)
      await anchor.press('Enter')
      const item = p.getByRole('menuitem', { name: 'Delete' })
      await item.press('End')
      await p.keyboard.press('Enter')
      await expect(button(p, 'Cancel')).toBeFocused()
      await expect(child(p)).toHaveRole('alertdialog')
      const dim = 'rgba(0, 0, 0, ' + alpha + ')'
      const backdrop = p.locator(
        '[data-base-ui-portal] > [aria-hidden=true][data-open][data-base-ui-inert]:not([data-size])',
      )
      await expect(backdrop).toHaveCount(1)
      await expect(backdrop).toHaveCSS('background-color', dim)
      const shade = () =>
        drawer(p).evaluate(el => {
          const s = getComputedStyle(el.parentElement!, '::after')
          return [s.backgroundColor, s.opacity]
        })
      await expect.poll(shade).toEqual([dim, '1'])
      await expect(p.getByRole('navigation')).toHaveCount(0)
      await expect(p.getByRole('searchbox')).toHaveCount(0)
      await p.keyboard.press('Shift+Tab')
      await expect(button(p, 'Delete')).toBeFocused()
      await p.keyboard.press('Tab')
      await expect(button(p, 'Cancel')).toBeFocused()
      await p.mouse.click(915, 30)
      await expect(child(p)).toBeVisible()
      await escape(p)
      await expect(child(p)).toHaveCount(0)
      await expect(anchor).toBeFocused()
      await expect.poll(shade).toEqual([dim, '0'])
      expect(await scroll()).toBe(y)
      await expect(p.getByRole('navigation')).toHaveCount(0)
      await close(p)
      await expect(launch).toBeFocused()
      await expect(p.locator('[data-base-ui-inert]')).toHaveCount(0)
    }
  })

  test('immediate settings survive reopening, slider capture and layered select and tooltip', async ({
    page: p,
  }) => {
    const open = button(p, 'Display settings')
    await open.click()
    await bounds(p, 320)
    await expect(drawer(p).locator('> div')).toHaveCount(2)
    const names = p.getByRole('switch', { name: 'Show file names' })
    await names.click()
    await radio(p, 'Fit').click()
    await radio(p, 'Ascending').click()
    const slider = p.getByRole('slider')
    await slider.locator('..').hover()
    await p.mouse.down()
    await p.mouse.move(950, 260, { steps: 8 })
    await p.mouse.up()
    await expect(slider).toHaveValue('96')
    const sort = choice(p, 'Default sort')
    await sort.click()
    await option(p, 'File name').click()
    await expect(sort).toBeFocused()
    await sort.press('Enter')
    await expect(option(p, 'File name')).toBeFocused()
    await p.keyboard.press('End')
    await expect(option(p, 'File size')).toBeFocused()
    await p.keyboard.press('Enter')
    await expect(sort).toHaveText(/File size/)
    await sort.click()
    await expect(p.getByRole('listbox')).toBeVisible()
    await expect(option(p, 'File size')).toBeFocused()
    await escape(p)
    await expect(sort).toBeFocused()
    await button(p, 'Restore defaults').hover()
    await expect(p.getByRole('tooltip')).toHaveText('Restore defaults')
    await escape(p)
    await expect(p.getByRole('tooltip')).toHaveCount(0)
    await close(p)
    await open.click()
    await ready(p)
    await expect(names).toHaveAttribute('aria-checked', 'false')
    await expect(slider).toHaveValue('96')
    await expect(radio(p, 'Fit')).toBeChecked()
    await expect(radio(p, 'Ascending')).toBeChecked()
    await expect(sort).toHaveText(/File size/)
    await button(p, 'Restore defaults').click()
    await expect(slider).toHaveValue('160')
    await sort.click()
    await expect(sort).toHaveAttribute('aria-expanded', 'true')
    await expect(option(p, 'Date added')).toBeFocused()
    expect(await sort.evaluate(el => getComputedStyle(el, '::before').content)).toBe('none')
    await escape(p)
    await expect(sort).toBeFocused()
    await close(p)
    await expect(open).toBeFocused()
  })

  test('editing and IME in nested fields, list above the scrollport and clean teardown', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 960, height: 520 })
    const cleanup = await controls(p)
    const season = choice(p, 'Season')
    await season.fill('Win')
    await option(p, 'Winter').click()
    await expect(season).toHaveValue('Winter')
    await season.fill('Aut')
    await escape(p)
    await expect(season).toHaveValue('Winter')
    await button(p, 'Clear selection').click()
    await expect(season).toHaveValue('')
    await button(p, 'Toggle loading').click()
    await season.click()
    await expect(p.getByText('Looking up seasons')).toBeVisible()
    await escape(p)
    await button(p, 'Toggle loading').click()
    const cdp = await p.context().newCDPSession(p)
    for (const name of ['Season', 'Free']) {
      const editor = choice(p, name)
      await editor.click()
      await cdp.send('Input.imeSetComposition', { text: 'qiu', selectionStart: 3, selectionEnd: 3 })
      await p.keyboard.press('Enter')
      await expect(editor).toBeFocused()
      await cdp.send('Input.insertText', { text: '秋' })
      await expect(option(p, '秋')).toBeVisible()
      await editor.press('ArrowDown')
      await editor.press('Enter')
      await expect(editor).toHaveValue('秋')
      await expect(p.locator('#submissions')).toHaveText('0')
    }
    const free = choice(p, 'Free')
    await free.fill('Win')
    await option(p, 'Winter').click()
    await expect(free).toHaveValue('Winter')
    await free.fill('Manual')
    await escape(p)
    await expect(free).toHaveValue('Manual')
    const many = choice(p, 'Many')
    await expect(many).toHaveAccessibleDescription('8 / 20')
    await many.click()
    await many.fill('Tag 8')
    await many.press('ArrowDown')
    await many.press('Enter')
    await expect(many).toHaveAccessibleDescription('9 / 20')
    await expect(p.locator('#submissions')).toHaveText('0')
    for (let n = 9; n < 20; n++) {
      await many.fill('Tag ' + n)
      await option(p, 'Tag ' + n).click()
    }
    await expect(many).toHaveAccessibleDescription(/20 \/ 20/)
    await many.fill('Tag 21')
    await expect(option(p, 'Tag 21')).toHaveAttribute('aria-disabled', 'true')
    await escape(p)
    await bounds(p, 400)
    await button(p, 'Details').click()
    await button(p, 'Inside').click()
    await escape(p)
    await expect(button(p, 'Details')).toBeFocused()
    await button(p, 'Child').click()
    await choice(p, 'Choice').click()
    await option(p, 'Winter').click()
    await expect(choice(p, 'Choice')).toHaveText(/Winter/)
    await choice(p, 'Choice').click()
    await expect(p.getByRole('listbox')).toBeVisible()
    await cleanup.evaluate(fn => fn())
    await expect(p.locator('[aria-modal=true],[data-base-ui-inert],[role=listbox]')).toHaveCount(0)
    await opener(p).click()
    await ready(p)
  })

  test('light overlays keep dark portal scope and flip near the viewport edge', async ({ page: p }) => {
    await p.goto('/workspace/lab/ui/?appearance=dark#drawer')
    await p.setViewportSize({ width: 960, height: 700 })
    await opener(p).click()
    await ready(p)
    const tags = choice(p, 'Tags')
    await tags.click()
    const list = p.getByRole('listbox').locator('..')
    await expect(list).toHaveAttribute('data-side', 'top')
    await expect(list).toHaveCSS('opacity', '1')
    const a = await box(tags.locator('..')),
      b = await box(list)
    expect(a.y - b.y - b.height).toBeCloseTo(6, 0)
    const surface = await drawer(p).evaluate(el => getComputedStyle(el).backgroundColor)
    await expect(list).toHaveCSS('background-color', surface)
    expect(
      await list.evaluate(el => !!el.closest('[data-workspace-design]') && !el.closest('[aria-modal=true]')),
    ).toBe(true)
    await option(p, 'Tiger').click()
    await escape(p)
    await expect(tags).toBeFocused()
    await close(p)
  })

  test('independent scroll keeps actions visible at 960 and whole panel reachable at tiny height', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 960, height: 416 })
    await opener(p).hover()
    await p.mouse.wheel(0, 110)
    const article = p.locator('article')
    await expect.poll(async () => (await box(article)).y).toBeLessThan(56)
    const before = await box(article)
    await opener(p).click()
    await bounds(p, 400)
    const header = button(p, 'Close'),
      footer = button(p, 'Save')
    const fixed = [await box(header), await box(footer)]
    await p.mouse.move(310, 150)
    await p.mouse.wheel(0, 280)
    await body(p).hover()
    await p.mouse.wheel(0, 540)
    await expect.poll(() => body(p).evaluate(el => el.scrollTop)).toBeGreaterThan(0)
    expect([await box(header), await box(footer)]).toEqual(fixed)
    expect(await drawer(p).evaluate(el => el.scrollHeight - el.clientHeight)).toBe(0)
    await input(p, 'Notes').press('Shift+Tab')
    await expect(choice(p, 'Tags')).toBeInViewport()
    await close(p)
    expect(await box(article)).toEqual(before)
    await p.setViewportSize({ width: 960, height: 264 })
    await opener(p).click()
    await ready(p)
    await button(p, 'Cancel').click()
    await expect(opener(p)).toBeFocused()
  })

  test('travel stays monotone in each direction with no scale and rapid reversals clean up', async ({
    page: p,
  }) => {
    for (const left of [false, true]) {
      await radio(p, left ? 'Left' : 'Right').click()
      const monitor = await p.evaluateHandle(() => {
        const samples: { x: number; scale: number; out: boolean }[] = []
        let active = true
        function sample() {
          const panel = document.querySelector('[data-side]>[aria-modal=true]')
          if (panel) {
            const style = getComputedStyle(panel)
            const matrix = style.transform === 'none' ? new DOMMatrix() : new DOMMatrix(style.transform)
            samples.push({
              x: matrix.e,
              scale: matrix.a * matrix.d,
              out: panel.hasAttribute('data-ending-style'),
            })
          }
          if (active) requestAnimationFrame(sample)
        }
        sample()
        return () => {
          active = false
          return samples
        }
      })
      await opener(p).click()
      await ready(p)
      await expect(drawer(p)).toHaveCSS('transition-duration', '0.2s')
      await close(p)
      const frames = await monitor.evaluate(stop => stop())
      expect(frames.every(f => f.scale === 1)).toBe(true)
      for (const out of [false, true]) {
        const values = frames.filter(f => f.out === out).map(f => (left ? -f.x : f.x))
        expect(values.some(x => x > 0 && x < 400)).toBe(true)
        for (const [i, x] of values.entries()) {
          expect(x).toBeGreaterThanOrEqual(0)
          expect(x).toBeLessThanOrEqual(400)
          if (i) expect((values[i - 1] - x) * (out ? -1 : 1)).toBeGreaterThanOrEqual(-0.1)
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      await opener(p).click()
      await expect(drawer(p)).toHaveAttribute('data-open', '')
      await escape(p)
      await expect(p.locator('[aria-modal=true][data-open]')).toHaveCount(0)
    }
    await expect(p.locator('[aria-modal=true],[data-base-ui-inert]')).toHaveCount(0)
    await expect(opener(p)).toBeFocused()
    await p.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
    await opener(p).press('Space')
    await bounds(p, 400, true)
    await expect(drawer(p)).toHaveCSS('transition-duration', '0s')
    await expect(drawer(p)).toHaveCSS('outline-style', 'solid')
    await close(p)
  })

  test.describe('touch', () => {
    test.use({ isMobile: true, hasTouch: true })
    test('phone width, touch scrolling, landscape and field access under height changes', async ({
      page: p,
    }) => {
      await p.setViewportSize({ width: 390, height: 844 })
      for (const size of ['SM', 'LG', 'XL', 'MD']) {
        await radio(p, size).tap()
        await opener(p).tap()
        await bounds(p, 390)
        const title = await box(drawer(p).getByRole('heading'))
        const dismiss = await box(button(p, 'Close'))
        expect(dismiss.y + dismiss.height / 2).toBeCloseTo(title.y + title.height / 2)
        await expect(input(p, 'File name')).not.toBeFocused()
        if (size !== 'MD') {
          await button(p, 'Close').tap()
          await expect(drawer(p)).toHaveCount(0)
        }
      }
      await input(p, 'File name').tap()
      await p.setViewportSize({ width: 390, height: 420 })
      await input(p, 'File name').fill('small.jpg')
      await choice(p, 'Author').fill('Wren')
      await option(p, 'Wren').tap()
      await choice(p, 'Tags').tap()
      await option(p, 'Wolf').tap()
      await escape(p)
      await input(p, 'Notes').tap()
      await expect(input(p, 'Notes')).toBeInViewport()
      await expect(button(p, 'Save')).toBeInViewport({ ratio: 1 })
      await button(p, 'Save').tap()
      await expect(drawer(p)).toHaveCount(0)
      await p.setViewportSize({ width: 844, height: 390 })
      await button(p, 'Manage tags').tap()
      await bounds(p, 480)
      await p.getByRole('searchbox').tap()
      const session = await p.context().newCDPSession(p)
      // A tap during a native fling stops scrolling without dispatching click.
      const scrolled = await body(p).evaluateHandle(el => {
        const state = { ended: false }
        el.addEventListener(
          'scrollend',
          () => {
            state.ended = true
          },
          { once: true },
        )
        return state
      })
      for (let i = 0; i <= 12; i++) {
        await session.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: 510, y: 330 - i * 16 }],
        })
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect.poll(() => scrolled.evaluate(state => state.ended)).toBe(true)
      expect(await body(p).evaluate(el => el.scrollTop)).toBeGreaterThan(0)
      await expect(button(p, 'Close')).toBeInViewport({ ratio: 1 })
      await button(p, 'Close').tap()
      await expect(drawer(p)).toHaveCount(0)
      await expect(p.locator('article strong')).toHaveText('small.jpg')
    })
  })
})
