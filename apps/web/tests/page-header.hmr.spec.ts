import { test, expect, type Locator, type Page } from '@playwright/test'

const full = '/workspace/lab/ui/?preview=full#inspector-panel'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tools = (page: Page) => page.getByRole('group', { name: 'Resource tools' })
const canvas = (page: Page) => page.getByRole('region', { name: 'Images', exact: true })
const photos = (page: Page) => canvas(page).locator('[data-grid] button:has(img)')
async function layout(page: Page, name: string, zh = false) {
  await button(page, zh ? '预览设置' : 'Preview settings').click()
  await choice(page, name).click()
  await expect(page.locator('[data-scrolling-mode]')).toHaveAttribute(
    'data-scrolling-mode',
    ['Fully pinned', '固定标题与工具栏'].includes(name) ? 'pinned' : 'compact',
  )
}
const choice = (page: Page, name: string) => page.getByRole('menuitemradio', { name, exact: true })
const bar = (page: Page) => page.getByRole('group', { name: 'Selection actions' })
const item = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })
async function open(page: Page) {
  page.on('pageerror', error => {
    throw error
  })
  page.on('request', req => {
    if (req.method() !== 'GET' || req.url().includes('/api/')) throw Error('Unexpected business request')
  })
  await page.goto(full)
  await expect(photos(page)).toHaveCount(45)
  await page.evaluate(() => document.fonts.ready)
}

test.use({ viewport: { width: 1440, height: 900 } })

test('the layout sample uses named headings, a plain count, a clipped title and one live preview', async ({
  page,
}) => {
  await page.goto('/workspace/lab/ui/#page-header')
  const long = page.getByRole('heading', { name: /References \/ Wallpaper/ })
  await expect(long).toBeVisible()
  await expect(long.locator('..')).toContainText('12,864')
  await expect(long.locator('xpath=ancestor::header').getByRole('button')).toHaveCount(0)
  await long.hover()
  await expect(page.getByRole('tooltip')).toContainText('forest at dusk')
  await button(page, 'Full preview').click()
  await expect(page).toHaveURL(new RegExp('preview=full#inspector-panel$'))
  await expect(tools(page)).toHaveCount(1)
})

test('draft filters, overflow, per-chip removal and clear all keep search independent', async ({ page }) => {
  await open(page)
  const field = page.getByRole('searchbox')
  const applied = page.getByRole('group', { name: 'Applied filters' })
  await field.fill('fox')
  await field.press('Control+a')
  await expect(field).toBeFocused()
  await expect(bar(page)).toHaveCount(0)
  await expect(applied).toHaveCount(0)
  await expect(photos(page)).toHaveCount(2)
  await button(page, 'Filter').click()
  await button(page, 'PNG').click()
  await page.keyboard.press('Escape')
  await expect(applied).toHaveCount(0)
  await expect(button(page, 'Filter')).toBeFocused()
  await button(page, 'Filter').click()
  await expect(button(page, 'PNG')).toHaveAttribute('aria-pressed', 'false')
  for (const name of ['WebP', 'JPEG', 'Private upload', 'Fox', 'Forest']) await button(page, name).click()
  await button(page, 'Apply').click()
  await expect(photos(page)).toHaveCount(1)
  await expect(photos(page)).toHaveAccessibleName(/Sunset Ridge/)
  await expect(button(page, 'Filter · 5')).toBeVisible()
  await layout(page, 'Compact on scroll')
  await expect(field).toHaveValue('fox')
  await button(page, '2 more filters').click()
  await button(page, 'Remove Tag · Forest').click()
  await button(page, 'Remove Tag · Fox').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Remove Source · Private upload').click()
  await expect(photos(page)).toHaveCount(2)
  await button(page, 'Select').click()
  await expect(button(page, 'Clear all')).toBeDisabled()
  await expect(button(page, 'Remove Format · JPEG')).toBeDisabled()
  await bar(page).getByRole('checkbox').press('Space')
  await expect(bar(page)).toContainText('2 selected')
  await button(page, 'Exit selection').click()
  await expect(button(page, 'Select')).toBeFocused()
  await button(page, 'Clear all').click()
  await expect(applied).toHaveCount(0)
  await expect(field).toHaveValue('fox')
  await expect(field).toBeFocused()
  await field.fill('not-present')
  await expect(canvas(page)).toContainText('No matching items')
  await button(page, 'Clear search').click()
  await expect(photos(page)).toHaveCount(45)
})

