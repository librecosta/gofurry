import { test, expect, type Page, type Locator } from '@playwright/test'
const gallery = '/workspace/lab/ui/'
const btn = (p: Page | Locator, name: string) => p.getByRole('button', { name, exact: true })
const choice = (p: Page | Locator, name: string) => p.getByRole('combobox', { name, exact: true })
const card = (p: Page) => p.locator('[data-toast]:visible:not([data-ending-style])')
const all = (p: Page) => p.locator('[data-toast]')
const region = (p: Page) => p.getByRole('region', { name: 'Notifications' })
const modal = (p: Page) => p.locator('[aria-modal=true]')
const box = async (el: Locator) => (await el.boundingBox())!
const press = (p: Page, key: string) => p.keyboard.press(key)
const open = async (p: Page, id = 'toast', theme = 'light') => {
  await p.goto(gallery + '?appearance=' + theme + '#' + id)
  await expect(p.locator('article h1')).toBeVisible()
  await p.evaluate(() => document.fonts.ready)
}
async function clock(p: Page) {
  await p.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await p.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
}
async function fixture(p: Page) {
  const cleanup = await p.evaluateHandle(async () => {
    const path = '/workspace/tests/feedback.tsx'
    return (await import(path)).mount() as () => void
  })
  await expect(btn(p, 'Brief')).toBeVisible()
  return cleanup
}

async function focusStyle(field: Locator) {
  return field.evaluate(el => {
    const control = el.closest<HTMLElement>('[data-variant]')!
    const css = getComputedStyle(control)
    return {
      before: getComputedStyle(control, '::before').content,
      after: getComputedStyle(control, '::after').content,
      border: css.borderTopColor,
      fill: css.backgroundColor,
      outline: css.outlineStyle,
      active: control.matches(':focus-within') || control.getAttribute('aria-expanded') === 'true',
    }
  })
}

