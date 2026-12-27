import { expect, test, type Locator, type Page } from '@playwright/test'

const tree = (p: Page, i = 0) => p.getByRole('tree').nth(i)
const row = (p: Page, id: string, i = 0) => tree(p, i).locator('[data-tree-id="' + id + '"]')
const item = (p: Page, id: string, i = 0) => row(p, id, i).getByRole('treeitem')
const caret = (p: Page, id: string, i = 0) => item(p, id, i).locator('[data-disclosure]')
const action = (p: Page, id: string, i = 0) => row(p, id, i).getByRole('button')
const cmd = (p: Page, name: string) => p.getByRole('menuitem', { name, exact: true })
const current = (p: Page, i = 0) => tree(p, i).locator('[aria-selected=true]')
const offset = (p: Page, i = 0) => tree(p, i).evaluate(e => e.scrollTop)
const box = async (el: Locator) => (await el.boundingBox())!
const dragging = (p: Page) => p.locator('article [data-dragging],article [data-drop]')

async function open(p: Page, theme = 'light') {
  await p.goto('/workspace/lab/ui/?appearance=' + theme + '#tree')
  await expect(p.getByRole('tree')).toHaveCount(2)
  await p.evaluate(() => document.fonts.ready)
}
async function inside(p: Page, id: string) {
  const bounds = await box(tree(p))
  const node = await box(item(p, id))
  expect(node.y).toBeGreaterThanOrEqual(bounds.y)
  expect(node.y + node.height).toBeLessThanOrEqual(bounds.y + bounds.height + 1)
}
async function start(p: Page, source: string, target: string) {
  await item(p, source).hover()
  await p.mouse.down()
  await item(p, target).hover({ force: true })
}

