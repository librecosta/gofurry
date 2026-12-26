import { test, expect, type Page, type Locator } from '@playwright/test'

const button = (p: Page | Locator, name: string) => p.getByRole('button', { name, exact: true })
const field = (p: Page, name: string) => p.getByRole('combobox', { name, exact: true })
const modal = (p: Page) => p.locator('[aria-modal=true]')
const box = async (l: Locator) => (await l.boundingBox())!
const escape = async (p: Page) => p.keyboard.press('Escape')
const option = (p: Page, name: string) => p.getByRole('option', { name, exact: true })
const folder = (p: Page) => p.getByRole('textbox', { name: 'Folder name' })
const create = (p: Page) => button(p, 'Create folder')
const fixture = (p: Page) =>
  p.evaluateHandle(async () => {
    const path = '/workspace/tests/dialog.tsx'
    return (await import(path)).mount() as () => void
  })
async function controls(p: Page) {
  const cleanup = await fixture(p)
  await button(p, 'Finish').click()
  await expect(modal(p)).toHaveCount(0)
  await button(p, 'Open controls').click()
  await expect(modal(p)).toHaveAccessibleName('Controls')
  return cleanup
}
async function confirmPage(p: Page) {
  await p.goto('/workspace/lab/ui/#confirm-dialog')
  await expect(button(p, 'Delete images')).toBeVisible()
}
async function checkBounds(p: Page, expected: number) {
  const { width, height } = p.viewportSize()!
  const safe = width <= 600 || height <= 460 ? 16 : 24
  const panel = modal(p)
  const b = await box(panel)
  expect(b.width).toBe(Math.min(expected, width - safe * 2))
  expect(b.x * 2 + b.width).toBeCloseTo(width)
  expect(b.y * 2 + b.height).toBeCloseTo(height)
  expect(b.y).toBeGreaterThanOrEqual(safe)
  expect(
    await panel.evaluate(el => [
      el.scrollWidth - el.clientWidth,
      document.documentElement.scrollWidth - innerWidth,
    ]),
  ).toEqual([0, 0])
}

