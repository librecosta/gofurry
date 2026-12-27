import { test, expect, type Page, type Locator } from '@playwright/test'

const sample = (page: Page) => page.locator('article')
const button = (page: Page, name: string) => sample(page).getByRole('button', { name, exact: true })
const panel = (page: Page) => page.getByRole('complementary', { name: 'Image information' })
const handle = (page: Page) => page.getByRole('separator', { name: 'Resize inspector' })
const images = (page: Page) => page.getByRole('region', { name: 'Images', exact: true })
const body = (page: Page) => page.getByRole('region', { name: 'Image information content' })
const top = (node: Locator) => node.evaluate(el => el.scrollTop)
const width = (node: Locator) => node.evaluate(el => el.getBoundingClientRect().width)
async function full(page: Page) {
  await button(page, 'Full preview').click()
  await expect(button(page, 'Exit preview')).toBeVisible()
}
async function size(page: Page, px: number) {
  await expect(handle(page)).toHaveAttribute('aria-valuenow', String(px))
  expect(await width(panel(page))).toBe(px)
}
async function tick(page: Page, label: string) {
  if (!(await page.getByRole('menu').isVisible())) await button(page, 'Preview settings').click()
  await page.getByRole('menuitemcheckbox', { name: label }).click()
  if (await page.getByRole('menu').isVisible()) await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
}

test.use({ viewport: { width: 1440, height: 800 } })
test.beforeEach(async ({ page }) => {
  page.on('pageerror', err => {
    throw err
  })
  page.on('request', req => {
    if (req.method() !== 'GET' || req.url().includes('/api/')) throw Error('Unexpected business request')
  })
  await page.goto('/workspace/lab/ui/?appearance=light#inspector-panel')
  await size(page, 320)
  await page.evaluate(() => document.fonts.ready)
})

test('a named non-modal panel releases the column, preserves canvas state and returns focus only on internal close', async ({
  page,
}) => {
  const viewport = images(page)
  await full(page)
  expect(await width(viewport)).toBe(872)
  await expect(page.locator('[aria-modal=true]')).toHaveCount(0)
  for (const node of [
    viewport,
    page.getByRole('searchbox'),
    page.getByRole('navigation', { name: 'Workspace navigation' }),
  ]) {
    expect(await node.evaluate(el => el.closest('[inert]') === null)).toBe(true)
  }
  const source = await viewport.locator('img').first().elementHandle()
  const id = await panel(page).getAttribute('id')
  await expect(sample(page).locator('button[aria-controls="' + id + '"]')).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  await handle(page).press('Shift+ArrowLeft')
  await viewport.evaluate(el => (el.scrollTop = 103))
  await panel(page).getByRole('button', { name: 'Close inspector' }).press('Enter')
  await expect(panel(page)).toHaveCount(0)
  await expect(button(page, 'Open inspector')).toBeFocused()
  expect(await width(viewport)).toBe(1192)
  expect(await top(viewport)).toBe(103)
  await button(page, 'Open inspector').press('Space')
  await size(page, 352)
  expect(await source?.evaluate(el => el.isConnected)).toBe(true)
  expect(await top(viewport)).toBe(103)
  await expect(sample(page).locator('button[aria-controls="' + id + '"]')).toBeFocused()
  await page.getByRole('treeitem', { name: 'Desktop', exact: true }).click()
  await expect(sample(page).getByRole('heading', { name: 'Desktop' })).toBeVisible()
  const field = page.getByRole('searchbox')
  await field.fill('dusk')
  await expect(viewport.locator('img')).toHaveCount(1)
  await field.press('Escape')
  await expect(field).toHaveValue('')
  await expect(field).toBeFocused()
  await button(page, 'Exit preview').click()
  await expect(sample(page).locator('h1')).toBeVisible()
  await size(page, 352)
  await expect(sample(page).getByRole('heading', { name: 'Desktop' })).toBeVisible()
})

test('separator follows local keys, announces effective bounds and resets with Enter', async ({ page }) => {
  await full(page)
  const grip = handle(page)
  await expect(grip).toHaveAttribute('aria-controls', (await panel(page).getAttribute('id'))!)
  await expect(grip).toHaveAttribute('aria-orientation', 'vertical')
  await expect(grip).toHaveAttribute('aria-valuemin', '280')
  await expect(grip).toHaveAttribute('aria-valuemax', '480')
  await panel(page).getByRole('button', { name: 'Close inspector' }).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(grip).toBeFocused()
  for (const [key, px] of [
    ['ArrowLeft', 328],
    ['Shift+ArrowLeft', 360],
    ['ArrowRight', 352],
    ['Shift+ArrowRight', 320],
    ['End', 480],
    ['ArrowLeft', 480],
    ['Home', 280],
    ['ArrowRight', 280],
    ['Enter', 320],
  ] as const) {
    await page.keyboard.press(key)
    await size(page, px)
    await expect(grip).toHaveAccessibleName('Resize inspector')
    await expect(grip).toHaveAttribute('aria-valuetext', px + ' pixels')
  }
  await page.keyboard.press('Shift+Tab')
  await expect(grip).not.toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await size(page, 320)
})

