import { test, expect, type Page } from '@playwright/test'

const full = '/workspace/lab/ui/?preview=full#inspector-panel'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tools = (page: Page) => page.getByRole('group', { name: 'Resource tools' })
const canvas = (page: Page) => page.getByRole('region', { name: 'Images', exact: true })
const photos = (page: Page) => canvas(page).locator('button:has(img)')
const layout = (page: Page, name: string) => page.getByRole('radio', { name }).click()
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
  await expect(photos(page)).toHaveCount(15)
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
  await layout(page, 'B · Two Rows')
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
  await expect(photos(page)).toHaveCount(15)
})

test('sorting, list checks, thumbnail sizing and batch operations share stable identities', async ({
  page,
}) => {
  await open(page)
  await layout(page, 'B · Two Rows')
  const sort = tools(page).getByRole('button', { name: /Sort ·/ })
  const active = page.getByRole('complementary', { name: 'Image information' })
  await photos(page).nth(1).click()
  for (const [order, first] of [
    ['Oldest first', 'Pines'],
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
  await page.getByRole('slider').press('ArrowRight')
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
  await expect(list.getByRole('checkbox')).toHaveCount(18)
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
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuenow', '3')
  await button(page, 'Reset size').click()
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
  await expect(canvas(page).getByRole('button', { name: 'Studies' })).toBeVisible()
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
    'both headers reflow within the canvas and replace tools in place · ' + locale,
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
        const preview = page.getByRole('radio', { name: 'A · Single Row' })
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
        for (const [windowWidth, available] of [
          [1920, 1352],
          [1568, 1000],
          [1440, 872],
          [1280, 712],
          [1128, 560],
          [1024, 776],
          [960, 712],
          [768, 520],
          [648, 400],
          [390, 390],
        ]) {
          await page.setViewportSize({ width: windowWidth, height: 850 })
          await expect.poll(async () => (await view.boundingBox())!.width).toBe(available)
          for (const name of ['A · Single Row', 'B · Two Rows']) {
            await layout(page, name)
            await expect(preview).toHaveAttribute('aria-checked', String(name.startsWith('A')))
            await expect(field).toHaveValue('fox')
            await expect(button(page, zh ? '上传图片' : 'Upload images')).toBeVisible()

            const start = (await view.boundingBox())!.y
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
            expect((await view.boundingBox())!.y).toBe(start)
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