test.describe('Workspace UI Gallery Tree', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test.beforeEach(({ page }) => {
    page.on('pageerror', error => {
      throw error
    })
    page.on('console', msg => {
      if (['warning', 'error'].includes(msg.type()))
        expect(msg.text()).not.toMatch(
          /unique.*key|same key|validateDOMNesting|ResizeObserver|unmounted component/i,
        )
    })
  })
  for (const theme of ['light', 'dark']) {
    test(theme + ' keeps identical geometry and content with optional faint guides', async ({ page: p }) => {
      await open(p, theme)
      const geometry = (i: number) =>
        tree(p, i).evaluate(root => {
          const origin = root.getBoundingClientRect()
          return Array.from(root.querySelectorAll('[role=treeitem]'), el => {
            const rect = el.getBoundingClientRect()
            const icon = el.querySelector(':scope > svg')!
            const svg = icon.getBoundingClientRect()
            const style = getComputedStyle(el)
            return [
              el.textContent,
              el.getAttribute('aria-expanded'),
              el.getAttribute('aria-selected'),
              rect.x - origin.x,
              rect.y - origin.y,
              rect.width,
              rect.height,
              svg.x - origin.x,
              svg.y - rect.y,
              svg.width,
              icon.innerHTML,
              style.font,
              style.color,
              getComputedStyle(el.parentElement!).backgroundColor,
            ]
          })
        })
      await expect(tree(p)).toHaveAccessibleName('A · Clean')
      await expect(tree(p, 1)).toHaveAccessibleName('B · Subtle Guides')
      for (const i of [0, 1]) {
        await expect(tree(p, i)).toHaveCSS('width', '248px')
        await expect(tree(p, i).locator('[role=treeitem][tabindex="0"]')).toHaveCount(1)
        await expect(current(p, i)).toHaveAccessibleName('References')
        await expect(current(p, i)).toHaveAttribute('aria-current', 'true')
        await expect(current(p, i)).toHaveCSS('font-size', '13px')
        await expect(current(p, i)).toHaveCSS('font-weight', '400')
        await expect(row(p, 'ref', i)).toHaveCSS(
          'background-color',
          theme === 'light' ? 'rgb(255, 243, 233)' : 'rgb(57, 47, 40)',
        )
        await expect(row(p, 'faolan', i)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
        await expect(caret(p, 'faolan', i).locator('svg')).toHaveCSS('width', '14px')
        await expect(caret(p, 'faces', i)).toHaveCount(0)
        await expect(item(p, 'faces', i)).not.toHaveAttribute('aria-expanded')
        const guide = await tree(p, i)
          .getByRole('group')
          .first()
          .evaluate(el => {
            const style = getComputedStyle(el, '::before')
            return [style.content, style.width, style.backgroundColor]
          })
        if (i)
          expect(guide).toEqual(['""', '1px', theme === 'light' ? 'rgb(225, 227, 230)' : 'rgb(54, 56, 62)'])
        else expect(guide[0]).toBe('none')
      }
      const a = await geometry(0)
      expect(a).toEqual(await geometry(1))
      for (const r of a) expect(r.slice(6, 10)).toEqual([32, expect.any(Number), 8, 16])
      expect(Number(a[1][7]) - Number(a[0][7])).toBe(14)
      expect(a[3][7]).toBe(a[5][7])
      const icon = item(p, 'faces').locator(':scope > svg')
      const before = await box(icon)
      await icon.hover()
      await expect(row(p, 'faces')).toHaveCSS(
        'background-color',
        theme === 'light' ? 'rgb(240, 241, 243)' : 'rgb(48, 50, 55)',
      )
      await expect(action(p, 'faces')).toHaveCSS('opacity', '1')
      expect(await box(icon)).toEqual(before)
      await icon.click()
      for (const i of [0, 1]) await expect(current(p, i)).toHaveAccessibleName('Expressions')
      await expect(p.locator('article button button,article [role=treeitem] button')).toHaveCount(0)
      expect(
        await p.locator('article [id]').evaluateAll(els => new Set(els.map(e => e.id)).size === els.length),
      ).toBe(true)
    })
  }
  test('arrows control visibility, row activation is immediate and double click toggles only branches', async ({
    page: p,
  }) => {
    await open(p)
    await caret(p, 'desktop', 1).click()
    for (const i of [0, 1]) {
      await expect(current(p, i)).toHaveAccessibleName('References')
      await expect(item(p, 'desktop', i)).toHaveAttribute('aria-expanded', 'false')
      await expect(item(p, '4k', i)).toHaveCount(0)
    }
    await item(p, 'desktop').getByText('Desktop').click()
    await expect(current(p, 1)).toHaveAccessibleName('Desktop')
    await expect(item(p, '4k', 1)).toHaveCount(0)
    await item(p, 'desktop').dblclick()
    await expect(item(p, '4k', 1)).toBeVisible()
    await item(p, '4k', 1).dblclick()
    await expect(current(p)).toHaveAccessibleName('4K')
    await expect(item(p, '4k')).not.toHaveAttribute('aria-expanded')
    await item(p, 'offline').click({ force: true })
    await expect(item(p, 'offline')).toBeDisabled()
    await expect(current(p)).toHaveAccessibleName('4K')
    await caret(p, 'root', 1).click()
    await expect(tree(p, 1).getByRole('group')).toHaveCount(0)
    await caret(p, 'root').click()
    await expect(current(p)).toHaveAccessibleName('4K')
  })
  test('roving focus follows visible nodes, scrolls and recovers after external collapse', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 960, height: 545 })
    await open(p)
    const key = async (k: string, id: string) => {
      await p.keyboard.press(k)
      await expect(item(p, id)).toBeFocused()
      await inside(p, id)
    }
    await current(p).focus()
    await key('ArrowRight', 'clothes')
    await key('ArrowRight', 'clothes')
    await key('ArrowRight', 'winter')
    await key('ArrowLeft', 'clothes')
    await key('ArrowLeft', 'clothes')
    await expect(item(p, 'winter')).toHaveCount(0)
    await key('ArrowDown', 'palette')
    await key('ArrowUp', 'clothes')
    await expect(current(p)).toHaveAccessibleName('References')
    await expect(row(p, 'clothes')).toHaveCSS('outline-style', 'solid')
    // Simulate a controlled collapse without redirecting browser focus to the other tree.
    await caret(p, 'ref', 1).evaluate(el => (el as HTMLElement).click())
    await expect(item(p, 'ref')).toBeFocused()
    await key('ArrowDown', 'others')
    await key('End', 'jp')
    expect(await offset(p)).toBeGreaterThan(0)
    expect(await offset(p, 1)).toBe(0)
    await key('ArrowLeft', 'inbox')
    await key('ArrowUp', 'archive')
    await key('Home', 'root')
    await key('ArrowDown', 'characters')
    await key('Enter', 'characters')
    await expect(current(p, 1)).toHaveAccessibleName('Characters')
    await p.keyboard.press('Tab')
    await expect(action(p, 'characters')).toBeFocused()
    await key('Shift+Tab', 'characters')
  })
  test('keyboard and pointer menus act on their own row, restore focus and keep selection', async ({
    page: p,
  }) => {
    await open(p)
    const node = item(p, 'faces'),
      more = action(p, 'faces')
    await node.hover()
    await more.click()
    const menu = p.getByRole('menu')
    await expect(menu).toHaveAccessibleName('More actions · Expressions')
    await p.mouse.move(1, 1)
    await expect(more).toHaveCSS('opacity', '1')
    await expect(current(p)).toHaveAccessibleName('References')
    await p.keyboard.press('Escape')
    await expect(more).toBeFocused()
    await node.click({ button: 'right' })
    await expect(menu).toBeVisible()
    await p.keyboard.press('Escape')
    await expect(node).toBeFocused()
    await p.keyboard.press('Shift+F10')
    await expect(menu).toBeVisible()
    await cmd(p, 'Move to').hover()
    await expect(cmd(p, 'Desktop')).toBeVisible()
    await expect(cmd(p, 'Faolan')).toHaveCount(0)
    await expect(cmd(p, 'Expressions')).toHaveCount(0)
    await cmd(p, 'Desktop').click()
    await expect(menu).toHaveCount(0)
    await expect(node).toBeFocused()
    await expect(p.locator('article output')).toHaveText('Expressions moved to Desktop')
    await p.keyboard.press('ArrowLeft')
    await expect(item(p, 'desktop')).toBeFocused()
    await expect(current(p)).toHaveAccessibleName('References')
  })
  test('F2 and actions edit only the local example and reset restores both trees', async ({ page: p }) => {
    await open(p)
    const name = p.getByRole('textbox', { name: 'Folder name' })
    const source = item(p, 'others')
    await source.press('F2')
    await expect(name).toBeFocused()
    await name.fill('Temporary')
    await p.keyboard.press('Escape')
    await expect(source).toBeFocused()
    await expect(source).toHaveAccessibleName('Other Characters')
    await source.press('F2')
    await name.fill('Sketches')
    await name.press('Enter')
    await expect(item(p, 'others', 1)).toHaveAccessibleName('Sketches')
    await source.click({ button: 'right' })
    await cmd(p, 'New subfolder').click()
    await name.fill('June')
    await name.press('Enter')
    const child = tree(p).getByRole('treeitem', { name: 'June', exact: true })
    await expect(child).toHaveAttribute('aria-level', '4')
    await child.click({ button: 'right' })
    await cmd(p, 'Delete').click()
    await p.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(child).toHaveCount(0)
    await p.getByRole('button', { name: 'Reset example' }).click()
    await expect(item(p, 'others', 1)).toHaveAccessibleName('Other Characters')
    await expect(current(p)).toHaveAccessibleName('References')
  })

  test('mouse move uses the same destination rules, expands after dwell and cleans up on drop', async ({
    page: p,
  }) => {
    await open(p)
    const source = item(p, 'faces')
    const initial = await box(row(p, 'faces'))
    await start(p, 'faces', 'favorites')
    await expect(row(p, 'faces')).toHaveAttribute('data-dragging', '')
    await expect(row(p, 'faces')).toHaveCSS('opacity', '0.58')
    expect(await box(row(p, 'faces'))).toEqual(initial)
    await expect(row(p, 'favorites')).toHaveAttribute('data-drop', 'valid')
    await expect(tree(p)).toHaveCSS('cursor', 'move')
    await expect(item(p, 'favorites')).toHaveAttribute('aria-expanded', 'false')
    await expect(item(p, 'favorites', 1)).toHaveAttribute('aria-expanded', 'true')
    await p.mouse.up()
    await expect(dragging(p)).toHaveCount(0)
    for (const i of [0, 1]) {
      await expect(item(p, 'faces', i)).toHaveAttribute('aria-level', '3')
      await expect(current(p, i)).toHaveAccessibleName('References')
    }
    await expect(source).toBeFocused()
    await p.keyboard.press('ArrowLeft')
    await expect(item(p, 'favorites')).toBeFocused()
    await expect(p.locator('article output')).toHaveText('Expressions moved to Favorites')
  })
  test('blocks root, self, original parent, disabled, locked and descendant drops without opening them', async ({
    page: p,
  }) => {
    await open(p)
    await start(p, 'root', 'sheet')
    await expect(dragging(p)).toHaveCount(0)
    await p.mouse.up()
    await start(p, 'ref', 'clothes')
    await expect(row(p, 'clothes')).toHaveAttribute('data-drop', 'invalid')
    await expect(tree(p)).toHaveCSS('cursor', 'not-allowed')
    await p.waitForTimeout(700)
    await expect(item(p, 'clothes')).toHaveAttribute('aria-expanded', 'false')
    await p.mouse.up()
    for (const target of ['ref', 'faolan', 'archive', 'offline']) {
      await start(p, 'ref', 'sheet')
      await item(p, target).hover({ force: true })
      await expect(row(p, target)).toHaveAttribute('data-drop', 'invalid')
      await p.mouse.up()
      await expect(dragging(p)).toHaveCount(0)
    }
    await expect(p.locator('article output')).toHaveCount(0)
    await expect(item(p, 'ref')).toHaveAttribute('aria-level', '4')
    await expect(current(p)).toHaveAccessibleName('References')
  })
  test('leaving, canceling and unmounting release pending expansion and pointer feedback', async ({
    page: p,
  }) => {
    await open(p)
    for (const reason of ['switch', 'escape', 'leave', 'unmount']) {
      await start(p, 'sheet', 'favorites')
      await expect(row(p, 'favorites')).toHaveAttribute('data-drop', 'valid')
      if (reason === 'leave') await p.mouse.move(15, 10)
      if (reason === 'escape') await p.keyboard.press('Escape')
      if (reason === 'switch') {
        await item(p, 'faolan').hover({ force: true })
        await expect(row(p, 'favorites')).not.toHaveAttribute('data-drop')
        await p.waitForTimeout(650)
        await p.keyboard.press('Escape')
      }
      if (reason === 'unmount') await p.getByRole('button', { name: 'Reset example' }).press('Enter')
      await expect(dragging(p)).toHaveCount(0)
      await p.mouse.up()
      await p.waitForTimeout(660)
      await expect(item(p, 'favorites')).toHaveAttribute('aria-expanded', 'false')
    }
    await expect(p.locator('article output')).toHaveCount(0)
    await expect(current(p)).toHaveAccessibleName('References')
  })
  test('edge scroll is local, runs in both directions and stops immediately on Escape', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 960, height: 560 })
    await open(p)
    const bounds = await box(tree(p))
    await start(p, 'sheet', 'palette')
    await p.mouse.move(bounds.x + 105, bounds.y + bounds.height - 3)
    await expect.poll(() => offset(p)).toBeGreaterThan(120)
    expect(await offset(p, 1)).toBe(0)
    await p.mouse.move(bounds.x + 95, bounds.y + 3)
    await expect.poll(() => offset(p)).toBeLessThan(60)
    await p.mouse.move(bounds.x + 105, bounds.y + bounds.height - 3)
    await expect.poll(() => offset(p)).toBeGreaterThan(90)
    await p.keyboard.press('Escape')
    const end = await offset(p)
    await p.waitForTimeout(260)
    expect(await offset(p)).toBe(end)
    expect((await box(tree(p))).y).toBe(bounds.y)
    await p.mouse.up()
    await expect(dragging(p)).toHaveCount(0)
  })
  test('visual depth caps at five indents, the full accessible path and tooltip survive', async ({
    page: p,
  }) => {
    await open(p, 'dark')
    for (const id of ['clothes', 'winter', 'outerwear']) await caret(p, id, 1).click()
    const icon = (id: string) => item(p, id, 1).locator(':scope > svg')
    expect((await box(icon('winter'))).x - (await box(icon('root'))).x).toBe(70)
    expect((await box(icon('knit'))).x).toBe((await box(icon('winter'))).x)
    await expect(item(p, 'knit')).toHaveAttribute('aria-level', '8')
    await expect(item(p, 'knit')).toHaveAccessibleName('Knitwear · 羊毛')
    const name = item(p, 'knit').locator('span').last()
    await expect(name).toHaveCSS('text-overflow', 'ellipsis')
    expect(await name.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true)
    await name.hover()
    await expect(p.getByRole('tooltip')).toHaveText('Knitwear · 羊毛')
    await p.keyboard.press('Escape')
    await expect(p.getByRole('tooltip')).toHaveCount(0)
    await p.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
    await current(p).focus()
    await p.keyboard.press('ArrowUp')
    await expect(row(p, 'faces')).toHaveCSS('outline-style', 'solid')
    await expect(row(p, 'ref')).toHaveCSS('forced-color-adjust', 'none')
    await expect(row(p, 'ref')).toHaveCSS('transition-duration', '0s')
    for (const width of [1280, 960, 390]) {
      await p.setViewportSize({ width, height: 695 })
      expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
      expect(await tree(p).evaluate(n => n.scrollWidth - n.clientWidth)).toBe(0)
    }
  })
  test('plain items do not require icons or commands and only activate once on double click', async ({
    page: p,
  }) => {
    await open(p)
    const cleanup = await p.evaluateHandle(async () => {
      const path = '/workspace/tests/tree.tsx'
      return (await import(path)).mount() as () => void
    })
    const topics = p.getByRole('tree', { name: 'Topics' })
    const type = topics.getByRole('treeitem', { name: 'Type' })
    const out = p.locator('[data-workspace-design] > output')
    await expect(topics.getByRole('button')).toHaveCount(0)
    await type.dblclick()
    await expect(type).toHaveAttribute('aria-expanded', 'true')
    await expect(out).toHaveText('type')
    await type.locator('[data-disclosure]').click()
    await expect(type).toHaveAttribute('aria-expanded', 'false')
    await expect(out).toHaveText('type')
    await type.press('ArrowRight')
    await type.press('ArrowRight')
    await p.keyboard.press('Enter')
    await expect(out).toHaveText('type,font')
    await cleanup.evaluate(stop => stop())
  })

  test('wheel scrolling changes the target beneath a stationary pointer and cancels old dwell', async ({
    page: p,
  }) => {
    await open(p)
    await start(p, 'sheet', 'favorites')
    await expect(row(p, 'favorites')).toHaveAttribute('data-drop', 'valid')
    await p.mouse.wheel(0, 64)
    await expect.poll(() => offset(p)).toBe(64)
    await expect(row(p, 'archive')).toHaveAttribute('data-drop', 'invalid')
    await p.waitForTimeout(660)
    await expect(item(p, 'favorites')).toHaveAttribute('aria-expanded', 'false')
    await p.mouse.up()
    await expect(dragging(p)).toHaveCount(0)
    await expect(p.locator('article output')).toHaveCount(0)
  })

  test.describe('touch', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    test('both stacked examples expose permanent actions and allow selection without dragging', async ({
      page: p,
    }) => {
      for (const theme of ['light', 'dark']) {
        await open(p, theme)
        const a = await box(tree(p)),
          b = await box(tree(p, 1))
        expect(a.width).toEqual(b.width)
        expect(b.y).toBeGreaterThan(a.y + a.height)
        await expect(action(p, 'sheet')).toHaveCSS('opacity', '1')
        await expect(row(p, 'sheet')).toHaveCSS('height', '40px')
        await action(p, 'sheet').tap()
        await expect(cmd(p, 'Move to')).toBeVisible()
        await expect(current(p)).toHaveAccessibleName('References')
        await p.keyboard.press('Escape')
        await caret(p, 'desktop').tap()
        await expect(item(p, '4k', 1)).toHaveCount(0)
        await item(p, 'faces', 1).tap()
        await expect(current(p)).toHaveAccessibleName('Expressions')
        await expect(dragging(p)).toHaveCount(0)
        expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
      }
    })
  })
})