test('sorting, list checks, thumbnail sizing and batch operations share stable identities', async ({
  page,
}) => {
  await open(page)
  await layout(page, 'Compact on scroll')
  const sort = tools(page).getByRole('button', { name: /Sort ·/ })
  const active = page.getByRole('complementary', { name: 'Image information' })
  await photos(page).nth(1).click()
  for (const [order, first] of [
    ['Oldest first', 'Northern studies 15'],
    ['Newest first', 'Red Fox'],
    ['Smallest first', 'Sail at Dawn'],
    ['Largest first', 'Violet Sea'],
  ]) {
    await sort.click()
    await choice(page, order).click()
    await expect(sort).toBeFocused()
    await expect(sort).toContainText(order)
    await expect(photos(page).first()).toHaveAccessibleName(new RegExp(first))
    if (order === 'Smallest first' || order === 'Largest first')
      await expect(photos(page).last()).toHaveAccessibleName(/Tundra/)
  }
  await expect(active).toContainText('Dusk')
  const initial = (await photos(page).first().boundingBox())!.height
  await button(page, 'Thumbnail size').click()
  const sizePanel = page.getByRole('dialog', { name: 'Thumbnail size' })
  await expect(sizePanel.getByRole('slider')).toHaveCount(0)
  expect((await sizePanel.boundingBox())!.width).toBe(224)
  await expect(sizePanel).toHaveCSS('padding', '12px')
  const widths = await sizePanel.getByRole('radio').evaluateAll(radios => radios.map(el => el.clientWidth))
  expect(new Set(widths).size).toBe(1)
  await expect(button(page, 'Reset size')).toBeDisabled()
  await sizePanel.getByRole('radio', { name: 'Medium' }).press('ArrowRight')
  await expect(sizePanel.getByRole('radio', { name: 'Large' })).toBeChecked()
  await expect.poll(async () => (await photos(page).first().boundingBox())!.height).toBeGreaterThan(initial)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Thumbnail size')).toBeFocused()
  const photoNodes = await photos(page).elementHandles()
  const requests: string[] = []
  page.on('request', request => {
    if (request.resourceType() === 'image' && request.url().includes('/previews/images/'))
      requests.push(request.url())
  })
  await button(page, 'List view').click()
  await expect(photos(page).first()).toBeHidden()
  await expect(button(page, 'Thumbnail size')).toHaveCount(0)
  const list = canvas(page).getByRole('list')
  await expect(list.getByRole('checkbox')).toHaveCount(48)
  await list.getByRole('checkbox', { name: /Select Violet Sea/ }).click()
  await expect(bar(page)).toContainText('1 selected')
  await expect(active).toContainText('Violet Sea')
  await button(page, 'Batch actions').click()
  await item(page, 'Sort · Largest first').click()
  await choice(page, 'Name ascending').click()
  await expect(list.getByRole('checkbox', { name: /Select Violet Sea/ })).toBeChecked()
  await button(page, 'Batch actions').click()
  await item(page, 'View').click()
  await choice(page, 'Grid view').click()
  await expect(canvas(page).getByRole('checkbox', { name: /Select Violet Sea/ })).toBeChecked()
  expect(await Promise.all(photoNodes.map(photo => photo.evaluate(el => el.isConnected)))).not.toContain(
    false,
  )
  expect(requests).toEqual([])
  await button(page, 'Move').click()
  await expect(page.getByText('Demo · Move · 1')).toBeVisible()
  await button(page, 'Tags').click()
  await expect(page.getByText('Demo · Tags · 1')).toBeVisible()
  await button(page, 'Batch actions').click()
  await item(page, 'Clear selection').click()
  await expect(bar(page)).toContainText('0 selected')
  await expect(button(page, 'Move')).toBeDisabled()
  await button(page, 'Exit selection').press('Escape')
  await expect(active).toContainText('Dusk')
  await expect(sort).toContainText('Name ascending')
  await button(page, 'Thumbnail size').click()
  await expect(sizePanel.getByRole('radio', { name: 'Large' })).toBeChecked()
  await button(page, 'Reset size').click()
  await expect(sizePanel.getByRole('radio', { name: 'Medium' })).toBeChecked()
  await expect(button(page, 'Reset size')).toBeDisabled()
  expect((await photos(page).first().boundingBox())!.height).toEqual(initial)
})

