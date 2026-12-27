import { expect, test, type Page, type Locator } from '@playwright/test'

const dialog = (p: Page) => p.getByRole('dialog', { name: 'Move to', exact: true })
const button = (root: Locator | Page, name: string) => root.getByRole('button', { name, exact: true })
const item = (root: Locator, id: string) => root.locator('[data-tree-id="' + id + '"] [role=treeitem]')
const caret = (root: Locator, id: string) => item(root, id).locator('[data-disclosure]')
const selected = (root: Locator) => root.locator('[aria-selected=true]')
const embedded = (p: Page) => p.getByRole('tree', { name: 'Folders', exact: true })
const edit = (p: Page) => dialog(p).getByRole('textbox', { name: 'Folder name' })
const search = (root: Page | Locator) => root.getByRole('searchbox')
const move = (p: Page) => button(dialog(p), 'Move')
const create = (p: Page) => button(dialog(p), 'New folder')

async function open(p: Page, theme = 'light') {
  await p.goto('/workspace/lab/ui/?appearance=' + theme + '#tree-picker')
  await expect(embedded(p)).toBeVisible()
  await p.evaluate(() => document.fonts.ready)
}

async function inView(row: Locator) {
  await expect
    .poll(() =>
      row.evaluate(el => {
        const b = el.getBoundingClientRect()
        const v = el.closest('[role=tree]')!.getBoundingClientRect()
        return b.top >= v.top - 1 && b.bottom <= v.bottom + 1 && v.width > 0
      }),
    )
    .toBe(true)
}

