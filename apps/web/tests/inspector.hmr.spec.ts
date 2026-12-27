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
  if (!(await page.getByRole('menu').isVisible())) await button(page, 'Panel options').click()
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
  await expect(viewport.getByRole('img')).toHaveCount(1)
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
  await button(page, 'Panel options').focus()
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
  await resize(1024)
  await expect(panel(page)).toHaveCount(0)
  await expect(sample(page).getByRole('status')).toBeVisible()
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
  await tick(page, 'Long file name')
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
  await button(page, 'Panel options').click()
  await expect(page.getByRole('menu')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Panel options')).toBeFocused()
  await expect(button(page, 'Exit preview')).toBeVisible()
  await button(page, 'Cancel').click()
  await expect(footer).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Full preview')).toBeVisible()
})

test('switching the base surface keeps the same media, scroll positions and geometry in both themes', async ({
  page,
}) => {
  await full(page)
  await tick(page, 'Long file name')
  await handle(page).press('Home')
  const details = body(page),
    canvas = images(page)
  const geometry = async () => [
    await panel(page).boundingBox(),
    await details.boundingBox(),
    await canvas.boundingBox(),
    await top(details),
    await top(canvas),
    await details.textContent(),
  ]
  const color = (node: Locator) => node.evaluate(el => getComputedStyle(el).backgroundColor)
  await canvas.evaluate(el => (el.scrollTop = 90))
  await details.evaluate(el => (el.scrollTop = 60))
  const initial = await geometry()
  const photo = await details.locator('img').first().elementHandle()
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await button(page, 'Switch to dark').click()
    for (const name of ['B · Shell', 'A · Canvas']) {
      await page.getByRole('radio', { name }).click()
      await expect(panel(page)).toHaveCSS(
        'background-color',
        await color(
          name.startsWith('B')
            ? sample(page).locator('header[data-surface=shell]')
            : sample(page).locator('[data-surface=canvas]').first(),
        ),
      )
      expect(await geometry()).toEqual(initial)
      expect(await photo?.evaluate(el => el.isConnected)).toBe(true)
      expect(await details.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
    }
  }
})

test('reduced motion and zoom keep the rail, reset action and long values usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await full(page)
  await page.setViewportSize({ width: 1920, height: 1080 })
  await size(page, 320)
  await sample(page).evaluate(el => (el.style.zoom = '1.25'))
  await tick(page, 'Long file name')
  const grip = handle(page)
  await expect(panel(page)).toHaveCSS('transition-duration', '0s')
  const b = (await grip.boundingBox())!
  await page.mouse.move(b.x + 5, b.y + 50)
  await page.mouse.down()
  await page.mouse.move(b.x - 95, b.y + 50)
  await page.mouse.up()
  await expect(grip).toHaveAttribute('aria-valuenow', '400')
  expect(await width(panel(page))).toBe(500)
  await button(page, 'Panel options').click()
  await page.getByRole('menuitem', { name: 'Reset width' }).click()
  await expect(grip).toHaveAttribute('aria-valuenow', '320')
  await button(page, 'Collapse sidebar').click()
  await expect(button(page, 'Expand sidebar')).toBeVisible()
  await sample(page).evaluate(el => (el.style.zoom = ''))
  await size(page, 320)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Full preview')).toBeVisible()
  await expect(button(page, 'Expand sidebar')).toBeVisible()
  await expect(page.locator('nav a[aria-current][href="#inspector-panel"]')).toBeInViewport()
})