test('page commands stay local and the narrow menu retains view and size options', async ({ page }) => {
  await open(page)
  await button(page, 'Upload images').click()
  await expect(page.getByRole('dialog')).toContainText('local preview')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Upload images')).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, 'More actions').click()
  await item(page, 'New folder').click()
  await page.getByRole('textbox', { name: 'Folder name' }).fill('Studies')
  await button(page, 'Create').click()
  await expect(canvas(page).getByRole('button', { name: 'Studies', exact: true })).toBeVisible()
  await expect(button(page, 'More actions')).toBeFocused()
  await button(page, 'More actions').click()
  await item(page, 'Thumbnail size').click()
  await choice(page, 'Small').click()
  await button(page, 'More actions').click()
  await item(page, 'View').click()
  await choice(page, 'List view').click()
  await expect(canvas(page).getByRole('list')).toBeVisible()
  await button(page, 'View details').click()
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Image information')
  await page.keyboard.press('Escape')
  await expect(button(page, 'View details')).toBeFocused()
})

for (const locale of ['zh-CN', 'en']) {
  test(
    'both pinning modes reflow within the canvas and replace tools in place · ' + locale,
    async ({ browser }) => {
      const zh = locale === 'zh-CN'
      const page = await browser.newPage({
        locale,
        hasTouch: !zh,
        viewport: { width: 1440, height: 900 },
        reducedMotion: 'reduce',
      })
      try {
        await page.goto(full)
        await page.evaluate(() => document.fonts.ready)
        const field = page.getByRole('searchbox')
        const group = page.getByRole('group', { name: zh ? '资源工具' : 'Resource tools' })
        const view = page.getByRole('region', { name: zh ? '图片区域' : 'Images', exact: true })
        const toggle = group.getByRole('button', {
          name: zh ? /关闭属性面板|查看属性/ : /Close inspector|View details/,
        })
        await page.getByRole('treeitem', { name: /Northern landscapes/ }).click()
        await button(page, zh ? '筛选' : 'Filter').click()
        for (const name of ['WebP', 'JPEG', 'Forest', 'Fox']) await button(page, name).click()
        await button(page, zh ? '应用' : 'Apply').click()
        await field.fill('fox')
        await button(page, zh ? '切换至暗色' : 'Switch to dark').click()
        const nodes = await view.locator('img').elementHandles()
        const requests: string[] = []
        page.on('request', req => {
          if (req.resourceType() === 'image') requests.push(req.url())
        })
        for (const [windowWidth, available, height = 850] of [
          [1920, 1352],
          [1568, 1000],
          [1440, 872],
          [1366, 798, 768],
          [1280, 712, 720],
          [1128, 560],
          [1024, 776],
          [960, 712],
          [768, 768],
          [400, 400],
          [390, 390],
          [360, 360],
        ]) {
          await page.setViewportSize({ width: windowWidth, height })
          await expect.poll(async () => (await view.boundingBox())!.width).toBe(available)
          for (const mode of zh
            ? ['固定标题与工具栏', '滚动时收起标题']
            : ['Fully pinned', 'Compact on scroll']) {
            await layout(page, mode, zh)
            await expect(field).toHaveValue('fox')
            await expect(button(page, zh ? '上传图片' : 'Upload images')).toBeVisible()

            const start = (await view.locator('[data-resources]').boundingBox())!.y
            const box = (await toggle.boundingBox())!
            const overlaps = await group.evaluate(el => {
              const tools = Array.from(el.querySelectorAll('button,input[type=search]')).map(node =>
                node.getBoundingClientRect(),
              )
              const bounds = el.getBoundingClientRect()
              return tools.some(
                (rect, i) =>
                  rect.right > bounds.right + 1 ||
                  rect.left < bounds.left - 1 ||
                  tools
                    .slice(i + 1)
                    .some(next => Math.min(rect.right, next.right) > Math.max(rect.left, next.left) + 1),
              )
            })
            expect(overlaps).toBe(false)
            expect((await field.boundingBox())!.width).toBeGreaterThan(60)
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(windowWidth)
            await button(page, zh ? '选择' : 'Select').click()
            await expect(group.getByRole('checkbox')).toBeFocused()
            expect((await view.locator('[data-resources]').boundingBox())!.y).toBe(start)
            expect(await toggle.boundingBox()).toEqual(box)
            await button(page, zh ? '退出选择' : 'Exit selection').click()
            await expect(button(page, zh ? '选择' : 'Select')).toBeFocused()
          }
        }
        expect(await Promise.all(nodes.map(img => img.evaluate(el => el.isConnected)))).not.toContain(false)
        expect(requests).toEqual([])
      } finally {
        await page.close()
      }
    },
  )
}