test.describe('Workspace UI Gallery Feedback', () => {
  test('Focus B, filled error, outline, readonly and forced color fields have no external marker', async ({
    page: p,
  }) => {
    for (const dark of [false, true]) {
      await open(p, 'text-field', dark ? 'dark' : 'light')
      const field = p.getByLabel('Folder name', { exact: true }).first()
      const rest = await focusStyle(field)
      await field.focus()
      const focus = await focusStyle(field)
      expect(focus).toMatchObject({
        active: true,
        before: 'none',
        after: 'none',
        border: dark ? 'rgb(102, 108, 118)' : 'rgb(166, 172, 181)',
      })
      expect(focus.fill).not.toBe(rest.fill)
      await press(p, 'Tab')
      expect(await focusStyle(p.getByLabel('Image name', { exact: true }))).toMatchObject({
        active: true,
        before: 'none',
        border: dark ? 'rgb(133, 139, 149)' : 'rgb(119, 125, 135)',
      })
      const invalid = p.locator('article input[aria-invalid=true]').first()
      await invalid.focus()
      expect(await focusStyle(invalid)).toMatchObject({
        active: true,
        before: 'none',
        after: 'none',
        border: dark ? 'rgb(128, 72, 78)' : 'rgb(230, 180, 184)',
      })
      await expect(invalid).toHaveAccessibleDescription(/.+/)
      const ro = p.getByLabel('Read-only URL')
      await ro.focus()
      expect(await focusStyle(ro)).toMatchObject({ before: 'none', active: true })
    }
    await p.emulateMedia({ forcedColors: 'active' })
    const field = p.getByLabel('Folder name', { exact: true }).first()
    await field.focus()
    expect(await focusStyle(field)).toMatchObject({ before: 'none', outline: 'solid' })
    await expect(field.locator('..')).toHaveCSS('outline-width', '2px')
  })

  test('search, textarea, select, combobox, autocomplete and both multi-select anchors stay clear on open', async ({
    page: p,
  }) => {
    for (const [id, name] of [
      ['search-field', 'Instant filter'],
      ['textarea', 'Auto'],
      ['select', 'Filled MD'],
      ['select', 'Outline MD'],
      ['select', 'Ghost MD'],
      ['combobox', 'Tag'],
      ['combobox', 'Author'],
      ['multi-select', 'Inline'],
      ['multi-select', 'Detached'],
    ]) {
      await open(p, id)
      const input =
        id === 'textarea' || id === 'search-field' ? p.getByLabel(name, { exact: true }) : choice(p, name)
      if (name === 'Ghost MD') {
        await input.focus()
        await press(p, 'ArrowDown')
      } else await input.click()
      if (id === 'textarea') {
        await expect(input.locator('..').locator('> span[aria-hidden]')).toHaveCount(0)
        await expect(input.locator('..').locator('> label')).toHaveCount(1)
      }
      if (!['textarea', 'search-field'].includes(id)) await expect(p.getByRole('listbox')).toBeVisible()
      expect(await focusStyle(input), name).toMatchObject({ before: 'none', after: 'none', active: true })
      if (name !== 'Ghost MD') expect((await focusStyle(input)).border).not.toBe('rgba(0, 0, 0, 0)')
      await press(p, 'Escape')
      if (name === 'Ghost MD') await expect(input).toHaveCSS('outline-style', 'solid')
    }
  })

  test('modal inputs keep focus treatment without additional markers', async ({ page: p }) => {
    for (const [id, name] of [
      ['dialog', 'Create folder'],
      ['drawer', 'Edit image'],
    ]) {
      await open(p, id, 'dark')
      await btn(p, name).click()
      const input = modal(p).getByRole('textbox').first()
      await input.click()
      expect(await focusStyle(input)).toMatchObject({
        before: 'none',
        active: true,
        border: 'rgb(102, 108, 118)',
      })
    }
  })

  test('all tones, announcement priority, default timeouts and persistent loading reset in place', async ({
    page: p,
  }) => {
    await open(p)
    await clock(p)
    await expect(region(p)).toHaveAttribute('aria-live', 'polite')
    for (const [tone, delay] of [
      ['Success', 3000],
      ['Info', 3000],
      ['Warning', 5000],
      ['Error', 6000],
    ] as const) {
      const action = btn(p, tone)
      await action.click()
      await expect(card(p)).toHaveAttribute('data-tone', tone.toLowerCase())
      await expect(action).toBeFocused()
      await expect(card(p).locator('svg').first()).toHaveCSS('width', '18px')
      await expect(p.getByRole('alert')).toHaveCount(0)
      await p.clock.runFor(delay - 200)
      await expect(card(p)).toHaveCount(1)
      await p.clock.runFor(300)
      await expect(card(p)).toHaveCount(0)
    }
    await btn(p, 'Loading').click()
    const first = await card(p).elementHandle()
    await p.clock.runFor(18000)
    await btn(p, 'Loading').click()
    await expect(card(p)).toHaveCount(1)
    await btn(p, 'Finish move').click()
    await expect(card(p)).toHaveText('Moved 8 images')
    expect(await first!.evaluate(el => el.isConnected && el.dataset.tone === 'success')).toBe(true)
    await p.clock.runFor(2700)
    await expect(card(p)).toBeVisible()
    await p.clock.runFor(500)
    await expect(card(p)).toHaveCount(0)
  })

  test('individual hover, focus, visibility and overlapping pauses preserve remaining time', async ({
    page: p,
  }) => {
    await open(p)
    await clock(p)
    await btn(p, 'Show 3').click()
    const old = p.locator('[data-tone="success"][data-toast]:not([data-ending-style])')
    await p.clock.runFor(1200)
    await old.hover()
    const hidden = (value: boolean) =>
      p.evaluate(v => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: v })
        document.dispatchEvent(new Event('visibilitychange'))
      }, value)
    await hidden(true)
    await p.clock.runFor(8000)
    await expect(card(p)).toHaveCount(3)
    await hidden(false)
    await p.clock.runFor(2400)
    await expect(card(p)).toHaveCount(2)
    await expect(old).toBeVisible()
    await btn(old, 'Dismiss notification').focus()
    await p.mouse.move(20, 20)
    await p.clock.runFor(4000)
    await expect(card(p)).toHaveCount(1)
    await btn(p, 'Success').focus()
    await p.clock.runFor(1400)
    await expect(old).toBeVisible()
    await p.clock.runFor(700)
    await expect(old).toHaveCount(0)
  })

  test('strict mount, custom duration, persistence, explicit dismissal, protected slots and unmount', async ({
    page: p,
  }) => {
    await open(p, 'inline-notice')
    await clock(p)
    const cleanup = await fixture(p)
    await btn(p, 'Brief').click()
    await p.clock.runFor(800)
    await expect(card(p)).toHaveText('One second')
    await p.clock.runFor(400)
    await expect(card(p)).toHaveCount(0)
    await btn(p, 'Pin').click()
    await p.clock.runFor(10000)
    await expect(card(p)).toHaveText('Persistent')
    await btn(p, 'Unpin').click()
    await expect(card(p)).toHaveCount(0)
    await btn(p, 'Urgent').click()
    await expect(p.getByRole('alert')).toHaveText('Session expired')
    await btn(p, 'Fill slots').click()
    await expect(card(p)).toHaveText(['c', 'b', 'a'])
    await expect(p.locator('output')).toHaveText('1')
    await cleanup.evaluate(fn => fn())
    await expect(all(p)).toHaveCount(0)
    await expect(region(p)).toHaveCount(0)
  })

  test('independent IDs, vertical gaps, empty viewport hit testing, bounded bursts and removal', async ({
    page: p,
  }) => {
    await open(p)
    await btn(p, 'Success').click()
    await btn(p, 'Success').click()
    await expect(card(p)).toHaveCount(2)
    expect(new Set(await card(p).evaluateAll(els => els.map(el => el.dataset.toast))).size).toBe(2)
    await btn(p, 'Show 3').click()
    await expect(all(p)).toHaveCount(3)
    const stack = await Promise.all([0, 1, 2].map(i => box(card(p).nth(i))))
    for (const i of [1, 2]) {
      const above = stack[i],
        below = stack[i - 1]
      expect(below.y - above.y - above.height).toBe(8)
      expect(
        await p.evaluate(
          ({ x, y }) => !!document.elementFromPoint(x + 10, y - 4)?.closest('[aria-live="polite"]'),
          below,
        ),
      ).toBe(false)
    }
    await btn(card(p).nth(1), 'Dismiss notification').click()
    await expect(all(p)).toHaveCount(2)
    expect(await box(card(p).last())).toEqual(stack[1])
    await btn(card(p).first(), 'Dismiss notification').click()
    await expect(all(p)).toHaveCount(1)
    expect(await box(card(p))).toEqual(stack[0])
    await btn(p, 'Loading').click()
    for (let i = 0; i < 4; i++) await btn(p, 'Show 5').click()
    await expect(all(p)).toHaveCount(3)
    await expect(card(p).last()).toHaveAttribute('data-tone', 'loading')
    await expect(card(p).first()).toContainText('18 uploaded')
    await btn(p, 'Dismiss all').click()
    await expect(all(p)).toHaveCount(0)
    await expect(region(p)).toHaveCSS('pointer-events', 'none')
  })

  test('undo by F6 and pointer, focus restoration and one action per result', async ({ page: p }) => {
    await open(p)
    const trigger = btn(p, 'Move to Winter')
    await trigger.click()
    await trigger.click()
    await expect(card(p)).toHaveCount(1)
    await expect(p.locator('article')).toContainText('Winter collection')
    await expect(trigger).toBeFocused()
    await press(p, 'F6')
    await expect(region(p)).toBeFocused()
    await press(p, 'Tab')
    await expect(card(p)).toBeFocused()
    await press(p, 'Tab')
    await expect(btn(p, 'Undo')).toBeFocused()
    await press(p, 'Enter')
    await expect(card(p)).toHaveText('Move undone')
    await expect(card(p)).toBeFocused()
    await expect(p.locator('article')).toContainText('Recently added')
    await press(p, 'Escape')
    await expect(trigger).toBeFocused()
    await expect(all(p)).toHaveCount(0)
    await trigger.click()
    await btn(p, 'Undo').click()
    await expect(trigger).toBeFocused()
    await expect(btn(p, 'Undo')).toHaveCount(0)
    await expect(card(p)).toHaveText('Move undone')
  })

  test('keyboard action keeps focus when a sibling expires', async ({ page: p }) => {
    await open(p)
    await clock(p)
    await btn(p, 'Success').click()
    await btn(p, 'Move to Winter').click()
    await press(p, 'F6')
    await expect(region(p)).toBeFocused()
    await p.clock.runFor(6600)
    await expect(card(p)).toHaveCount(2)
    await press(p, 'Escape')
    await expect(btn(p, 'Move to Winter')).toBeFocused()
    await press(p, 'F6')
    await press(p, 'Tab')
    await press(p, 'Tab')
    await expect(btn(p, 'Undo')).toBeFocused()
    await p.clock.runFor(3400)
    await expect(card(p)).toHaveCount(1)
    await expect(btn(p, 'Undo')).toBeFocused()
    await press(p, 'Escape')
    await expect(btn(p, 'Move to Winter')).toBeFocused()
  })

  test('loading, failure, retry, racing requests, dismissal and late completion', async ({ page: p }) => {
    await open(p)
    await clock(p)
    const fail = btn(p, 'Simulate failure')
    await fail.click()
    await p.clock.runFor(1600)
    const item = card(p)
    await expect(item).toHaveAttribute('data-tone', 'error')
    const node = await item.elementHandle()
    await btn(p, 'Retry').click()
    await expect(item).toHaveAttribute('data-tone', 'loading')
    await expect(btn(p, 'Retry')).toHaveCount(0)
    await p.mouse.move(20, 30)
    await p.clock.runFor(1600)
    await expect(item).toHaveText('Changes saved')
    expect(await node!.evaluate(el => el.isConnected)).toBe(true)
    await p.clock.runFor(3200)
    await expect(item).toHaveCount(0)
    await fail.click()
    await p.clock.runFor(700)
    await btn(p, 'Save changes').click()
    await p.clock.runFor(900)
    await expect(item).toHaveAttribute('data-tone', 'loading')
    await p.clock.runFor(850)
    await expect(item).toHaveText('Changes saved')
    await fail.click()
    await btn(p, 'Dismiss notification').click()
    await p.clock.runFor(2500)
    await expect(item).toHaveCount(0)
    await fail.click()
    await p.locator('nav a[href="#inline-notice"]').click()
    await p.clock.runFor(2500)
    await expect(region(p)).toHaveCount(0)
    await expect(all(p)).toHaveCount(0)
  })

  test('background undo stays suspended while a dialog edits, local error and success never steal focus', async ({
    page: p,
  }) => {
    await open(p)
    await clock(p)
    await btn(p, 'Move to Winter').click()
    await p.clock.runFor(2100)
    await btn(p, 'Edit image').click()
    await p.clock.runFor(350)
    await expect(modal(p)).toBeVisible()
    await expect(p.locator('[data-toast=move]')).toBeHidden()
    await expect(btn(p, 'Undo')).toHaveCount(0)
    await expect(p.getByRole('navigation')).toHaveCount(0)
    await p.clock.runFor(12000)
    const input = modal(p).getByRole('textbox')
    await input.fill('art.jpg')
    await btn(modal(p), 'Copy link').click()
    await expect(card(p)).toHaveText('Image link copied')
    await input.focus()
    await p.clock.runFor(3400)
    await expect(input).toBeFocused()
    await expect(card(p)).toHaveCount(0)
    await btn(modal(p), 'Simulate failure').click()
    await expect(modal(p).getByRole('alert')).toContainText('Could not save')
    await expect(input).toHaveValue('art.jpg')
    await expect(card(p)).toHaveCount(0)
    await btn(modal(p), 'Save').click()
    await p.clock.runFor(400)
    await expect(modal(p)).toHaveCount(0)
    await expect(card(p)).toHaveCount(2)
    await expect(btn(p, 'Edit image')).toBeFocused()
    await expect(card(p).first()).toHaveText('Image details saved')
    await p.clock.runFor(2700)
    await expect(btn(p, 'Undo')).toBeVisible()
    await p.clock.runFor(1800)
    await expect(card(p)).toHaveCount(0)
    await btn(p, 'Edit image').click()
    await expect(modal(p).getByRole('textbox')).toHaveValue('art.jpg')
  })

  test('Drawer outlet, F6 and layered Escape, in-scope retry and portal teardown', async ({ page: p }) => {
    await open(p, 'toast', 'dark')
    await btn(p, 'Loading').click()
    await btn(p, 'Display settings').click()
    await expect(btn(modal(p), 'Close')).toBeFocused()
    await expect(card(p)).toHaveCount(0)
    await expect(region(p)).toHaveCount(1)
    await expect(btn(p, 'Show 3')).toHaveCount(0)
    const fail = btn(modal(p), 'Simulate failure')
    await fail.click()
    await expect(card(p)).toHaveText(/Saving/)
    await expect(card(p)).toHaveCSS('background-color', 'rgb(44, 46, 50)')
    await expect(fail).toBeFocused()
    await expect(btn(p, 'Retry')).toBeVisible()
    await press(p, 'F6')
    await press(p, 'Tab')
    await press(p, 'Tab')
    await expect(btn(p, 'Retry')).toBeFocused()
    await press(p, 'Escape')
    await expect(fail).toBeFocused()
    await expect(modal(p)).toBeVisible()
    await expect(card(p)).toHaveCount(0)
    await fail.click()
    await btn(p, 'Retry').click()
    await expect(card(p)).toHaveText('Changes saved')
    await expect(modal(p)).toBeVisible()
    await btn(p, 'Save settings').click()
    await expect(card(p)).toHaveAttribute('data-tone', 'loading')
    await press(p, 'Escape')
    await expect(modal(p)).toHaveCount(0)
    await expect(btn(p, 'Display settings')).toBeFocused()
    await expect(p.locator('[data-base-ui-inert]')).toHaveCount(0)
    await expect(all(p)).toHaveCount(1)
    await expect(card(p)).toHaveAttribute('data-toast', 'batch')
    await btn(p, 'Dismiss notification').click()
    await expect(all(p)).toHaveCount(0)
  })

  test('a page notification respects confirm, menu, popover, select and editable popup focus', async ({
    page: p,
  }) => {
    await open(p, 'inline-notice')
    const cleanup = await fixture(p)
    await btn(p, 'Pin').click()
    await btn(p, 'Confirm').click()
    await expect(btn(p, 'Cancel')).toBeFocused()
    await expect(card(p)).toHaveCount(0)
    await press(p, 'Escape')
    await expect(modal(p)).toHaveCount(0)
    await expect(card(p)).toBeVisible()
    await btn(p, 'Menu').press('Enter')
    await expect(p.getByRole('menuitem')).toBeFocused()
    await press(p, 'Escape')
    await expect(btn(p, 'Menu')).toBeFocused()
    await btn(p, 'Panel').click()
    await btn(p, 'Copy').click()
    await expect(btn(p, 'Copy')).toBeFocused()
    await press(p, 'Escape')
    await expect(btn(p, 'Panel')).toBeFocused()
    for (const name of ['Picker', 'Query', 'Tags']) {
      const field = choice(p, name)
      await field.click()
      await expect(p.getByRole('listbox')).toBeVisible()
      await press(p, 'Escape')
      await expect(p.getByRole('listbox')).toHaveCount(0)
      await expect(field).toBeFocused()
      await expect(p.locator('[data-toast=sticky]')).toBeVisible()
    }
    await cleanup.evaluate(fn => fn())
    await expect(all(p)).toHaveCount(0)
  })

  test('positions use viewport coordinates, equal geometry, evaluated opacity timing and gap to the edge', async ({
    page: p,
  }) => {
    for (const width of [1440, 960]) {
      await p.setViewportSize({ width, height: 840 })
      for (const theme of ['light', 'dark']) {
        await open(p, 'toast', theme)
        await btn(p, 'Copy link').click()
        const toast = card(p)
        await expect(toast).toHaveCSS('opacity', '1')
        await expect(toast).toHaveCSS('transition-duration', '0.15s')
        await expect(toast).toHaveCSS('transition-property', 'opacity')
        await expect(toast).toHaveCSS('transform', 'none')
        await expect(toast).toHaveCSS('border-radius', '8px')
        await expect(toast).toHaveCSS('box-shadow', /inset/)
        await expect(toast).toHaveCSS(
          'background-color',
          theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(44, 46, 50)',
        )
        expect(await box(toast)).toEqual({ x: (width - 320) / 2, y: 772, width: 320, height: 44 })
        await p.getByRole('radio', { name: 'B · Bottom Right' }).click()
        expect(await box(toast)).toEqual({ x: width - 344, y: 772, width: 320, height: 44 })
        await expect(toast).toHaveText('Image link copied')
        expect(await toast.evaluate(el => !!el.closest('[data-workspace-design]'))).toBe(true)
        const ended = p.evaluate(
          () =>
            new Promise(resolve => {
              document.addEventListener('transitionstart', function watch(e) {
                const el = e.target as HTMLElement
                if (!el.matches('[data-toast][data-ending-style]')) return
                document.removeEventListener('transitionstart', watch)
                resolve([
                  getComputedStyle(el).transitionDuration,
                  getComputedStyle(el).transform,
                  getComputedStyle(el).pointerEvents,
                ])
              })
            }),
        )
        await btn(p, 'Dismiss all').click()
        expect(await ended).toEqual(['0.12s', 'none', 'none'])
        await expect(all(p)).toHaveCount(0)
      }
    }
  })

  test('long results, single keyboard action and forced colors under reduced motion', async ({ page: p }) => {
    await p.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
    await p.setViewportSize({ width: 960, height: 364 })
    await open(p, 'inline-notice')
    const cleanup = await fixture(p)
    await btn(p, 'Long').click()
    const toast = card(p)
    await expect(toast).toHaveCSS('outline-style', 'solid')
    await expect(toast).toHaveCSS('transition-duration', '0s')
    expect(await toast.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    // A long unbroken message must start inside the scrollport even at low heights.
    const text = toast.locator('h2')
    expect((await box(text)).y).toBeGreaterThanOrEqual((await box(toast)).y)
    expect(await toast.evaluate(el => el.scrollHeight)).toBeGreaterThan((await box(toast)).height)
    await btn(p, 'Check').click()
    await expect(p.locator('output')).toHaveText('1')
    await expect(toast).toHaveText('Done')
    await btn(p, 'Brief').click()
    await btn(p, 'Dismiss notification').click()
    await expect(all(p)).toHaveCount(1)
    await cleanup.evaluate(fn => fn())
  })

  test('InlineNotice plain and subtle, optional text, local recovery and independent field errors', async ({
    page: p,
  }) => {
    for (const theme of ['light', 'dark']) {
      await open(p, 'inline-notice', theme)
      const page = p.locator('article')
      await expect(page.getByRole('alert')).toHaveCount(0)
      await expect(page.getByRole('status')).toHaveCount(0)
      for (const tone of ['info', 'success', 'warning', 'error']) {
        const plain = page.locator('section [data-variant=plain][data-tone=' + tone + ']')
        const subtle = page.locator('section [data-variant=subtle][data-tone=' + tone + ']')
        await expect(plain).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
        await expect(subtle).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
        await expect(subtle).toHaveCSS('border-radius', '8px')
        await expect(subtle).toHaveCSS('box-shadow', 'none')
        await expect(subtle).toHaveCSS('padding', '12px')
        await expect(plain.locator('svg')).toHaveCSS('width', '16px')
        await expect(subtle.locator('svg')).toHaveCSS('width', '18px')
        expect(await subtle.innerText()).toEqual(await plain.innerText())
      }
      await btn(p, 'View usage').click()
      await expect(page.getByText(/Originals use/)).toBeVisible()
      await btn(p, 'Retry').click()
      await expect(page.getByRole('status')).toHaveText('Loading tags…')
      await expect(page.getByRole('status')).toHaveText('Loaded 24 tags')
      const name = page.getByRole('textbox')
      await name.fill('Local edit')
      await btn(p, 'Save').click()
      await expect(page.getByRole('alert')).toHaveText(/Could not save/)
      await expect(name).not.toHaveAttribute('aria-invalid', 'true')
      await expect(name).toHaveValue('Local edit')
      await btn(p, 'Dismiss message').click()
      await expect(page.getByRole('alert')).toHaveCount(0)
      await expect(page.locator('button button')).toHaveCount(0)
    }
    await p.emulateMedia({ forcedColors: 'active' })
    await btn(p, 'Replay').click()
    await p.locator('article').getByRole('textbox').press('Shift+Tab')
    await expect(btn(p, 'Retry')).toBeFocused()
    await expect(btn(p, 'Retry')).toHaveCSS('outline-style', 'solid')
  })

  test.describe('touch', () => {
    test.use({ hasTouch: true, isMobile: true })
    test('both positions converge, touch undo, close, long text, landscape and narrow notice', async ({
      page: p,
    }) => {
      for (const [width, height] of [
        [390, 844],
        [844, 390],
        [320, 560],
      ]) {
        await p.setViewportSize({ width, height })
        await open(p, 'toast', 'dark')
        for (const position of ['A · Bottom Center', 'B · Bottom Right']) {
          await p.getByRole('radio', { name: position }).tap()
          await btn(p, 'Move to Winter').tap()
          const b = await box(card(p))
          expect(b.x).toBeGreaterThanOrEqual(16)
          expect(2 * b.x + b.width).toBeCloseTo(width)
          expect(b.y + b.height).toBeLessThanOrEqual(height - 16)
          await btn(p, 'Undo').tap()
          await expect(card(p)).toHaveText('Move undone')
          await btn(p, 'Dismiss all').tap()
          await expect(all(p)).toHaveCount(0)
        }
        await btn(p, 'Show 5').tap()
        await expect(all(p)).toHaveCount(3)
        const top = await box(card(p).last())
        expect(top.y).toBeGreaterThan(0)
        for (let i = 3; i > 0; i--) {
          const row = card(p).first()
          expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
          await btn(row, 'Dismiss notification').tap()
          await expect(all(p)).toHaveCount(i - 1)
        }
        await open(p, 'inline-notice', 'dark')
        await btn(p, 'Save').tap()
        await expect(p.getByRole('alert')).toBeVisible()
        expect(
          await p
            .locator('article div[data-tone]')
            .evaluateAll(els => els.every(el => el.scrollWidth <= el.clientWidth + 1)),
        ).toBe(true)
        expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        const message = btn(p, 'Dismiss message')
        const bounds = await box(message)
        // The icon button extends its touch area by 8 px on each side.
        expect(bounds.x).toBeGreaterThanOrEqual(8)
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width - 8)
        await message.tap()
        await expect(p.getByRole('alert')).toHaveCount(0)
      }
    })
  })
})