test('pointer capture follows the mouse outside the hit area, clamps live and stops after cancellation or capture loss', async ({
  page,
}) => {
  await full(page)
  const grip = handle(page)
  const drag = async (dx: number) => {
    const box = (await grip.boundingBox())!
    expect(box.width).toBe(8)
    await page.mouse.move(box.x + 4, box.y + 110)
    await page.mouse.down()
    await expect(grip).toHaveAttribute('data-dragging', '')
    await page.mouse.move(box.x + 4 + dx, box.y + 220, { steps: 5 })
  }
  await drag(-90)
  await size(page, 410)
  await page.mouse.move(100, 180)
  await size(page, 480)
  await page.mouse.move(1330, 250)
  await size(page, 280)
  await page.mouse.up()
  await expect(grip).not.toHaveAttribute('data-dragging')
  await grip.dblclick()
  await size(page, 320)
  for (const event of ['pointercancel', 'lostpointercapture']) {
    const start = await width(panel(page))
    await grip.evaluate(node =>
      node.addEventListener(
        'pointerdown',
        e => node.setAttribute('data-id', String((e as PointerEvent).pointerId)),
        { once: true },
      ),
    )
    await drag(-40)
    const pointerId = Number(await grip.getAttribute('data-id'))
    if (event === 'pointercancel') await grip.dispatchEvent(event, { pointerId })
    else await grip.evaluate((el, id) => el.releasePointerCapture(id), pointerId)
    await page.mouse.move(880, 64)
    await expect(grip).not.toHaveAttribute('data-dragging')
    await page.mouse.up()
    await size(page, start + 40)
  }
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('')
  await drag(-20)
  await page.setViewportSize({ width: 960, height: 800 })
  await expect(grip).toHaveCount(0)
  await page.mouse.up()
  await page.setViewportSize({ width: 1440, height: 800 })
  await size(page, 420)
  await expect(grip).not.toHaveAttribute('data-dragging')
})

test('actual width follows the remaining work area without overwriting the preference or changing the sidebar', async ({
  page,
}) => {
  await full(page)
  const resize = (width: number) => page.setViewportSize({ width, height: 800 })
  await handle(page).press('End')
  await resize(1148)
  await size(page, 340)
  await expect(handle(page)).toHaveAttribute('aria-valuemax', '340')
  expect(await width(images(page))).toBe(560)
  await resize(1088)
  await expect(panel(page)).toBeVisible()
  await expect(handle(page)).toHaveCount(0)
  expect(await width(panel(page))).toBe(280)
  await resize(1087)
  await expect(panel(page)).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await resize(1024)
  await expect(panel(page)).toHaveCount(0)
  await expect(button(page, 'View details')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await width(images(page))).toBe(776)
  await button(page, 'Collapse sidebar').click()
  await size(page, 408)
  await resize(960)
  await size(page, 344)
  await button(page, 'Expand sidebar').click()
  await expect(panel(page)).toHaveCount(0)
  await resize(390)
  await expect(images(page)).toBeVisible()
  expect(await width(images(page))).toBe(390)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await resize(1440)
  await size(page, 480)
  await expect(button(page, 'Collapse sidebar')).toBeVisible()
  await panel(page).getByRole('button', { name: 'Close inspector' }).click()
  await resize(960)
  await resize(1440)
  await expect(panel(page)).toHaveCount(0)
  await button(page, 'Open inspector').click()
  await size(page, 480)
})