test.describe('Workspace UI Gallery Dialog', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/workspace/lab/ui/#dialog')
    await expect(create(page)).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
  })

  test('modal semantics, focus loop, drag out, backdrop and repeated openings', async ({ page: p }) => {
    const panel = modal(p)
    const trigger = create(p)
    const behind = await box(button(p, 'Edit tags'))
    const styles = () =>
      p.evaluate(() => [document.body.style.overflow, document.documentElement.style.overflow])
    const before = await styles()
    await trigger.press('Enter')
    await expect(folder(p)).toBeFocused()
    await expect(p.locator('article button[aria-haspopup=dialog][aria-expanded=true]')).toHaveText(
      'Create folder',
    )
    await expect(panel).toHaveRole('dialog')
    await expect(panel).toHaveAccessibleName('Create folder')
    await expect(panel).toHaveAccessibleDescription('Create a folder in Illustrations / 2026.')
    await expect(p.locator('button button')).toHaveCount(0)
    expect(
      await p.evaluate(() => {
        const ids = Array.from(document.querySelectorAll('[id]'), el => el.id)
        return ids.length - new Set(ids).size
      }),
    ).toBe(0)
    await checkBounds(p, 440)
    await expect(p.getByRole('navigation')).toHaveCount(0)
    for (const key of ['Shift+Tab', 'Shift+Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab']) {
      await p.keyboard.press(key)
      await expect.poll(() => panel.evaluate(el => el.contains(document.activeElement))).toBe(true)
    }
    await folder(p).fill('temporary')
    await folder(p).hover()
    await p.mouse.down()
    await p.mouse.move(20, 20, { steps: 6 })
    await p.mouse.up()
    await expect(panel).toBeVisible()
    await p.mouse.click(behind.x + 10, behind.y + 10)
    await expect(panel).toHaveCount(0)
    await expect(trigger).toBeFocused()
    for (const name of ['Cancel', 'Close', 'Escape']) {
      await trigger.click()
      await expect(folder(p)).toHaveValue('')
      if (name === 'Escape') await escape(p)
      else await button(panel, name).click()
      await expect(panel).toHaveCount(0)
      await expect(trigger).toBeFocused()
    }
    expect(await styles()).toEqual(before)
    await expect(p.locator('[data-base-ui-inert]')).toHaveCount(0)
  })

  test('field errors, real form association, IME composition and Enter', async ({ page: p }) => {
    await create(p).click()
    const input = folder(p)
    const submit = button(p, 'Create')
    await expect(input).toBeFocused()
    expect(await input.evaluate((el: HTMLInputElement) => el.required)).toBe(true)
    expect(
      await submit.evaluate((el: HTMLButtonElement) =>
        el.form?.contains(document.querySelector('[aria-modal=true] input')),
      ),
    ).toBe(true)
    await input.fill('  ')
    await submit.click()
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await expect(input).toHaveAccessibleDescription('Enter a folder name')
    await expect(input).toBeFocused()
    const cdp = await p.context().newCDPSession(p)
    await cdp.send('Input.imeSetComposition', { text: 'xue', selectionStart: 3, selectionEnd: 3 })
    await p.keyboard.press('Enter')
    await expect(input).toBeFocused()
    await cdp.send('Input.insertText', { text: '雪' })
    await input.fill('雪原')
    await input.press('Enter')
    await expect(create(p)).toBeFocused()
    await expect(p.locator('article output')).toHaveText('Created 雪原')
  })

  test('menu hands focus to rename and gets it back after cancel and submit', async ({ page: p }) => {
    const more = button(p, 'More actions')
    const start = async (keyboard = false) => {
      const rename = p.getByRole('menuitem', { name: 'Rename' })
      if (keyboard) {
        await more.press('Enter')
        await expect(rename).toBeVisible()
        await p.keyboard.press('Enter')
      } else {
        await more.click()
        await rename.click()
      }
      await expect(p.locator('article button[aria-haspopup=dialog][aria-expanded=true]')).toHaveCount(0)
      await expect(p.getByRole('menu')).toHaveCount(0)
      await expect(folder(p)).toBeFocused()
      expect(
        await folder(p).evaluate((el: HTMLInputElement) =>
          el.value.slice(el.selectionStart!, el.selectionEnd!),
        ),
      ).toBe('Winter collection')
      await p.keyboard.type('Archive')
    }
    const before = await box(more)
    await start()
    await button(p, 'Cancel').click()
    await expect(more).toBeFocused()
    expect(await box(more)).toEqual(before)
    await start(true)
    await button(p, 'Save').click()
    await expect(more).toBeFocused()
    await expect(p.locator('article strong')).toHaveText('Archive')
  })

  test('default open, optional title, icon ref, dismissal policy, callbacks and removed trigger', async ({
    page: p,
  }) => {
    const cleanup = await fixture(p)
    await expect(modal(p)).toHaveAccessibleName('Preset')
    await checkBounds(p, 410)
    await expect(button(p, 'Finish')).toBeFocused()
    await p.mouse.click(20, 25)
    await expect(button(p, 'Finish')).toBeVisible()
    await escape(p)
    const opener = button(p, 'Preset')
    await expect(opener).toBeFocused()
    await expect(button(p, 'Unavailable')).toBeDisabled()
    await opener.click()
    await button(p, 'Finish').click()
    await expect(opener).toBeFocused()
    await expect(p.locator('#events')).toHaveText('escape-key,trigger-press,close-press')
    await button(p, 'Transient').click()
    await button(p, 'Unmount trigger').click()
    await escape(p)
    await expect(button(p, 'Fallback')).toBeFocused()
    await cleanup.evaluate(fn => fn())
  })

  test('Select, Combobox, Autocomplete and multiline editing respect parent form', async ({ page: p }) => {
    await controls(p)
    const season = field(p, 'Season')
    await season.click()
    await option(p, 'Autumn').click()
    await expect(season).toBeFocused()
    await season.click()
    await expect(option(p, 'Winter')).toBeVisible()
    await escape(p)
    await expect(season).toBeFocused()
    for (const name of ['Entity', 'Free']) {
      const input = field(p, name)
      await input.fill('Win')
      await expect(option(p, 'Winter')).toBeVisible()
      await input.press('ArrowDown')
      await input.press('Enter')
      await expect(input).toHaveValue('Winter')
      await expect(input).toBeFocused()
      await input.fill('Aut')
      await expect(option(p, 'Autumn')).toBeVisible()
      await escape(p)
      await expect(input).toBeFocused()
      await expect(p.getByRole('listbox')).toHaveCount(0)
    }
    const notes = p.getByRole('textbox', { name: 'Notes' })
    await notes.fill('Line')
    await notes.press('Enter')
    await expect(notes).toHaveValue('Line\n')
    await expect(p.locator('#submitted')).toHaveText('0')
    await button(p, 'Submit').click()
    await expect(p.locator('#submitted')).toHaveText('1')
    await escape(p)
    await expect(button(p, 'Open controls')).toBeFocused()
  })

  test('Menu, Tooltip and Popover dismiss in order, teardown removes portals', async ({ page: p }) => {
    const cleanup = await controls(p)
    const menu = button(p, 'Actions')
    await menu.click()
    await p.getByRole('menuitem', { name: 'Keep' }).click()
    await expect(menu).toBeFocused()
    await menu.press('Enter')
    await expect(p.getByRole('menu')).toBeVisible()
    await escape(p)
    await expect(menu).toBeFocused()
    await button(p, 'Help').hover()
    await expect(p.getByRole('tooltip')).toHaveText('Hint')
    await escape(p)
    await expect(p.getByRole('tooltip')).toHaveCount(0)
    await button(p, 'Info').click()
    await button(p, 'Inside').click()
    await escape(p)
    await expect(button(p, 'Info')).toBeFocused()
    await expect(p.getByRole('navigation')).toHaveCount(0)
    await menu.click()
    await expect(p.getByRole('menu')).toBeVisible()
    await cleanup.evaluate(fn => fn())
    await expect(p.locator('[role=menu], [aria-modal=true], [data-base-ui-inert]')).toHaveCount(0)
    await expect(create(p)).toBeEnabled()
    await create(p).click()
    await expect(folder(p)).toBeFocused()
  })

  test('Detached at 3, 8 and 20 tags, pointer and keyboard picks, cap and layered Escape', async ({
    page: p,
  }) => {
    const trigger = button(p, 'Edit tags')
    for (const count of [3, 8, 20]) {
      await p.getByRole('radio', { name: String(count), exact: true }).click()
      await trigger.click()
      const input = field(p, 'Tags')
      await expect(input).toHaveAccessibleDescription(
        count === 20 ? /Choose up to 20 tags.*20 \/ 20/ : count + ' / 20',
      )
      await checkBounds(p, 560)
      await input.click()
      const popup = p.getByRole('listbox').locator('..')
      await expect(popup).toBeVisible()
      const aligned = async () => {
        const a = await box(input.locator('..')),
          b = await box(popup)
        return Math.abs(a.x - b.x) + Math.abs(a.width - b.width) + Math.abs(b.y - a.y - a.height - 6)
      }
      await expect.poll(aligned).toBeLessThan(1)
      if (count === 20) {
        await input.fill('Starry')
        await expect(option(p, 'Starry Sky')).toHaveAttribute('aria-disabled', 'true')
        await expect(modal(p)).toContainText('Choose up to 20 tags')
      } else {
        await input.fill('Starry')
        await option(p, 'Starry Sky').click()
        await expect(input).toBeFocused()
        await input.fill('Digi')
        await input.press('ArrowDown')
        await input.press('Enter')
        await expect(input).toHaveAccessibleDescription(count + 2 + ' / 20')
        await expect.poll(aligned).toBeLessThan(1)
      }
      await escape(p)
      await expect(input).toBeFocused()
      await expect(p.getByRole('listbox')).toHaveCount(0)
      await button(p, 'Remove Wolf').click()
      await expect(button(p, 'Remove Wolf')).toHaveCount(0)
      if (count === 20) await button(p, 'Save').click()
      else await escape(p)
      await expect(trigger).toBeFocused()
    }
    await trigger.click()
    await expect(field(p, 'Tags')).toHaveAccessibleDescription('19 / 20')
  })

  test('normal and destructive confirmation use explicit actions and safe initial focus', async ({
    page: p,
  }) => {
    await confirmPage(p)
    const reset = button(p, 'Reset display settings')
    await reset.click()
    await expect(modal(p)).toHaveRole('dialog')
    await expect(button(p, 'Cancel')).toBeFocused()
    await checkBounds(p, 360)
    await p.mouse.click(10, 10)
    await expect(reset).toBeFocused()
    await reset.click()
    await button(p, 'Reset').click()
    await expect(reset).toBeFocused()
    const trigger = button(p, 'Delete images')
    await trigger.press('Enter')
    await expect(modal(p)).toHaveRole('alertdialog')
    await expect(modal(p)).toHaveAccessibleName('Delete these 3 images?')
    await expect(modal(p)).toHaveAccessibleDescription('This cannot be undone.')
    await expect(button(p, 'Cancel')).toBeFocused()
    await expect(button(p, 'Delete')).toHaveAttribute('data-tone', 'danger')
    await p.mouse.click(12, 30)
    await expect(modal(p)).toBeVisible()
    await escape(p)
    await expect(trigger).toBeFocused()
    await expect(p.locator('article output')).toHaveText('Simulated reset')
    await trigger.click()
    await button(p, 'Delete').click()
    await expect(trigger).toBeFocused()
    await expect(p.locator('article output')).toHaveText('Simulated deletion of 3 images')
  })

  test('rapid confirm press executes once', async ({ page: p }) => {
    await fixture(p)
    await button(p, 'Finish').click()
    await expect(modal(p)).toHaveCount(0)
    await button(p, 'Remove').click()
    await button(p, 'Proceed').dblclick()
    await expect(modal(p)).toHaveCount(0)
    await expect(p.locator('#calls')).toHaveText('1')
  })

  test('pending blocks escape and repeat actions, retry keeps input and resolves', async ({ page: p }) => {
    await confirmPage(p)
    const trigger = button(p, 'Save preset')
    await trigger.click()
    const input = p.getByRole('textbox', { name: 'Preset name' })
    await input.fill('Local')
    const save = button(p, 'Save')
    const before = await box(save)
    await save.dblclick()
    await expect(save).toHaveAttribute('aria-busy', 'true')
    await expect(button(p, 'Cancel')).toBeDisabled()
    expect(await box(save)).toEqual(before)
    await expect(input).not.toBeEditable()
    await escape(p)
    await p.mouse.click(20, 24)
    await expect(p.getByRole('alert')).toHaveText('Could not save. Please try again.')
    await expect(input).toHaveValue('Local')
    await expect(input).toBeEditable()
    await expect(button(p, 'Cancel')).toBeEnabled()
    await button(p, 'Retry').click()
    await expect(trigger).toBeFocused()
    await expect(p.locator('article output')).toHaveText('Saved Local')
  })

  test('light and dark backdrops share geometry, elevated surface and opacity timing', async ({
    page: p,
  }) => {
    for (const [mode, dim, soft] of [
      ['light', '0.28', '0.2'],
      ['dark', '0.45', '0.36'],
    ]) {
      await p.goto('/workspace/lab/ui/?appearance=' + mode + '#dialog')
      for (const [name, alpha, blur] of [
        ['A · Dim', dim, 'none'],
        ['B · Soft Blur', soft, 'blur(2.5px)'],
      ]) {
        await p.getByRole('radio', { name }).click()
        await create(p).click()
        await expect(folder(p)).toBeFocused()
        const panel = modal(p)
        const backdrop = panel.locator('../..').locator('> [data-open][aria-hidden=true]')
        await expect(backdrop).toHaveCSS('background-color', 'rgba(0, 0, 0, ' + alpha + ')')
        await expect(backdrop).toHaveCSS('backdrop-filter', blur)
        await expect(panel).toHaveCSS('border-radius', '12px')
        await expect(panel).toHaveCSS('padding', '20px')
        await expect(panel).toHaveCSS('backdrop-filter', 'none')
        await expect(panel).toHaveCSS('transform', 'none')
        await expect(panel).toHaveCSS('transition-property', 'opacity')
        await expect(panel).toHaveCSS('transition-duration', '0.15s')
        await expect(panel).toHaveAttribute('data-surface', 'elevated')
        await expect(panel.getByRole('heading')).toHaveCSS('font-size', '16px')
        await checkBounds(p, 440)
        await escape(p)
        await expect(panel).toHaveCount(0)
      }
    }
    await p.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
    await create(p).press('Space')
    await expect(folder(p)).toBeFocused()
    await expect(modal(p)).toHaveCSS('transition-duration', '0s')
    await expect(modal(p)).toHaveCSS('outline-style', 'solid')
    await escape(p)
    await expect(create(p)).toBeFocused()
  })

  test('short window locks background without shifting layout and scrolls only the file list', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 960, height: 484 })
    await p.getByRole('switch', { name: 'Show thumbnails' }).click()
    const trigger = button(p, 'Upload images')
    await trigger.hover()
    await p.mouse.wheel(0, 95)
    await expect
      .poll(() => p.locator('article').evaluate(el => el.getBoundingClientRect().top))
      .toBeLessThan(0)
    const stage = p.locator('article')
    const before = await box(stage)
    await trigger.click()
    const panel = modal(p)
    await expect(panel).toBeVisible()
    await checkBounds(p, 720)
    const body = panel.locator('ul').locator('..')
    const header = panel.getByRole('heading')
    const footer = button(p, 'Upload 8 images')
    const start = [await box(header), await box(footer)]
    await p.mouse.move(32, 72)
    await p.mouse.wheel(0, 280)
    await body.hover()
    await p.mouse.wheel(0, 430)
    await expect.poll(() => body.evaluate(el => el.scrollTop)).toBeGreaterThan(50)
    expect([await box(header), await box(footer)]).toEqual(start)
    expect(await box(stage)).toEqual(before)
    expect(await panel.evaluate(el => el.scrollHeight - el.clientHeight)).toBe(0)
    await button(p, 'Remove forest.jpg').click()
    await expect(button(p, 'Upload 7 images')).toBeInViewport({ ratio: 1 })
    await button(p, 'Cancel').click()
    await expect(trigger).toBeFocused()
    expect(await box(stage)).toEqual(before)
    await p.setViewportSize({ width: 960, height: 270 })
    await trigger.click()
    await button(p, 'Upload 8 images').click()
    await expect(p.locator('article output')).toHaveText('Simulated upload of 8 images')
  })
  test.describe('touch', () => {
    test.use({ hasTouch: true, isMobile: true })
    test('390px and landscape, long names, removal, touch scroll and confirm', async ({ page: p }) => {
      await p.setViewportSize({ width: 390, height: 844 })
      await create(p).tap()
      await expect(folder(p)).toBeVisible()
      await checkBounds(p, 440)
      await button(p, 'Close').tap()
      await expect(modal(p)).toHaveCount(0)
      await button(p, 'Edit tags').tap()
      await field(p, 'Tags').tap()
      await option(p, 'Tiger').tap()
      await expect(field(p, 'Tags')).toHaveAccessibleDescription('4 / 20')
      await checkBounds(p, 560)
      await escape(p)
      await button(p, 'Save').tap()
      await expect(modal(p)).toHaveCount(0)
      await button(p, 'Upload images').tap()
      await expect(modal(p).locator('li')).toHaveCount(8)
      await checkBounds(p, 720)
      await p.setViewportSize({ width: 844, height: 390 })
      const body = modal(p).locator('ul').locator('..')
      await checkBounds(p, 720)
      const viewport = await box(body)
      const session = await p.context().newCDPSession(p)
      for (let i = 0; i <= 10; i++) {
        await session.send('Input.dispatchTouchEvent', {
          type: i === 0 ? 'touchStart' : 'touchMove',
          touchPoints: [{ x: 300, y: viewport.y + viewport.height - 16 - i * 13 }],
        })
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect.poll(() => body.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
      await expect(button(p, 'Upload 8 images')).toBeInViewport({ ratio: 1 })
      await button(p, 'Cancel').tap()
      await p.setViewportSize({ width: 390, height: 844 })
      await confirmPage(p)
      await button(p, 'Delete images').tap()
      await expect(modal(p)).toBeVisible()
      await checkBounds(p, 360)
      await button(p, 'Cancel').tap()
      await expect(modal(p)).toHaveCount(0)
    })
  })
})