test('two rows pin together or release the title alone, including with filters and a batch', async ({
  page,
}) => {
  await open(page)
  const view = canvas(page)
  const header = view.locator('header')
  const band = view.locator('[data-resource-tools]')
  const global = page.locator('article > div > header')
  const resources = view.locator('[data-resources]')
  const y = async (el: Locator) => (await el.boundingBox())!.y
  const top = async () => view.evaluate(el => el.scrollTop)
  await expect(page.getByRole('radio', { name: /Single Row|Two Rows/ })).toHaveCount(0)
  await button(page, 'Filter').click()
  for (const name of ['WebP', 'JPEG', 'PNG', 'Private upload']) await button(page, name).click()
  await button(page, 'Apply').click()
  const filters = view.getByRole('group', { name: 'Applied filters' })
  const initial = await Promise.all([global, header, band, filters, resources].map(y))
  expect(initial[0]).toBe(0)
  expect(initial[1]).toBe(56)
  expect(initial[2]).toBe(108)
  await layout(page, 'Compact on scroll')
  expect(await Promise.all([global, header, band, filters, resources].map(y))).toEqual(initial)
  await view.evaluate(el => (el.scrollTop = 24))
  expect(await y(header)).toBe(32)
  expect(await y(band)).toBe(84)
  await view.hover()
  await page.mouse.wheel(0, 780)
  await expect.poll(top).toBeGreaterThan(600)
  const at = await top()
  const contentTop = await y(resources)
  expect(await y(band)).toBe(56)
  expect(await y(filters)).toBe(initial[3] - 52)
  expect(await y(header)).toBeLessThan(0)
  expect(
    await band.evaluate(node => {
      const box = node.getBoundingClientRect()
      return (
        getComputedStyle(node).backgroundColor ===
          getComputedStyle(node.closest('[data-surface=canvas]')!).backgroundColor &&
        node.contains(document.elementFromPoint(box.right - 15, box.bottom - 2))
      )
    }),
  ).toBe(true)
  await button(page, '1 more filters').click()
  await expect(page.getByRole('dialog')).toBeInViewport()
  await page.keyboard.press('Escape')
  await button(page, 'Select').click()
  expect(await y(bar(page))).toBe(56)
  expect(await y(resources)).toBe(contentTop)
  await bar(page).getByRole('checkbox').click()
  await expect(bar(page)).toContainText('42 selected')
  await layout(page, 'Fully pinned')
  expect(await top()).toBe(at)
  expect(await y(header)).toBe(56)
  expect(await y(band)).toBe(108)
  expect(await y(filters)).toBe(initial[3])
  expect(await y(resources)).toBe(contentTop)
  await button(page, 'Exit selection').click()
  await layout(page, 'Compact on scroll')
  await page.getByRole('searchbox').press('Shift+Tab')
  await expect(button(page, 'Upload images')).toBeFocused()
  await expect(button(page, 'Upload images')).toBeInViewport()
  await view.evaluate(el => (el.scrollTop = 0))
  expect(await y(header)).toBe(initial[1])
  await view.evaluate(el => (el.scrollTop = 830))
  await button(page, 'Clear all').click()
  await expect.poll(top).toBe(0)
  await expect(filters).toHaveCount(0)
})

test('local list thumbnails align to folder rows, fall back in place and share the resource menu', async ({
  page,
}) => {
  await open(page)
  const view = canvas(page)
  const src = await photos(page).first().locator('img').getAttribute('src')
  await button(page, 'List view').click()
  const list = view.getByRole('list')
  const rows = list.getByRole('listitem')
  const folder = rows.first()
  const first = rows.nth(3)
  const preview = first.locator('img')
  await expect(preview).toHaveAttribute('src', src!)
  await expect(preview).toHaveAttribute('alt', '')
  await expect(preview).toHaveCSS('object-fit', 'cover')
  await expect(preview).toHaveCSS('border-radius', '4px')
  const thumb = (await preview.boundingBox())!
  const row = (await first.boundingBox())!
  expect([row.height, thumb.width, thumb.height, thumb.y - row.y]).toEqual([52, 36, 36, 8])
  expect((await folder.getByText('Desktop', { exact: true }).boundingBox())!.x).toBe(
    (await first.getByText(/Red Fox/).boundingBox())!.x,
  )
  await first.getByRole('button').click({ button: 'right' })
  await expect(page.getByRole('menu')).toHaveAccessibleName(/Red Fox/)
  await page.keyboard.press('Escape')
  await expect(first.getByRole('button')).toBeFocused()
  await rows.nth(4).getByRole('button').press('Shift+F10')
  await item(page, 'View details').click()
  await expect(page.getByRole('complementary', { name: 'Image information' })).toContainText('Dusk')
  await preview.evaluate((el: HTMLImageElement) => {
    el.src = 'data:image/webp;base64,AAAA'
  })
  await expect(preview).toHaveCount(0)
  await expect(first.getByRole('button').locator('svg')).toBeVisible()
  expect(await first.boundingBox()).toEqual(row)
  await view.evaluate(el => (el.scrollTop = el.scrollHeight))
  await expect(rows.last()).toBeInViewport({ ratio: 1 })
})