test('footer and heading stay put, all three panes scroll independently, portals handle Escape first', async ({
  page,
}) => {
  await full(page)
  await expect(panel(page).locator('footer')).toHaveCount(0)
  await tick(page, 'Show footer')

  const heading = panel(page).locator(':scope > header'),
    footer = panel(page).locator('footer')
  const boxes = () => Promise.all([heading.boundingBox(), footer.boundingBox()])
  const before = await boxes()
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' })
  await nav.evaluate(el => (el.scrollTop = 55))
  await images(page).evaluate(el => (el.scrollTop = 96))
  await body(page).focus()
  await page.keyboard.press('End')
  await expect.poll(() => top(body(page))).toBeGreaterThan(100)
  expect(await top(nav)).toBe(55)
  expect(await top(images(page))).toBe(96)
  expect(await boxes()).toEqual(before)
  await expect(button(page, 'Copy source URL')).toBeInViewport()
  await panel(page).getByRole('button', { name: 'Show 2 more members' }).click()
  await expect(page.getByRole('dialog')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Preview settings').click()
  await expect(page.getByRole('menu')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Preview settings')).toBeFocused()
  await expect(button(page, 'Exit preview')).toBeVisible()
  await button(page, 'Done').click()
  await expect(footer).toHaveCount(0)
  await button(page, 'Exit preview').press('Escape')
  await expect(sample(page).getByText('Nothing selected')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Full preview')).toBeVisible()
})

test('the shell follows the sidebar in both themes and narrow values fit without canvas controls', async ({
  page,
}) => {
  await full(page)
  await handle(page).press('Home')
  await images(page)
    .getByRole('button', { name: /AutumnForest/ })
    .click()
  const color = (node: Locator) => node.evaluate(el => getComputedStyle(el).backgroundColor)
  await expect(sample(page).getByRole('radio', { name: /canvas|shell/i })).toHaveCount(0)
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await button(page, 'Switch to dark').click()
    await expect(panel(page)).toHaveCSS(
      'background-color',
      await color(sample(page).locator('header[data-surface=shell]')),
    )
    expect(await body(page).evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
    await size(page, 280)
  }
})

test('reduced motion and zoom keep the rail, reset action and resize handle usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await full(page)
  await page.setViewportSize({ width: 1920, height: 1080 })
  await size(page, 320)
  await sample(page).evaluate(el => (el.style.zoom = '1.25'))

  const grip = handle(page)
  await expect(panel(page)).toHaveCSS('transition-duration', '0s')
  const b = (await grip.boundingBox())!
  await page.mouse.move(b.x + 5, b.y + 50)
  await page.mouse.down()
  await page.mouse.move(b.x - 95, b.y + 50)
  await page.mouse.up()
  await expect(grip).toHaveAttribute('aria-valuenow', '400')
  expect(await width(panel(page))).toBe(500)
  await button(page, 'Reset width').click()
  await expect(grip).toHaveAttribute('aria-valuenow', '320')
  await button(page, 'Collapse sidebar').click()
  await expect(button(page, 'Expand sidebar')).toBeVisible()
  await sample(page).evaluate(el => (el.style.zoom = ''))
  await size(page, 320)
  await button(page, 'Exit preview').press('Escape')
  await expect(sample(page).getByText('Nothing selected')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Full preview')).toBeVisible()
  await expect(button(page, 'Expand sidebar')).toBeVisible()
  await expect(page.locator('nav a[aria-current][href="#inspector-panel"]')).toBeInViewport()
})

const dock = (page: Page) => sample(page).locator('aside[data-surface=shell]')
const tile = (page: Page, i: number) => images(page).locator('button:has(img)').nth(i)
const pick = (page: Page, i: number) => images(page).locator('[data-resources]').getByRole('checkbox').nth(i)
const selectMode = (page: Page) => page.getByRole('group', { name: 'Selection actions' })
const modal = (page: Page) => page.getByRole('dialog')
const resize = (page: Page, width: number) => page.setViewportSize({ width, height: 800 })
async function setting(page: Page, name: string) {
  await button(page, 'Preview settings').click()
  await page.getByRole('menuitemradio', { name, exact: true }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
}
async function unlocked(page: Page) {
  await expect(page.locator('[aria-modal=true], [data-base-ui-inert]')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe('hidden')
}

test('the open preference and width survive a sheet, including expansion during nested preview', async ({
  page,
}) => {
  await full(page)
  await handle(page).press('End')
  await tile(page, 1).click()
  await images(page).evaluate(node => (node.scrollTop = 74))
  await resize(page, 1024)
  await expect(dock(page)).toHaveCount(0)
  await expect(modal(page)).toHaveCount(0)
  await button(page, 'View details').click()
  await expect(modal(page)).toHaveAccessibleName('Image information')
  await expect(modal(page)).toContainText('Dusk')
  await expect(modal(page).getByRole('separator')).toHaveCount(0)
  await expect(modal(page)).not.toContainText('320 px')
  await expect(modal(page).getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(modal(page).getByRole('button', { name: 'Copy source URL' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(modal(page).getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await unlocked(page)
  await expect(button(page, 'View details')).toBeFocused()
  expect(await top(images(page))).toBe(74)
  await button(page, 'View details').click()
  await modal(page)
    .getByRole('button', { name: /Preview ·/ })
    .click()
  await expect(page.locator('[aria-modal=true]')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(page.locator('[aria-modal=true]')).toHaveCount(1)
  await expect(modal(page)).toHaveAccessibleName('Image information')
  await expect(modal(page).getByRole('button', { name: /Preview ·/ })).toBeFocused()
  await resize(page, 1440)
  await size(page, 480)
  await unlocked(page)
  await expect(panel(page)).toContainText('Dusk')
  await expect(
    sample(page).locator('button[aria-controls="' + (await panel(page).getAttribute('id')) + '"]'),
  ).toBeFocused()
  await panel(page).getByRole('button', { name: 'Close inspector' }).click()
  await resize(page, 960)
  await button(page, 'View details').click()
  await expect(modal(page)).toBeVisible()
  await resize(page, 1440)
  await unlocked(page)
  await expect(dock(page)).toHaveCount(0)
  await expect(button(page, 'Open inspector')).toBeFocused()
  await button(page, 'Open inspector').click()
  await size(page, 480)
})

test('browsing, double click, keyboard, folders and genuine blank space have distinct targets', async ({
  page,
}) => {
  await full(page)
  const region = images(page)
  const first = tile(page, 0)
  await images(page)
    .getByRole('button', { name: /Sail at Dawn/ })
    .press('Enter')
  await expect(images(page).getByRole('button', { name: /Sail at Dawn/ })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await expect(panel(page)).toContainText('Sail at Dawn')
  await expect(panel(page)).toContainText('1312 × 1920')
  await expect(modal(page)).toHaveCount(0)
  await expect(selectMode(page)).toHaveCount(0)
  await panel(page)
    .getByRole('button', { name: /Preview ·/ })
    .press('Enter')
  await expect(modal(page)).toHaveAccessibleName(/Sail at Dawn/)
  await page.keyboard.press('Escape')
  await unlocked(page)
  await first.dblclick()
  await expect(modal(page)).toHaveCount(1)
  await expect(modal(page)).toHaveAccessibleName(/Red Fox/)
  await page.keyboard.press('Escape')
  await expect(first).toBeFocused()
  await region.getByRole('button', { name: 'Desktop', exact: true }).click()
  await expect(dock(page)).toHaveAccessibleName('Folder information')
  await expect(dock(page)).toContainText('Subfolders2')
  await region
    .getByRole('button', { name: /References/ })
    .first()
    .click()
  await expect(dock(page)).not.toContainText('Image size')
  await expect(dock(page)).not.toContainText('Images0')
  await page.getByRole('searchbox').click()
  await expect(dock(page)).toHaveAccessibleName('Folder information')
  await region.locator('[data-resources]').click({ position: { x: 5, y: 18 } })
  await expect(dock(page)).toContainText('Nothing selected')
  await dock(page).getByRole('button', { name: 'Close inspector' }).click()
  await tile(page, 1).click()
  await expect(modal(page)).toHaveAccessibleName(/Dusk/)
  await page.keyboard.press('Escape')
  await expect(tile(page, 1)).toBeFocused()
  await expect(dock(page)).toHaveCount(0)
  await button(page, 'Open inspector').click()
  await expect(panel(page)).toContainText('Dusk')
})

test('batch selection keeps a separate active image, summary counts and true tag intersections', async ({
  page,
}) => {
  await full(page)
  const canvas = images(page)
  const bar = selectMode(page)
  await images(page)
    .getByRole('button', { name: /Sail at Dawn/ })
    .click()
  await tile(page, 0).hover()
  await pick(page, 3).click()
  await expect(bar).toContainText('1 selected')
  await expect(panel(page)).toContainText('Red Fox')
  await expect(images(page).getByRole('button', { name: /Sail at Dawn/ })).not.toHaveAttribute('aria-current')
  await tile(page, 1).click({ modifiers: ['Control'] })
  await expect(dock(page)).toHaveAccessibleName('2 selected')
  await expect(dock(page)).toContainText('6.2 MB')
  await expect(dock(page)).toContainText('Desktop')
  await expect(dock(page).getByRole('group')).toHaveText('SunsetForest')
  await tile(page, 2).click({ modifiers: ['Shift'] })
  await expect(dock(page)).toHaveAccessibleName('3 selected')
  await expect(dock(page).getByRole('group')).toHaveText('Forest')
  await pick(page, 0).click()
  await expect(dock(page)).toContainText('7.8 MB')
  await expect(dock(page)).toContainText('Multiple locations')
  await expect(dock(page)).toContainText('Folders1')
  await expect(modal(page)).toHaveCount(0)
  await button(page, 'Batch actions').click()
  await page.keyboard.press('Escape')
  await expect(bar).toContainText('4 selected')
  await bar.getByRole('checkbox').click()
  await expect(bar).toContainText('48 selected')
  await expect(dock(page)).toContainText('Known size')
  await expect(dock(page)).toContainText('(44 of 45)')
  await expect(dock(page)).toContainText('No shared tags')
  await bar.getByRole('checkbox').click()
  await expect(bar).toContainText('0 selected')
  await expect(dock(page)).toContainText('Nothing selected')
  await pick(page, 0).click()
  await pick(page, 1).click()
  await expect(dock(page)).toContainText('Folders2')
  await expect(dock(page)).not.toContainText('MB')
  await pick(page, 0).click()
  await expect(dock(page)).toHaveAccessibleName('Folder information')
  await expect(dock(page)).toContainText('Mobile')
  await dock(page).getByRole('button', { name: 'Close inspector' }).click()
  await expect(bar).toContainText('1 selected')
  await button(page, 'Open inspector').click()
  await pick(page, 1).press('Escape')
  await expect(bar).toHaveCount(0)
  await expect(images(page).getByRole('button', { name: /Sail at Dawn/ })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await expect(panel(page)).toContainText('Sail at Dawn')
  await expect(canvas.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await images(page)
    .getByRole('button', { name: /Sail at Dawn/ })
    .press('Escape')
  await expect(dock(page)).toContainText('Nothing selected')
  await expect(button(page, 'Exit preview')).toBeVisible()
  await tile(page, 0).click()
  await page.getByRole('searchbox').fill('Dusk')
  await button(page, 'Select').click()
  await bar.getByRole('checkbox').click()
  await expect(panel(page)).toContainText('Dusk')
  await button(page, 'Exit selection').click()
  await expect(dock(page)).toContainText('Nothing selected')
})

test('resource changes reset only the properties scroller, retry and resize preserve the reading position', async ({
  page,
}) => {
  await full(page)
  await body(page).evaluate(el => (el.scrollTop = 92))
  await images(page).evaluate(el => (el.scrollTop = 35))
  await tile(page, 1).click()
  expect(await top(body(page))).toBe(0)
  expect(await top(images(page))).toBe(35)
  await setting(page, 'Source unavailable')
  await body(page).evaluate(el => (el.scrollTop = 52))
  const previous = await top(body(page))
  expect(previous).toBeGreaterThan(0)
  await button(page, 'Retry').click()
  await expect(panel(page)).toContainText('Private upload')
  expect(await top(body(page))).toBe(previous)
  await handle(page).press('ArrowLeft')
  expect(await top(body(page))).toBe(previous)
  await button(page, 'Collapse sidebar').click()
  expect(await top(body(page))).toBe(previous)
  await tile(page, 0).hover()
  await pick(page, 3).click()
  expect(await top(body(page))).toBe(0)
})

test('delays never mix objects, failed regions recover independently and unmount cancels the timer', async ({
  page,
}) => {
  await full(page)
  const info = panel(page)
  const preview = info.getByRole('button', { name: /Preview ·/ })
  await setting(page, 'Delayed preview')
  await expect(preview).toHaveCount(0)
  await expect(info).toContainText('Red Fox')
  await tile(page, 1).click()
  await tile(page, 2).click()
  await images(page)
    .getByRole('button', { name: /Sail at Dawn/ })
    .click()
  await expect(info).toContainText('Sail at Dawn')
  await expect(info).not.toContainText('Moonrise')
  await expect(preview).toHaveAccessibleName(/Sail at Dawn/)
  expect(await preview.locator('img').getAttribute('src')).toBe(
    await images(page)
      .getByRole('button', { name: /Sail at Dawn/ })
      .locator('img')
      .getAttribute('src'),
  )
  await setting(page, 'Delayed properties')
  await expect(info.locator('[aria-busy=true]')).toHaveCount(1)
  await expect(info).not.toContainText('Private upload')
  await tile(page, 0).click()
  await expect(info).toContainText('2.8 MB')
  await expect(info).toContainText('Faolan')
  await setting(page, 'Preview unavailable')
  await expect(info).toContainText('2.8 MB')
  await expect(preview).toHaveCount(0)
  await button(page, 'Retry').click()
  await expect(preview).toBeVisible()
  await setting(page, 'Details unavailable')
  await expect(info).toContainText('Could not load image details')
  await expect(info).not.toContainText('2.8 MB')
  await button(page, 'Retry').click()
  await tile(page, 1).click()
  await expect(info).toContainText('Could not load image details')
  await button(page, 'Retry').click()
  await expect(info).toContainText('Dusk')
  await expect(body(page)).toBeFocused()
  await expect(info).not.toContainText('Red Fox')
  await setting(page, 'Delayed preview')
  await button(page, 'Exit preview').click()
  await page.locator('nav a[href="#table"]').click()
  await expect(sample(page).locator('h1')).toHaveText('Table')
  await expect(dock(page)).toHaveCount(0)
})

test('a preview outlives its docked trigger and a narrow drawer dismisses without losing the active item', async ({
  page,
}) => {
  await full(page)
  await panel(page)
    .getByRole('button', { name: /Preview ·/ })
    .click()
  await expect(modal(page)).toHaveAccessibleName(/Red Fox/)
  await resize(page, 768)
  await expect(dock(page)).toHaveCount(0)
  await expect(modal(page)).toHaveAccessibleName(/Red Fox/)
  await page.keyboard.press('Escape')
  await unlocked(page)
  await expect(button(page, 'View details')).toBeFocused()
  await button(page, 'View details').click()
  await expect(modal(page)).toContainText('Red Fox')
  await page.mouse.click(100, 400)
  await unlocked(page)
  await expect(button(page, 'View details')).toBeFocused()
  await expect(tile(page, 0)).toHaveAttribute('aria-current', 'true')
})

test('touch access to either drawer and the image preview never changes desktop preferences', async ({
  browser,
}) => {
  const touch = await browser.newPage({
    viewport: { width: 390, height: 844 },
    locale: 'en',
    hasTouch: true,
    deviceScaleFactor: 2,
    isMobile: true,
    reducedMotion: 'reduce',
  })
  try {
    await touch.goto('/workspace/lab/ui/?preview=full#inspector-panel')
    await button(touch, 'Open navigation').tap()
    await expect(modal(touch)).toHaveAccessibleName('Workspace navigation')
    await modal(touch).getByRole('button', { name: 'Close', exact: true }).tap()
    await unlocked(touch)
    await expect(pick(touch, 4)).toHaveCSS('pointer-events', 'none')
    await expect(pick(touch, 4)).toHaveCSS('transition-duration', '0s')
    await expect(pick(touch, 4).locator('>span')).toHaveCSS('width', '20px')
    await expect(pick(touch, 4).locator('>span')).toHaveCSS('border-top-width', '2px')
    const client = await touch.context().newCDPSession(touch)
    const point = (await tile(touch, 2).boundingBox())!
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: point.x + 60, y: point.y + 65 }],
    })
    await expect(touch.getByRole('menu')).toHaveAccessibleName(/Moonrise/)
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(touch.getByRole('menu')).toBeFocused()
    await touch.keyboard.press('Escape')
    await expect(touch.getByRole('menu')).toHaveCount(0)
    await expect(modal(touch)).toHaveCount(0)
    await tile(touch, 1).tap()
    await expect(modal(touch)).toHaveAccessibleName(/Dusk/)
    await modal(touch).getByRole('button', { name: 'Close image' }).tap()
    await unlocked(touch)
    await button(touch, 'More actions').tap()
    await touch.getByRole('menuitem', { name: /Item actions · Dusk/ }).tap()
    await expect(touch.getByRole('menuitem', { name: 'Preview' })).toBeVisible()
    await touch.keyboard.press('Escape')
    await expect(touch.getByRole('menu')).toHaveCount(1)
    await touch.keyboard.press('Escape')
    await expect(touch.getByRole('menu')).toHaveCount(0)
    await button(touch, 'Select').tap()
    await expect(pick(touch, 4)).toHaveCSS('opacity', '1')
    await expect(pick(touch, 4)).toHaveCSS('width', '40px')
    await pick(touch, 3).tap()
    await pick(touch, 4).tap()
    await expect(pick(touch, 4).locator('>span')).toHaveCSS('border-width', '2px')
    await button(touch, 'View details').tap()
    await expect(modal(touch)).toHaveAccessibleName('2 selected')
    await expect(modal(touch)).toContainText('6.2 MB')
    expect(await width(modal(touch))).toBe(390)
    await touch.keyboard.press('Escape')
    await unlocked(touch)
    await expect(selectMode(touch)).toContainText('2 selected')
    await button(touch, 'Exit selection').tap()
    await button(touch, 'View details').tap()
    await expect(modal(touch)).toContainText('Dusk')
    await touch.keyboard.press('Escape')
    await unlocked(touch)
    await resize(touch, 1440)
    await size(touch, 320)
    await expect(panel(touch)).toContainText('Dusk')
    await button(touch, 'Switch to dark').tap()
    expect(await touch.evaluate(() => Object.keys(localStorage))).toEqual([])
  } finally {
    await touch.close()
  }
})

const mask = (node: Locator) => node.evaluate(el => getComputedStyle(el, '::after').opacity)
const contextAction = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true })

test('media hover stays inside the image, pointer viewing leaves only the details and keyboard focus stays visible', async ({
  page,
}) => {
  await full(page)
  await page.mouse.move(2, 2)
  const first = tile(page, 0)
  const marker = pick(page, 3)
  const mark = marker.locator('> span')
  const origin = await first.boundingBox()
  await expect(images(page).locator('[data-resource]')).toHaveCount(48)
  await expect(first.locator('svg')).toHaveCount(0)
  await expect(marker).toHaveAccessibleName(/Select Red Fox/)
  await expect(marker).toHaveCSS('opacity', '0')
  await expect(marker).toHaveCSS('pointer-events', 'none')
  await expect.poll(() => mask(first)).toBe('0')
  await first.hover()
  await expect.poll(() => mask(first)).toBe('0.06')
  await expect(marker).toHaveCSS('opacity', '1')
  await expect(pick(page, 4)).toHaveCSS('opacity', '0')
  await marker.hover()
  expect(await mask(first)).toBe('0.06')
  await expect(marker).toHaveCSS('transition-duration', '0.12s')
  await expect(mark).toHaveCSS('border-top-width', '2px')
  await expect(mark).toHaveCSS('border-top-color', 'rgba(255, 255, 255, 0.95)')
  await expect(mark).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.4)')
  await page.mouse.move(2, 2)
  await expect(marker).toHaveCSS('pointer-events', 'none')
  await expect(marker).toHaveCSS('transition-duration', '0.15s')
  await expect(mark).toHaveCSS('width', '20px')
  await expect(mark).toHaveCSS('height', '20px')
  const b = (await mark.boundingBox())!
  const icon = (await mark.locator('svg').boundingBox())!
  expect([icon.x - b.x, icon.y - b.y, icon.width, icon.height]).toEqual([3, 3, 14, 14])
  await first.hover()
  await marker.click()
  await expect(marker).toBeChecked()
  await expect(mark).toHaveCSS('border-width', '2px')
  await expect(mark).toHaveCSS('border-color', 'rgba(255, 255, 255, 0.95)')
  await expect(mark.locator('svg')).toBeVisible()
  expect(await mark.boundingBox()).toEqual(b)
  expect(await mark.locator('svg').boundingBox()).toEqual(icon)
  await marker.click()
  await expect(marker).not.toBeChecked()
  await expect(mark).toHaveCSS('border-width', '2px')
  await marker.press('Escape')
  expect(await first.boundingBox()).toEqual(origin)
  await tile(page, 1).click()
  await page.mouse.move(2, 2)
  await expect(panel(page)).toContainText('Dusk')
  await expect(tile(page, 1)).toHaveAttribute('aria-current', 'true')
  await expect.poll(() => mask(tile(page, 1))).toBe('0')
  await expect(pick(page, 4)).toHaveCSS('opacity', '0')
  await expect(tile(page, 1)).toHaveCSS('outline-style', 'none')
  await expect(tile(page, 1).locator('..')).toHaveCSS('outline-style', 'none')
  await page.keyboard.press('Shift+Tab')
  await expect(pick(page, 4)).toBeFocused()
  await expect(pick(page, 4)).toHaveCSS('opacity', '1')
  await page.keyboard.press('Space')
  await expect(selectMode(page)).toContainText('1 selected')
  await page.keyboard.press('Tab')
  await expect(tile(page, 1)).toBeFocused()
  await expect(tile(page, 1)).toHaveCSS('outline-style', 'solid')
  await expect(pick(page, 4).locator('> span')).toHaveCSS('outline-style', 'none')
  await page.keyboard.press('Space')
  await expect(selectMode(page)).toContainText('0 selected')
  await expect(marker).toHaveCSS('opacity', '1')
  await page.keyboard.press('Escape')
  await expect(marker).toHaveCSS('opacity', '0')
  await expect(selectMode(page)).toHaveCount(0)
})

test('switching pinning modes retains the same grid, selection, scroller and folder surfaces', async ({
  page,
}) => {
  await full(page)
  const viewport = images(page)
  const desktop = viewport.getByRole('button', { name: 'Desktop', exact: true })
  const surface = desktop.locator('..')
  const photos = viewport.locator('button img')
  const original = await photos.elementHandles()
  const geometry = () =>
    viewport
      .locator('[data-resources] :is(button[data-resource],[role=checkbox])')
      .evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().toJSON()))
  const before = await geometry()
  await desktop.hover()
  await expect(surface).toHaveCSS('outline-style', 'none')
  await desktop.click()
  await page.mouse.move(2, 2)
  const soft = await surface.evaluate(el => getComputedStyle(el).getPropertyValue('--brand-soft').trim())
  const hex = await page.evaluate(color => {
    const node = document.createElement('div')
    node.style.color = color
    return node.style.color
  }, soft)
  await expect(surface).toHaveCSS('background-color', hex)
  await pick(page, 0).click()
  await pick(page, 1).click()
  await tile(page, 0).click()
  await tile(page, 2).click({ modifiers: ['Shift'] })
  await expect(selectMode(page)).toContainText('5 selected')
  await expect(dock(page)).toContainText('Images3')
  await expect(dock(page)).toContainText('Folders2')
  await expect(surface).toHaveCSS('background-color', hex)
  await expect(surface).toHaveCSS('outline-style', 'none')
  await tile(page, 0).hover()
  await expect.poll(() => mask(tile(page, 0))).toBe('0.14')
  expect(await geometry()).toEqual(before)
  await viewport.evaluate(el => (el.scrollTop = 31))
  const after = await geometry()
  await page.getByRole('radio', { name: 'B · Compact on Scroll' }).click()
  expect(await top(viewport)).toBe(31)
  await expect(selectMode(page)).toContainText('5 selected')
  await expect(dock(page)).toHaveAccessibleName('5 selected')
  for (let i = 0; i < 3; i++) {
    const tileBox = (await tile(page, i).boundingBox())!
    const img = (await photos.nth(i).boundingBox())!
    expect(img).toEqual(tileBox)
    await expect(photos.nth(i)).toHaveCSS('object-fit', 'cover')
    await expect.poll(() => mask(tile(page, i))).toBe('0.14')
  }
  await page.getByRole('radio', { name: 'A · Fully Pinned' }).click()
  expect(await geometry()).toEqual(after)
  expect(await Promise.all(original.map(img => img.evaluate(el => el.isConnected)))).not.toContain(false)
  await tile(page, 0).dblclick()
  await expect(modal(page)).toHaveCount(0)
  await button(page, 'Exit selection').click()
  await expect(desktop).toHaveAttribute('aria-current', 'true')
})

test('a shared menu follows pointer and keyboard targets without replacing the active resource or the batch', async ({
  page,
}) => {
  await full(page)
  const menu = page.getByRole('menu')
  const other = (await tile(page, 2).boundingBox())!
  await tile(page, 0).click({ button: 'right' })
  await expect(menu).toHaveAccessibleName(/Red Fox/)
  await page.mouse.click(other.x + other.width / 2, other.y + 20, { button: 'right' })
  await expect(menu).toHaveAccessibleName(/Moonrise/)
  await page.keyboard.press('Escape')
  await expect(tile(page, 2)).toBeFocused()
  await expect(panel(page)).toContainText('Red Fox')
  await tile(page, 1).press('Shift+F10')
  await expect(menu).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(contextAction(page, 'Preview')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(modal(page)).toHaveAccessibleName(/Dusk/)
  await page.keyboard.press('Escape')
  await unlocked(page)
  await expect(tile(page, 1)).toBeFocused()
  await expect(panel(page)).toContainText('Red Fox')
  await tile(page, 0).click({ modifiers: ['Control'] })
  await tile(page, 1).click()
  await tile(page, 2).click({ button: 'right' })
  await expect(menu.getByRole('menuitem', { name: /exit selection first/ })).toHaveAttribute(
    'aria-disabled',
    'true',
  )
  await contextAction(page, 'Preview').click()
  await expect(modal(page)).toHaveAccessibleName(/Moonrise/)
  await page.keyboard.press('Escape')
  await unlocked(page)
  await expect(selectMode(page)).toContainText('2 selected')
  await expect(dock(page)).toContainText('6.2 MB')
  await tile(page, 1).press('ContextMenu')
  await contextAction(page, 'Delete').click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText('Dusk')
  await expect(confirm).not.toContainText('Red Fox')
  await page.keyboard.press('Escape')
  await unlocked(page)
  await expect(tile(page, 1)).toBeFocused()
  await expect(selectMode(page)).toContainText('2 selected')
  await tile(page, 1).click({ button: 'right' })
  await contextAction(page, 'Delete').click()
  await confirm.getByRole('button', { name: 'Delete' }).click()
  await unlocked(page)
  await expect(tile(page, 1)).toBeFocused()
  await expect(tile(page, 1)).toHaveAccessibleName(/Moonrise/)
  await expect(selectMode(page)).toContainText('1 selected')
  await expect(panel(page)).toContainText('Red Fox')
  await button(page, 'Preview settings').click()
  await contextAction(page, 'Reset preview').click()
  await expect(tile(page, 1)).toHaveAccessibleName(/Dusk/)
})

test('single-resource commands copy the target and open its details in the available host', async ({
  page,
}) => {
  await full(page)
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value
        },
      },
    }),
  )
  await panel(page).getByRole('button', { name: 'Close inspector' }).click()
  const item = tile(page, 1)
  await item.click({ button: 'right' })
  await contextAction(page, 'Copy filename').click()
  await expect(page.locator('body')).toHaveAttribute('data-copied', (await item.getAttribute('aria-label'))!)
  await expect(item).toBeFocused()
  await expect(dock(page)).toHaveCount(0)
  await item.press('Shift+F10')
  await contextAction(page, 'View details').click()
  await expect(panel(page)).toContainText('Dusk')
  await resize(page, 960)
  await expect(dock(page)).toHaveCount(0)
  const folder = images(page).getByRole('button', { name: 'Desktop', exact: true })
  await folder.click({ button: 'right' })
  await expect(contextAction(page, 'Preview')).toHaveCount(0)
  await contextAction(page, 'View details').click()
  await expect(modal(page)).toHaveAccessibleName('Folder information')
  await expect(modal(page)).toContainText('Desktop')
  await page.keyboard.press('Escape')
  await unlocked(page)
  await expect(folder).toBeFocused()
})
