import { expect, test, type Page } from '@playwright/test'

const url = '/workspace/lab/ui/#popover'

test.describe('Workspace UI Gallery Popover', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(url)
    await expect(page.getByRole('heading', { name: 'Popover' })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
  })

  test('open portals follow the design scope, independent of legacy overlay levels', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 720 })
    await page.emulateMedia({ colorScheme: 'light' })
    await page.evaluate(() => document.documentElement.style.setProperty('--z-menu', '-1'))
    const trigger = page.getByRole('button', { name: 'Manage view' })
    await trigger.click()
    const panel = page.getByRole('dialog', { name: 'Manage view' })
    const tip = page.getByRole('tooltip')
    await panel.getByRole('button', { name: 'Restore default view' }).hover()
    await expect(tip).toHaveCSS('background-color', 'rgb(41, 43, 48)')
    await expect(tip).toHaveCSS('color', 'rgb(245, 245, 246)')
    await expect(panel).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    for (const node of [tip, panel]) {
      const layers = await node.evaluate(el => {
        const host = getComputedStyle(el.closest('[data-workspace-design]')!)
        return ['toast', 'floating', 'modal']
          .map(name => Number(host.getPropertyValue('--layer-' + name)))
          .concat(Number(getComputedStyle(el.parentElement!).zIndex))
      })
      const [toast, floating, modal, actual] = layers
      expect(toast).toBeGreaterThan(0)
      expect(floating).toBeGreaterThan(toast)
      expect(modal).toBeGreaterThan(floating)
      expect(actual).toBe(floating)
    }
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(tip).toHaveCSS('background-color', 'rgb(56, 59, 65)')
    await expect(tip).toHaveCSS('color', 'rgb(229, 230, 232)')
    await expect(panel).toHaveCSS('background-color', 'rgb(44, 46, 50)')
    await expect(panel).toHaveCSS('color', 'rgb(214, 215, 218)')
    await page.keyboard.press('Escape')
    await expect(tip).toHaveCount(0)
    await expect(panel).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
  })

  test('sizes named non-modal panels and activates only their trigger', async ({ page }) => {
    for (const [name, width] of [
      ['Quick settings', 240],
      ['Image display', 288],
      ['Filter images', 360],
      ['Manage view', 288],
    ] as const) {
      const button = page.getByRole('button', { name })
      const panel = page.getByRole('dialog', { name })
      await button.click()
      await expect(panel).toBeFocused()
      await expect(panel).not.toHaveAttribute('aria-modal', 'true')
      await expect(panel).toHaveAttribute(
        'aria-labelledby',
        (await panel.getByRole('heading').getAttribute('id'))!,
      )
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      await expect(button).toHaveAttribute('aria-controls', (await panel.getAttribute('id'))!)
      await expect(button).not.toHaveAttribute('aria-pressed')
      await panel.hover()
      await expect(button).toHaveCSS('background-color', 'rgb(232, 234, 237)')
      await expect(panel).toHaveCSS('padding', '16px')
      await expect(panel).toHaveCSS('border-radius', '8px')
      await expect(panel).toHaveCSS('box-shadow', /inset/)
      await expect(panel).toHaveCSS('width', width + 'px')
      await expect(panel).toHaveCSS('transition-property', 'opacity')
      await expect(panel).toHaveCSS('transition-duration', '0.12s')
      await expect(panel).toHaveCSS('transform', 'none')
      const b = (await button.boundingBox())!,
        r = (await panel.boundingBox())!
      expect(Math.abs(r.y - b.y - b.height - 6)).toBeLessThan(1)
      expect(
        await panel.evaluate(e => e.scrollWidth === e.clientWidth && e.scrollHeight === e.clientHeight),
      ).toBe(true)
      if (name === 'Manage view') {
        await expect(panel).toHaveAccessibleDescription(
          'Choose a name, sort order and folders for this view.',
        )
        await panel.getByRole('button', { name: 'Close' }).click()
      } else await button.click()
      await expect(panel).toHaveCount(0)
      await expect(button).toBeFocused()
      await expect(button).toHaveAttribute('aria-expanded', 'false')
    }
    await expect(page.locator('button button')).toHaveCount(0)
  })

  test('quick changes persist and Tab can leave the panel', async ({ page }) => {
    const quick = page.getByRole('button', { name: 'Quick settings' })
    const display = page.getByRole('button', { name: 'Image display' })
    const first = page.getByRole('switch', { name: 'Show file names' })
    await quick.press('Enter')
    await expect(first).toBeFocused()
    await page.keyboard.press('Space')
    await expect(page.getByText('summit.webp', { exact: true })).toHaveCount(0)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Space')
    await expect(page.getByText('480 × 270')).toBeVisible()
    await page.keyboard.press('Shift+Tab')
    await expect(first).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(quick).toBeFocused()
    await quick.press('Space')
    await expect(first).not.toBeChecked()
    await expect(page.getByRole('switch', { name: 'Show dimensions' })).toBeChecked()
    await page.getByRole('switch', { name: 'Show file sizes' }).press('Tab')
    await expect(display).toBeFocused()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('drags the live Slider, moves the segment and keeps raised controls usable', async ({ page }) => {
    const button = page.getByRole('button', { name: 'Image display' })
    await button.click()
    const panel = page.getByRole('dialog')
    const slider = panel.getByRole('slider')
    const group = panel.getByRole('group', { name: 'Thumbnail size', exact: true })
    const box = (await group.boundingBox())!
    const y = box.y + box.height - 16
    await page.mouse.move(box.x + box.width * 0.45, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.85, y, { steps: 10 })
    const size = await slider.evaluate(input => Number((input as HTMLInputElement).value))
    expect(size).toBeGreaterThan(184)
    await expect(page.getByRole('img', { name: 'summit' })).toHaveCSS('width', size + 'px')
    await page.mouse.up()
    await slider.press('ArrowLeft')
    await expect(panel).toContainText(size - 8 + ' px')
    await panel.getByRole('radio', { name: 'Fill' }).press('ArrowLeft')
    await expect(panel.getByRole('radio', { name: 'Fit' })).toBeChecked()
    await expect(page.getByRole('img', { name: 'summit' })).toHaveCSS('object-fit', 'contain')
    await panel.getByRole('switch').click()
    await panel.getByRole('button', { name: 'Close' }).click()
    await expect(button).toBeFocused()
    await button.click()
    await expect(panel.getByRole('switch')).not.toBeChecked()
    await expect(panel).toContainText(size - 8 + ' px')
  })

  test('commits only Apply, discards reset on dismissal and keeps the independent count', async ({
    page,
  }) => {
    const filter = page.getByRole('button', { name: /^Filter images/ })
    const dialog = page.getByRole('dialog', { name: 'Filter images' })
    const chip = dialog.getByRole('button', { name: 'Landscape' })
    const format = dialog.getByRole('combobox', { name: 'File type' })
    await filter.click()
    await chip.click()
    await format.click()
    await page.getByRole('option', { name: 'PNG', exact: true }).click()
    await expect(format).toHaveText('PNG')
    await expect(filter).toHaveAccessibleName('Filter images')
    await dialog.getByRole('button', { name: 'Apply' }).click()
    await expect(filter).toHaveAccessibleName('Filter images 2')
    await expect(filter).toBeFocused()
    for (const method of ['cancel', 'escape', 'outside', 'trigger', 'apply']) {
      await filter.click()
      await expect(chip).toHaveAttribute('aria-pressed', 'true')
      await expect(format).toHaveText('PNG')
      await expect(filter).toHaveAttribute('aria-expanded', 'true')
      await expect(filter).not.toHaveAttribute('aria-pressed')
      await dialog.getByRole('button', { name: 'Reset' }).click()
      await expect(filter).toHaveAccessibleName('Filter images 2')
      await expect(chip).toHaveAttribute('aria-pressed', 'false')
      await expect(format).toHaveText('All types')
      if (method === 'outside') {
        await page.getByRole('button', { name: 'Quick settings' }).click()
        await expect(page.getByRole('dialog', { name: 'Quick settings' })).toBeFocused()
        await page.keyboard.press('Escape')
      } else if (method === 'trigger') await filter.click()
      else if (method === 'escape') await page.keyboard.press('Escape')
      else await dialog.getByRole('button', { name: method === 'apply' ? 'Apply' : 'Cancel' }).click()
      await expect(dialog).toHaveCount(0)
      if (method !== 'outside') await expect(filter).toBeFocused()
    }
    await expect(filter).toHaveAccessibleName('Filter images')
  })

  test('nested command selection, outside click and layered Escape restore the right trigger', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    const manage = page.getByRole('button', { name: 'Manage view' })
    await manage.press('Enter')
    const panel = page.getByRole('dialog')
    await expect(panel.getByRole('button', { name: 'Close' })).toBeFocused()
    await page.keyboard.press('Tab')
    const trigger = panel.getByRole('button', { name: 'Use preset' })
    await expect(trigger).toBeFocused()
    await page.keyboard.press('Enter')
    const menu = page.getByRole('menu')
    await expect(menu).toHaveCSS('background-color', 'rgb(44, 46, 50)')
    await expect(menu).toHaveCSS('opacity', '1')
    expect((await menu.boundingBox())!.x).toBeLessThan((await panel.boundingBox())!.x)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(menu).toHaveCount(0)
    await expect(trigger).toBeFocused()
    const input = panel.getByRole('textbox', { name: 'View name' })
    await expect(input).toHaveValue('Browse by name')
    await expect(panel.getByRole('radio', { name: 'File name' })).toBeChecked()
    await trigger.click()
    await input.click()
    await expect(menu).toHaveCount(0)
    await expect(input).toBeFocused()
    await input.fill('Custom')
    await trigger.press('Enter')
    await expect(menu).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await expect(input).toHaveValue('Custom')
    await page.keyboard.press('Escape')
    await expect(manage).toBeFocused()
    await manage.click()
    await trigger.click()
    await expect(menu).toBeVisible()
    await page.locator('article h1').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(menu).toHaveCount(0)
  })

  test('tooltip can dismiss independently on hover or keyboard and disappears on unmount', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    const trigger = page.getByRole('button', { name: 'Manage view' })
    await trigger.click()
    const panel = page.getByRole('dialog')
    const restore = panel.getByRole('button', { name: 'Restore default view' })
    const tip = page.getByRole('tooltip')
    await restore.hover()
    await expect(tip).toHaveCSS('background-color', 'rgb(56, 59, 65)')
    await expect(panel).toBeFocused()
    const t = (await tip.boundingBox())!,
      p = (await panel.boundingBox())!
    expect(t.x + t.width).toBeGreaterThan(p.x + p.width)
    await page.keyboard.press('Escape')
    await expect(tip).toHaveCount(0)
    await expect(panel).toBeVisible()
    await page.mouse.move(0, 0)
    await panel.getByRole('button', { name: 'Use preset' }).press('Tab')
    await expect(restore).toBeFocused()
    await expect(tip).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(tip).toHaveCount(0)
    await expect(restore).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await trigger.click()
    await restore.hover()
    await expect(tip).toBeVisible()
    await restore.click()
    await expect(tip).toHaveCount(0)
    // A press dismisses the hint until the next activation. Re-enter via Tab.
    await page.mouse.move(0, 0)
    await restore.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(tip).toBeVisible()
    await page.evaluate(() => {
      location.hash = 'menu'
    })
    await expect(page.locator('[role=dialog],[role=tooltip]')).toHaveCount(0)
    await page.getByRole('button', { name: 'More actions' }).click()
    await expect(page.getByRole('menu')).toBeVisible()
  })

  test('scrolls the body under a stable header and footer, preserves field Escape and reaches the end', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 960, height: 560 })
    await page.getByRole('button', { name: 'Manage view' }).click()
    const panel = page.getByRole('dialog')
    const heading = panel.getByRole('heading'),
      done = panel.getByRole('button', { name: 'Done' })
    const top = await heading.boundingBox(),
      bottom = await done.boundingBox()
    const name = panel.getByRole('textbox')
    const pos = await panel.boundingBox()
    await name.click()
    await expect(name).toBeFocused()
    const body = panel.locator(':scope > div').filter({ has: page.getByRole('textbox') })
    const field = name.locator('..')
    expect(await field.evaluate(el => getComputedStyle(el, '::before').content)).toBe('none')
    expect((await field.boundingBox())!.x).toBeGreaterThanOrEqual((await body.boundingBox())!.x)
    expect(await panel.boundingBox()).toEqual(pos)
    const radio = panel.getByRole('radio').first()
    await radio.press('ArrowDown')
    await expect(panel.getByRole('radio', { name: 'File name' })).toBeChecked()
    await page.keyboard.press('Tab')
    const search = panel.getByRole('searchbox')
    await expect(search).toBeFocused()
    await expect(search).toBeInViewport()
    await search.fill('wall')
    await expect(panel.getByRole('checkbox')).toHaveCount(1)
    await search.press('Escape')
    await expect(search).toHaveValue('')
    await expect(panel).toBeVisible()
    await panel.getByRole('checkbox').last().click()
    expect(await heading.boundingBox()).toEqual(top)
    expect(await done.boundingBox()).toEqual(bottom)
    expect(await panel.evaluate(e => e.scrollTop === 0 && [...e.children].some(c => c.scrollTop > 0))).toBe(
      true,
    )
    await page.setViewportSize({ width: 750, height: 300 })
    await done.click()
    await expect(panel).toHaveCount(0)
  })

  test('touch opens, changes and applies on narrow screens without horizontal overflow', async ({
    browser,
  }) => {
    const page = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } })
    try {
      await page.goto(url)
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 })
        await page.getByRole('button', { name: /^Filter images/ }).tap()
        const panel = page.getByRole('dialog')
        const b = (await panel.boundingBox())!
        expect(b.x).toBeGreaterThanOrEqual(8)
        expect(b.x + b.width).toBeLessThanOrEqual(width - 8)
        expect(
          await panel.evaluate(
            e => e.clientWidth === e.scrollWidth && document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true)
        await panel.getByRole('button', { name: 'Portrait' }).tap()
        await panel.getByRole('button', { name: 'Apply' }).tap()
        await expect(panel).toHaveCount(0)
      }
      await page.getByRole('button', { name: 'Manage view' }).tap()
      const panel = page.getByRole('dialog')
      await expect(panel).toBeFocused()
      await panel.getByRole('textbox').tap()
      await page.setViewportSize({ width: 320, height: 400 })
      await panel.getByRole('textbox').fill('Mobile')
      await panel.getByRole('button', { name: 'Done' }).tap()
      await expect(panel).toHaveCount(0)
    } finally {
      await page.close()
    }
  })
  test('honors default open, custom focus, refs, callbacks, outside focus and disabled', async ({ page }) => {
    const cleanup = await mount(page, { defaultOpen: true, focusInput: true, width: 264, side: 'top' })
    const panel = page.getByRole('dialog', { name: 'Properties' })
    const trigger = page.getByRole('button', { name: 'Properties' })
    await expect(panel).toHaveCSS('width', '264px')
    await expect(panel.getByRole('heading')).toHaveCount(0)
    await expect(panel.getByRole('textbox')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await trigger.click()
    await expect(panel).toBeVisible()
    const next = page.getByRole('button', { name: 'Next control' })
    await next.click()
    await expect(panel).toHaveCount(0)
    await expect(next).toBeFocused()
    await expect(page.locator('output')).toHaveText(
      'property-button false, property-button true, property-button false',
    )
    await trigger.click()
    await expect(panel).toBeVisible()
    await cleanup.evaluate(unmount => unmount())
    await expect(panel).toHaveCount(0)
    await mount(page, { disabled: true })
    await expect(trigger).toBeDisabled()
    await trigger.click({ force: true })
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('output')).toBeEmpty()
  })

  test('tracks scroll, expansion, viewport changes, placement and forced colors', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    for (const [side, align] of [
      ['top', 'center'],
      ['right', 'end'],
      ['bottom', 'start'],
      ['left', 'center'],
    ] as const) {
      const cleanup = await mount(page, { side, align })
      const trigger = page.getByRole('button', { name: 'Properties' })
      await trigger.press('Enter')
      const panel = page.getByRole('dialog')
      await expect(panel).toHaveAttribute('data-side', side)
      await expect(panel).toHaveAttribute('data-align', align)
      await expect(panel).toHaveCSS('transition-duration', '0s')
      await expect(panel).toHaveCSS('outline-style', 'solid')
      const gap = async () => {
        const a = (await trigger.boundingBox())!,
          b = (await panel.boundingBox())!
        return Math.abs(
          {
            top: a.y - b.y - b.height,
            bottom: b.y - a.y - a.height,
            left: a.x - b.x - b.width,
            right: b.x - a.x - a.width,
          }[side] - 6,
        )
      }
      await expect.poll(gap).toBeLessThan(1)
      const before = (await panel.boundingBox())!
      await page.getByRole('region', { name: 'Anchor scroll' }).evaluate(el => el.scrollBy(0, 20))
      await expect.poll(async () => (await panel.boundingBox())!.y).toBeLessThan(before.y - 18)
      await panel.getByRole('button', { name: 'Details' }).click()
      await expect.poll(async () => (await panel.boundingBox())!.height).toBeGreaterThan(before.height)
      await expect.poll(gap).toBeLessThan(1)
      if (side === 'top') {
        await page.setViewportSize({ width: 960, height: 680 })
        await expect.poll(gap).toBeLessThan(1)
        await expect(panel).toBeInViewport({ ratio: 1 })
      }
      if (side === 'right') {
        await page.setViewportSize({ width: 684, height: 620 })
        await expect(panel).toHaveAttribute('data-side', 'left')
        await expect(panel).toBeInViewport({ ratio: 1 })
        await page.setViewportSize({ width: 960, height: 680 })
      }
      await cleanup.evaluate(unmount => unmount())
    }
  })
})

// Exercise the real Workspace React build in a separate test-only root.
function mount(
  page: Page,
  options: {
    side?: string
    align?: string
    width?: number
    disabled?: boolean
    defaultOpen?: boolean
    focusInput?: boolean
  },
) {
  return page.evaluateHandle(async options => {
    const path = '/workspace/tests/popover.tsx'
    const fixture = await import(path)
    return fixture.mount(options) as () => void
  }, options)
}