test('visible IDs survive shell resize, density, view, in-place selection and local append', async ({
  page,
}) => {
  await open(page)
  const view = canvas(page)
  const top = () => view.evaluate(node => node.scrollTop)
  const current = () =>
    view.evaluate(node => {
      const band = node.querySelector('[data-resource-tools]')!.getBoundingClientRect()
      return Array.from(node.querySelectorAll<HTMLElement>('[data-resource]:not([hidden] *)')).find(
        row => row.getBoundingClientRect().bottom > band.bottom,
      )?.dataset.resource
    })
  await layout(page, 'Compact on scroll')
  await view.evaluate(node => (node.scrollTop = 1200))
  const id = await current()
  expect(id).toBeTruthy()
  const grip = page.getByRole('separator', { name: 'Resize inspector' })
  const box = (await grip.boundingBox())!
  await page.mouse.move(box.x + 4, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x - 76, box.y + 100, { steps: 9 })
  await page.mouse.up()
  await expect(grip).toHaveAttribute('aria-valuenow', '400')
  await expect.poll(current).toBe(id)
  await grip.dblclick()
  for (const label of [
    'Collapse sidebar',
    'Expand sidebar',
    'Close inspector',
    'Open inspector',
    'List view',
    'Grid view',
  ]) {
    await (
      label.endsWith('sidebar')
        ? button(page, label)
        : tools(page).getByRole('button', { name: label, exact: true })
    ).click()
    await expect.poll(current).toBe(id)
  }
  await button(page, 'Thumbnail size').click()
  await page.getByRole('radio', { name: 'Large' }).click()
  await expect.poll(current).toBe(id)
  await page.keyboard.press('Escape')
  const before = await top()
  await button(page, 'Select').click()
  await bar(page).getByRole('checkbox').click()
  await button(page, 'Preview settings').click()
  await item(page, 'Append 15 images').click()
  await expect(photos(page)).toHaveCount(60)
  await expect(bar(page)).toContainText('48 selected')
  await expect(bar(page).getByRole('checkbox')).toHaveAttribute('aria-checked', 'mixed')
  expect(await top()).toBe(before)
  await expect.poll(current).toBe(id)
  await button(page, 'Exit selection').click()
  await view.evaluate(node => (node.scrollTop = node.scrollHeight))
  await expect(photos(page).last()).toBeInViewport({ ratio: 1 })
  await page.getByRole('searchbox').fill('dusk')
  await expect.poll(top).toBe(0)
})