test.describe('Workspace UI Gallery TreePicker', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test.beforeEach(({ page: p }) => {
    p.on('pageerror', error => {
      throw error
    })
    p.on('request', req => {
      if (req.url().includes('/api/')) throw new Error('Unexpected business request')
    })
  })

  for (const theme of ['light', 'dark']) {
    test(
      theme + ' uses Clean selection, separate focus, navigable unselectable branches and disabled leaves',
      async ({ page: p }) => {
        await open(p, theme)
        const tree = p.getByRole('tree', { name: 'Tree selection' })
        const parent = item(tree, 'characters')
        await expect(selected(tree)).toHaveAccessibleName('Expressions')
        await expect(selected(tree)).not.toHaveAttribute('aria-current')
        await expect(tree.getByRole('button')).toHaveCount(0)
        await expect(tree.locator('input,[draggable=true]')).toHaveCount(0)
        await expect(selected(tree).locator('span svg').last()).toHaveCSS('width', '16px')
        await expect(tree.locator('[data-tree-id=faces]')).toHaveCSS(
          'background-color',
          theme === 'light' ? 'rgb(255, 243, 233)' : 'rgb(57, 47, 40)',
        )
        await parent.hover()
        await expect(p.getByRole('tooltip')).toHaveText('Choose a subfolder')
        await parent.click()
        await expect(parent).toBeFocused()
        await expect(parent).not.toHaveAttribute('aria-selected')
        await parent.press('Enter')
        await parent.press('Space')
        await expect(selected(tree)).toHaveAccessibleName('Expressions')
        await parent.press('ArrowLeft')
        await expect(parent).toHaveAttribute('aria-expanded', 'false')
        await p.mouse.move(1, 1)
        await parent.press('ArrowUp')
        await p.keyboard.press('ArrowDown')
        await expect(parent).toBeFocused()
        await expect(p.getByRole('tooltip')).toHaveText('Choose a subfolder')
        await parent.press('ArrowRight')
        await expect(selected(tree)).toHaveAccessibleName('Expressions')
        await parent.press('ArrowRight')
        await expect(item(tree, 'faolan')).toBeFocused()
        await p.keyboard.press('ArrowDown')
        await expect(item(tree, 'sheet')).toBeFocused()
        await expect(tree.locator('[data-tree-id=sheet]')).toHaveCSS('outline-style', 'solid')
        await p.keyboard.press('Space')
        await expect(selected(tree)).toHaveAccessibleName('Model sheets')
        await caret(tree, 'ref').click()
        await expect(selected(tree)).toHaveAccessibleName('Model sheets')
        await item(tree, 'ref').dblclick()
        await expect(item(tree, 'ref')).toHaveAttribute('aria-expanded', 'false')
        await expect(selected(tree)).toHaveAccessibleName('References')
        await item(tree, 'offline').click({ force: true })
        await expect(item(tree, 'offline')).toBeDisabled()
        await expect(selected(tree)).toHaveAccessibleName('References')
        await item(tree, 'ref').press('End')
        await expect(item(tree, 'inbox')).toBeFocused()
        await p.keyboard.press('ArrowUp')
        await expect(item(tree, 'archive')).toBeFocused()
        await p.keyboard.press('Home')
        await expect(item(tree, 'root')).toBeFocused()
      },
    )
  }

  test('filters paths without losing value, expansion, duplicate names or composition text', async ({
    page: p,
  }) => {
    await open(p)
    const tree = embedded(p)
    const input = search(p)
    await caret(tree, 'favorites').click()
    await input.fill('dEsKToP')
    await expect(tree.getByRole('treeitem', { name: 'Desktop', exact: true })).toHaveCount(2)
    await expect(item(tree, 'desktop')).toHaveAttribute('aria-level', '3')
    await expect(item(tree, 'second-desktop')).toHaveAttribute('aria-level', '3')
    await expect(item(tree, 'favorites')).toHaveAttribute('aria-expanded', 'true')
    await item(tree, 'second-desktop').click()
    await expect(p.getByText('Root / Favorites / Desktop', { exact: true })).toBeVisible()
    await input.fill('不存在')
    await expect(p.getByText('No matching folders', { exact: true })).toBeVisible()
    await expect(p.getByText('Root / Favorites / Desktop', { exact: true })).toBeVisible()
    await input.fill('春の')
    await expect(item(tree, 'jp')).toBeVisible()
    await input.fill('여행')
    await expect(item(tree, 'ko')).toBeVisible()
    await input.dispatchEvent('compositionstart')
    await input.fill('兽设')
    await expect(item(tree, 'ko')).toBeVisible()
    await input.dispatchEvent('compositionend')
    await expect(item(tree, 'cn')).toBeVisible()
    await input.press('ArrowDown')
    await expect(item(tree, 'root')).toBeFocused()
    await button(p, 'Clear search').click()
    await expect(item(tree, 'inbox')).toHaveAttribute('aria-expanded', 'false')
    await expect(item(tree, 'favorites')).toHaveAttribute('aria-expanded', 'true')
    await expect(item(tree, 'second-desktop')).toHaveAttribute('aria-selected', 'true')
  })

  test('popover activation, unavailable parent, error, readonly and disabled fields', async ({ page: p }) => {
    await open(p)
    await expect(button(p, 'Disabled')).toBeDisabled()
    const readOnly = p.getByRole('textbox', { name: 'Read only' })
    await expect(readOnly).toHaveAttribute('readonly', '')
    await expect(readOnly).toHaveValue('References')
    await readOnly.press('Enter')
    await expect(p.getByRole('dialog')).toHaveCount(0)
    const trigger = button(p, 'Parent')
    await expect(trigger).toHaveText('Choose a folder')
    await trigger.press('Space')
    const popup = p.getByRole('dialog', { name: 'Parent' })
    await expect(search(popup)).toBeFocused()
    await item(popup, 'characters').click()
    await expect(popup).toBeVisible()
    await caret(popup, 'characters').click()
    await expect(item(popup, 'faolan')).toBeVisible()
    await item(popup, 'faolan').press('Enter')
    await expect(popup).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(trigger).toHaveText('Faolan')
    await trigger.click()
    await p.getByRole('heading', { name: 'TreePicker', exact: true }).click()
    await expect(popup).toHaveCount(0)
    await expect(trigger).toHaveText('Faolan')
    await expect(button(p, 'Export to')).toHaveAccessibleDescription('Choose a writable folder')
    await button(p, 'Export to').click()
    await item(p.getByRole('dialog'), 'root').click()
    await expect(button(p, 'Export to')).not.toHaveAttribute('aria-invalid')
  })

  test('reopens on the selected path in view and restores focus across nested layers', async ({
    page: p,
  }) => {
    await open(p, 'dark')
    const opener = button(p, 'Pick in dialog')
    await opener.click()
    const outer = p.getByRole('dialog', { name: 'Choose location', exact: true })
    const trigger = button(outer, 'Destination')
    const popup = p.getByRole('dialog', { name: 'Destination', exact: true })
    await trigger.press('Enter')
    await search(popup).fill('Northern')
    await item(popup, 'en').click()
    await expect(trigger).toBeFocused()
    await expect(outer).toBeVisible()
    await trigger.click()
    await expect(search(popup)).toHaveValue('')
    await inView(item(popup, 'en'))
    await expect(item(popup, 'inbox')).toHaveAttribute('aria-expanded', 'true')
    await expect(selected(popup)).toHaveAccessibleName(/Northern/)
    await search(popup).press('ArrowDown')
    await expect(item(popup, 'en')).toBeFocused()
    await p.keyboard.press('Home')
    await p.keyboard.press('Escape')
    await expect(popup).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(trigger).toHaveText(/Northern/)
    await p.keyboard.press('Escape')
    await expect(opener).toBeFocused()
    await inView(item(embedded(p), 'en'))
  })

  test('folder move disallows cycles, parent and conflicts, leaves siblings reachable and only commits explicitly', async ({
    page: p,
  }) => {
    await open(p)
    const d = dialog(p)
    const launch = button(p, 'Move folder')
    await launch.click()
    await expect(move(p)).toBeDisabled()
    await item(d, 'characters').dblclick()
    await expect(item(d, 'characters')).toHaveAttribute('aria-expanded', 'false')
    await caret(d, 'characters').click()
    await caret(d, 'faolan').click()
    for (const id of ['characters', 'faolan', 'faces', 'assets']) {
      await item(d, id).click()
      await item(d, id).press('Enter')
      await expect(selected(d)).toHaveCount(0)
      await expect(move(p)).toBeDisabled()
      await expect(item(d, id)).toHaveAttribute('data-unselectable', '')
    }
    await item(d, 'others').press('Enter')
    await expect(selected(d)).toHaveAccessibleName('Other Characters')
    await expect(d).toBeVisible()
    await button(d, 'Cancel').click()
    await expect(launch).toBeFocused()
    await launch.click()
    await expect(item(d, 'characters')).toHaveAttribute('data-unselectable', '')
    await item(d, 'others').click()
    await move(p).click()
    await expect(p.getByText('Moved to Other Characters', { exact: true }).first()).toBeVisible()
    await launch.click()
    await expect(item(d, 'others')).toHaveAttribute('data-unselectable', '')
    await caret(d, 'others').click()
    await expect(item(d, 'faolan')).toHaveAttribute('aria-level', '4')
    await expect(item(d, 'characters')).toHaveAttribute('aria-selected', 'false')
  })

  test('batch allows mixed origins, a read-only creation site, same destination and root-only empty state', async ({
    page: p,
  }) => {
    await open(p)
    const d = dialog(p)
    await button(p, 'Move images').click()
    await expect(d).toHaveAccessibleDescription('3 images')
    await item(d, 'archive').click()
    await expect(create(p)).toBeDisabled()
    await expect(move(p)).toBeEnabled()
    await item(d, 'inbox').click()
    await move(p).click()
    await expect(d).toHaveCount(0)
    await button(p, 'Move images').click()
    await item(d, 'inbox').click()
    await expect(move(p)).toBeDisabled()
    await button(d, 'Cancel').click()
    await button(p, 'No destinations').click()
    await expect(d.getByRole('treeitem')).toHaveCount(1)
    await item(d, 'root').click()
    await expect(create(p)).toBeDisabled()
    await expect(move(p)).toBeDisabled()
  })
  test('inline creation clears filtering, protects IME, rejects empty and duplicate names and survives move cancellation', async ({
    page: p,
  }) => {
    await open(p)
    const launch = button(p, 'Move image')
    const d = dialog(p)
    const input = edit(p)
    await launch.click()
    await search(d).fill('wallpaper')
    await item(d, 'wallpapers').click()
    const bounds = await d.boundingBox()
    await create(p).click()
    await expect(search(d)).toHaveValue('')
    await expect(input).toBeFocused()
    await expect(create(p)).toBeDisabled()
    await expect(move(p)).toBeDisabled()
    await input.fill('   ')
    await input.press('Enter')
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await input.fill(' desKtop ')
    await input.press('ArrowLeft')
    await expect(input).toBeFocused()
    await input.press('Enter')
    await expect(input).toHaveAccessibleDescription('A folder with this name already exists')
    await expect(input).toHaveValue(' desKtop ')
    expect(await d.boundingBox()).toEqual(bounds)
    await input.press('Escape')
    await expect(item(d, 'wallpapers')).toBeFocused()
    await expect(input).toHaveCount(0)
    await create(p).click()
    await input.dispatchEvent('compositionstart')
    await input.fill('冬季作品')
    await input.press('Enter')
    await expect(input).toBeFocused()
    await input.dispatchEvent('compositionend')
    await input.press('Enter')
    await expect(selected(d)).toHaveAccessibleName('冬季作品')
    await expect(selected(d)).toBeFocused()
    await inView(selected(d))
    await expect(move(p)).toBeEnabled()
    await button(d, 'Cancel').click()
    await expect(launch).toBeFocused()
    await launch.click()
    await search(d).fill('冬季作品')
    await expect(d.getByRole('treeitem', { name: '冬季作品' })).toHaveAttribute('aria-selected', 'false')
    await search(d).press('Escape')
    await expect(search(d)).toHaveValue('')
    await expect(item(d, 'inbox')).toHaveAttribute('data-unselectable', '')
    await p.keyboard.press('Escape')
    await expect(launch).toBeFocused()
    await button(p, 'Reset example').click()
    await search(p).fill('冬季作品')
    await expect(p.getByText('No matching folders', { exact: true })).toBeVisible()
  })

  test('short viewport keeps deep inline editing and footer reachable', async ({ page: p }) => {
    await p.setViewportSize({ width: 960, height: 464 })
    await open(p)
    const d = dialog(p)
    await button(p, 'Move image').click()
    await search(d).fill('knitwear')
    await item(d, 'knit').click()
    await create(p).click()
    await expect(edit(p)).toBeFocused()
    await inView(edit(p))
    await edit(p).fill('Drafts')
    await button(d, 'Create').click()
    await expect(selected(d)).toHaveAttribute('aria-level', '9')
    await inView(selected(d))
    await expect(move(p)).toBeInViewport({ ratio: 1 })
    await move(p).click()
    await expect(d).toHaveCount(0)
    await button(p, 'Move image').click()
    await search(d).fill('Drafts')
    await expect(d.getByRole('treeitem', { name: 'Drafts' })).toHaveAttribute('data-unselectable', '')
  })

  test('empty and disabled pickers stay inert, a root without children is selectable', async ({
    page: p,
  }) => {
    await open(p)
    const cleanup = await p.evaluateHandle(async () => {
      const path = '/workspace/tests/tree-picker.tsx'
      return (await import(path)).mount() as () => void
    })
    const output = p.locator('[data-workspace-design] > output')
    await expect(p.getByText('No items', { exact: true })).toBeVisible()
    await expect(p.getByRole('searchbox', { name: 'Find' })).toBeDisabled()
    await p.locator('[data-tree-id=locked]').click({ force: true })
    await expect(output).toHaveText('')
    const home = p.getByRole('tree', { name: 'Root only' }).getByRole('treeitem')
    await expect(home).not.toHaveAttribute('aria-expanded')
    await home.press('Space')
    await expect(output).toHaveText('home')
    await expect(home).toHaveAttribute('aria-selected', 'true')
    await cleanup.evaluate(stop => stop())
  })

  test('destination checks count the complete branch against the gallery depth limit', async ({
    page: p,
  }) => {
    await open(p)
    const result = await p.evaluate(async () => {
      const path = '/workspace/src/ui-gallery/pickerDirectories.ts'
      const { moveTargets, pickerDirectories } = await import(path)
      const levels = Array.from({ length: 16 }, (_, i) => ({
        id: 'level' + (i + 1),
        parent: i ? 'level' + i : 'root',
        name: 'Level ' + (i + 1),
      }))
      const model = moveTargets([...pickerDirectories, ...levels], [], 'folder', false)
      return [
        !model.reason('level10'),
        !!model.reason('level11'),
        !model.creationError('level15'),
        !!model.creationError('level16'),
      ]
    })
    expect(result).toEqual([true, true, true, true])
  })

  test.describe('touch', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    test('mobile field and dialog allow touch selection with no horizontal overflow', async ({ page: p }) => {
      await open(p, 'dark')
      const trigger = button(p, 'Location')
      await trigger.tap()
      const popup = p.getByRole('dialog', { name: 'Location' })
      await expect(search(popup)).not.toBeFocused()
      await expect(popup).toBeInViewport({ ratio: 1 })
      await item(popup, 'favorites').tap()
      await expect(trigger).toHaveText('Favorites')
      await button(p, 'Move image').tap()
      const d = dialog(p)
      await item(d, 'root').tap()
      await create(p).tap()
      await edit(p).fill('Travel')
      await button(d, 'Create').tap()
      await expect(selected(d)).toHaveAccessibleName('Travel')
      await expect(move(p)).toBeInViewport({ ratio: 1 })
      expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
      expect(await d.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
      await move(p).tap()
      await expect(d).toHaveCount(0)
    })
  })
})