test('tablet navigation, phone landscape and compact sizing share one bounded viewport', async ({
  browser,
}) => {
  const page = await browser.newPage({
    viewport: { width: 768, height: 900 },
    locale: 'en',
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  })
  try {
    await open(page)
    const view = canvas(page)
    const dialogs = page.getByRole('dialog')
    await button(page, 'Open navigation').tap()
    await expect(dialogs).toHaveAccessibleName('Workspace navigation')
    await dialogs.getByRole('button', { name: 'Close', exact: true }).tap()
    await expect(dialogs).toHaveCount(0)
    await button(page, 'View details').tap()
    await expect(dialogs).toHaveAccessibleName('Image information')
    await page.keyboard.press('Escape')
    await expect(button(page, 'View details')).toBeFocused()
    await page.setViewportSize({ width: 390, height: 844 })
    await button(page, 'More actions').tap()
    await item(page, 'Thumbnail size').tap()
    await choice(page, 'Small').tap()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await page.setViewportSize({ width: 768, height: 360 })
    await button(page, 'Thumbnail size').tap()
    await expect(dialogs.getByRole('radio', { name: 'Small' })).toBeChecked()
    await expect(dialogs).toBeInViewport({ ratio: 1 })
    const small = (await photos(page).first().boundingBox())!.height
    await button(page, 'Reset size').tap()
    const normal = (await photos(page).first().boundingBox())!.height
    expect(small / normal).toBeCloseTo(0.8)
    await dialogs.getByRole('radio', { name: 'Large' }).tap()
    expect((await photos(page).first().boundingBox())!.height / normal).toBeCloseTo(1.25)
    await page.keyboard.press('Escape')
    await expect(dialogs).toHaveCount(0)
    await page.setViewportSize({ width: 360, height: 760 })
    await button(page, 'More actions').tap()
    await item(page, 'Thumbnail size').tap()
    await expect(choice(page, 'Large')).toBeChecked()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    const session = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) =>
      session.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 150, y }] : [] })
    await touch('touchStart', 600)
    for (const y of [560, 480, 400, 345, 304, 280]) await touch('touchMove', y)
    await touch('touchEnd', 0)
    await expect.poll(() => view.evaluate(el => el.scrollTop)).toBeGreaterThan(100)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    await page.setViewportSize({ width: 768, height: 214 })
    await view.evaluate(el => (el.scrollTop = el.scrollHeight))
    await expect(photos(page).last()).toBeInViewport()
    await expect(page.locator('[data-resource-tools]')).not.toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(214)
  } finally {
    await page.close()
  }
})

test('all list thumbnails stay inside their rows after decode, scrolling and reflow', async ({ page }) => {
  await page.setViewportSize({ width: 950, height: 760 })
  await open(page)
  await button(page, 'List view').click()
  const view = canvas(page)
  const pictures = view.getByRole('list').locator('li img')
  await expect(pictures).toHaveCount(45)
  for (const suffix of ['05', '06', '15'])
    await expect(
      view
        .getByRole('list')
        .getByRole('button', { name: new RegExp('Northern studies ' + suffix) })
        .locator('img'),
    ).toHaveCount(1)
  const geometry = () =>
    pictures.evaluateAll(async nodes => {
      if (nodes.length !== 45) throw Error('Expected all 45 list images')
      const images = nodes as HTMLImageElement[]
      await Promise.all(images.map(img => img.decode()))
      if (
        !images.some(img => img.naturalWidth === img.naturalHeight) ||
        !images.some(img => img.naturalWidth < img.naturalHeight) ||
        !images.some(img => img.naturalWidth > img.naturalHeight)
      )
        throw Error('Missing aspect ratio coverage')
      return images.flatMap(img => {
        const box = img.getBoundingClientRect()
        const slot = img.parentElement!.getBoundingClientRect()
        const row = img.closest('li')!.getBoundingClientRect()
        const style = getComputedStyle(img)
        const valid =
          row.height === 52 &&
          box.width === 36 &&
          box.height === 36 &&
          slot.width === 36 &&
          slot.height === 36 &&
          box.x === slot.x &&
          box.y === slot.y &&
          Math.abs(box.y - row.y - 8) < 0.1 &&
          row.bottom - box.bottom >= 7.9 &&
          style.objectFit === 'cover' &&
          style.objectPosition === '50% 50%' &&
          style.borderRadius === '4px'
        return valid
          ? []
          : [
              {
                name: img.closest('button')!.ariaLabel,
                height: box.height,
                overflow: box.bottom - row.bottom,
              },
            ]
      })
    })
  expect(await geometry()).toEqual([])
  await view.evaluate(el => (el.scrollTop = el.scrollHeight))
  expect(await geometry()).toEqual([])
  // Stress both intrinsic axes without changing the fixture assets.
  await pictures.evaluateAll(nodes => {
    for (const [i, w, h] of [
      [0, 10, 100],
      [1, 100, 10],
    ]) {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      ;(nodes[i] as HTMLImageElement).src = canvas.toDataURL()
    }
  })
  for (const mode of ['Fully pinned', 'Compact on scroll']) {
    await layout(page, mode)
    for (const width of [950, 1440, 390]) {
      await page.setViewportSize({ width, height: 760 })
      for (const end of [false, true]) {
        await view.evaluate((el, end) => (el.scrollTop = end ? el.scrollHeight : 0), end)
        expect(await geometry()).toEqual([])
      }
      if (width === 1440) {
        for (const name of ['Close inspector', 'Open inspector']) {
          await tools(page).getByRole('button', { name, exact: true }).click()
          expect(await geometry()).toEqual([])
        }
      }
    }
    await page.setViewportSize({ width: 950, height: 760 })
  }
})
