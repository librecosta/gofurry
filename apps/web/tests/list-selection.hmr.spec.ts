import { expect, test, type Page } from '@playwright/test'

const panel = (page: Page, side = 0) =>
  page.getByRole('group', { name: side ? 'B · Contextual' : 'A · Persistent', exact: true })
const row = (page: Page, n: number, side = 0) => panel(page, side).getByRole('listitem').nth(n)
const main = (page: Page, n: number, side = 0) => row(page, n, side).getByRole('button').first()
const check = (page: Page, n: number, side = 0) => row(page, n, side).getByRole('checkbox')
const action = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const bar = (page: Page) => page.getByRole('group', { name: 'Selection actions' })
const all = (page: Page) => bar(page).getByRole('checkbox', { name: 'Select all loaded items' })
const count = (page: Page) => bar(page).getByRole('status')
const more = (page: Page) => action(page, 'More batch actions')
const reset = (page: Page) => action(page, 'Reset example')
const toast = (page: Page) => page.locator('[data-toast]')
const key = (page: Page) => page.keyboard.press('Escape')
async function fit(page: Page) {
  const overflow = await page
    .locator('article, article section, dl,dt,dd, article [role=group]')
    .evaluateAll(nodes =>
      nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.outerHTML.slice(0, 90)),
    )
  expect(overflow).toEqual([])
}

test.use({ viewport: { width: 1440, height: 1020 } })
test.beforeEach(async ({ page }) => {
  page.on('request', req => {
    if (req.method() !== 'GET' || req.url().includes('/api/')) throw new Error('Unexpected business request')
  })
  page.on('pageerror', e => {
    throw e
  })
  await page.goto('/workspace/lab/ui/?appearance=light#list')
  await expect(panel(page).getByRole('listitem')).toHaveCount(10)
  await page.evaluate(() => document.fonts.ready)
})

test('definition lists align labels and wrap values without losing copy, link or overflow controls', async ({
  page,
}) => {
  const basic = page.getByRole('region', { name: 'Basic information' })
  const source = page.getByRole('region', { name: 'Source information' })
  const narrow = page.getByRole('region', { name: 'Organization' })
  await expect(basic.getByRole('heading', { level: 3 })).toBeVisible()
  await expect(basic.getByRole('term')).toHaveCount(4)
  const metrics = await basic.locator('dl > div').evaluateAll(rows =>
    rows.map(r => {
      const [dt, dd] = Array.from(r.children, x => x.getBoundingClientRect())
      return [dt.width, dd.x - dt.right, dd.y - dt.y, r.clientHeight, getComputedStyle(r).borderBottomWidth]
    }),
  )
  expect(metrics).toEqual(Array(4).fill([96, 12, 0, 32, '0px']))
  const url = source.getByRole('link')
  const href = await url.textContent()
  expect(href).toMatch(/^https:\/\/example\.org\//)
  await expect(url).toHaveAttribute('href', href!)
  await expect(url).toHaveAttribute('rel', 'noreferrer')
  for (const field of [source.locator('dt').last(), narrow.locator('dt').first()]) {
    expect(
      await field.evaluate(
        el => el.nextElementSibling!.getBoundingClientRect().top - el.getBoundingClientRect().bottom,
      ),
    ).toBe(4)
  }
  await expect(narrow.getByRole('button', { name: /3/ })).toBeVisible()
  expect(
    await source.evaluate(
      el => el.getBoundingClientRect().top - el.previousElementSibling!.getBoundingClientRect().bottom,
    ),
  ).toBe(20)
  // Isolate both clipboard outcomes from the user's system clipboard.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (s: string) => {
          if (s.startsWith('https:')) throw Error('denied')
          document.body.dataset.copied = s
        },
      },
    })
  })
  const copy = action(page, 'Copy file name')
  await copy.press('Enter')
  await expect(page.locator('body')).toHaveAttribute('data-copied', 'Arctic Wolf — Winter Portrait.webp')
  await expect(toast(page)).toContainText('Copied')
  await expect(copy).toBeFocused()
  await action(page, 'Copy source URL').click()
  await expect(toast(page)).toContainText('Could not copy')
  for (const width of [1280, 960, 390, 330]) {
    await page.setViewportSize({ width, height: 900 })
    await fit(page)
    expect(await url.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(20)
  }
  expect(
    await basic
      .locator('dt')
      .first()
      .evaluate(
        el => el.getBoundingClientRect().left === el.nextElementSibling!.getBoundingClientRect().left,
      ),
  ).toBe(true)
  await page.getByRole('radio', { name: 'Preferences', exact: true }).click()
  const settings = page.getByRole('region', { name: 'Display', exact: true })
  await expect(settings).toContainText('Changes apply to this example only.')
  await expect(settings.getByRole('switch')).toHaveCount(2)
  const previews = settings.getByRole('switch').first()
  await previews.click()
  await expect(previews).not.toBeChecked()
  await action(page, 'Restore defaults').click()
  await expect(previews).toBeChecked()
  await expect(page.getByRole('region', { name: 'Quick actions' }).getByRole('button')).toHaveCount(2)
  await fit(page)
})

test('contextual selection reserves space and reveals on hover, keyboard focus and empty selection mode', async ({
  page,
}) => {
  const b = check(page, 0, 1)
  await expect(check(page, 0)).toHaveCSS('opacity', '1')
  await expect(b).toHaveCSS('opacity', '0')
  await expect(b).toHaveCSS('pointer-events', 'none')
  const geometry = () =>
    panel(page, 1)
      .locator('li,img,time,button,[role=checkbox],[class*="_title_"]')
      .evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().toJSON()))
  const before = await geometry()
  await main(page, 0, 1).hover()
  await expect(b).toHaveCSS('opacity', '1')
  expect(await geometry()).toEqual(before)
  await page.mouse.move(1, 1)
  await main(page, 0, 1).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(b).toBeFocused()
  await expect(b).toHaveCSS('opacity', '1')
  await b.press('Space')
  await expect(count(page)).toHaveText('1 selected')
  await expect(main(page, 0)).toHaveAttribute('aria-pressed', 'true')
  await expect(b).toBeFocused()
  await main(page, 0).press('Enter')
  await expect(count(page)).toHaveText('0 selected')
  await expect(toast(page)).toHaveCount(0)
  await expect(check(page, 8, 1)).toHaveCSS('opacity', '1')
  for (const name of ['Move', 'Tags', 'More batch actions']) await expect(action(page, name)).toBeDisabled()
  expect(await geometry()).toEqual(before)
  await action(page, 'Exit selection').press('Space')
  await expect(action(page, 'Select')).toBeFocused()
  await expect(b).toHaveCSS('opacity', '0')
  await action(page, 'Select').press('Enter')
  await expect(all(page)).toBeFocused()
  await expect(all(page)).toHaveAttribute('aria-checked', 'false')
  expect(await geometry()).toEqual(before)
  await key(page)
  await expect(action(page, 'Select')).toBeFocused()
})

test('resource modifiers preserve order, skip unavailable rows, append ranges and reset the anchor', async ({
  page,
}) => {
  await main(page, 8).click({ modifiers: ['Meta'] })
  await main(page, 1, 1).click({ modifiers: ['Control'] })
  await check(page, 4).click({ modifiers: ['Shift'] })
  await expect(count(page)).toHaveText('4 selected')
  for (const i of [1, 3, 4, 8]) await expect(check(page, i, 1)).toBeChecked()
  await expect(check(page, 2)).toBeDisabled()
  await expect(main(page, 2)).toBeDisabled()
  await main(page, 2).click({ force: true })
  await expect(check(page, 2)).not.toBeChecked()
  await main(page, 0).click({ modifiers: ['Shift'] })
  await expect(count(page)).toHaveText('5 selected')
  await main(page, 1).click({ modifiers: ['Control'] })
  await expect(count(page)).toHaveText('4 selected')
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('')
  await key(page)
  await expect(bar(page)).toHaveCount(0)
  await expect(main(page, 1)).toBeFocused()
  await main(page, 6).click({ modifiers: ['Shift'] })
  await expect(count(page)).toHaveText('1 selected')
  await expect(check(page, 6)).toBeChecked()
  await expect(toast(page)).toHaveCount(0)
})

test('all only covers loaded selectable rows and appending preserves the old selection and anchor-independent count', async ({
  page,
}) => {
  await action(page, 'Select').click()
  await all(page).click()
  await expect(count(page)).toHaveText('9 selected')
  await expect(all(page)).toHaveAttribute('aria-checked', 'true')
  await action(page, 'Load more').click()
  for (const i of [0, 1]) {
    await expect(panel(page, i).getByRole('listitem')).toHaveCount(15)
    await expect(panel(page, i).getByRole('checkbox', { checked: true })).toHaveCount(9)
    await expect(check(page, 10, i)).not.toBeChecked()
  }
  await expect(count(page)).toHaveText('9 selected')
  await expect(all(page)).toHaveAttribute('aria-checked', 'mixed')
  await all(page).click()
  await expect(count(page)).toHaveText('14 selected')
  await all(page).click()
  await expect(count(page)).toHaveText('0 selected')
  await all(page).press('Space')
  await more(page).click()
  await page.getByRole('menuitem', { name: 'Clear selection' }).click()
  await expect(all(page)).toBeFocused()
  await expect(count(page)).toHaveText('0 selected')
  await reset(page).click()
  await expect(bar(page)).toHaveCount(0)
  await expect(panel(page).getByRole('listitem')).toHaveCount(10)
  await expect(action(page, 'Load more')).toBeEnabled()
})

test('scoped select-all skips external controls, menu portals, dialog and editable tag text', async ({
  page,
}) => {
  const external = action(page, 'Portrait.png')
  await external.press('Control+a')
  await expect(bar(page)).toHaveCount(0)
  await action(page, 'Select').press('Control+a')
  await expect(all(page)).toBeFocused()
  await expect(count(page)).toHaveText('9 selected')
  await all(page).press('Space')
  await all(page).press('Control+a')
  await expect(count(page)).toHaveText('9 selected')
  await key(page)
  await expect(action(page, 'Select')).toBeFocused()
  await main(page, 3, 1).press('Control+a')
  await expect(count(page)).toHaveText('9 selected')
  await all(page).click()
  await main(page, 3).press('Meta+a')
  await expect(count(page)).toHaveText('9 selected')
  await all(page).click()
  await main(page, 4).click()
  await main(page, 3).click({ button: 'right' })
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Control+a')
  await key(page)
  await expect(main(page, 3)).toBeFocused()
  await expect(count(page)).toHaveText('1 selected')
  await row(page, 3).getByRole('button').last().press('Enter')
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await expect(count(page)).toHaveText('1 selected')
  await action(page, 'Tags').press('Enter')
  const input = page.getByRole('textbox', { name: 'Tag name' })
  await input.fill('Winter')
  await input.press('Control+a')
  expect(await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 6])
  await key(page)
  await expect(action(page, 'Tags')).toBeFocused()
  await expect(count(page)).toHaveText('1 selected')
  await more(page).press('Enter')
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toHaveAccessibleName('Delete 1 item?')
  await page.keyboard.press('Control+a')
  await key(page)
  await expect(more(page)).toBeFocused()
  await expect(count(page)).toHaveText('1 selected')
  await key(page)
  await expect(action(page, 'Select')).toBeFocused()
})

test('local batch actions, confirm deletion, invalid anchor, no selectable rows and reset', async ({
  page,
}) => {
  await check(page, 3).click()
  await main(page, 5, 1).click()
  await action(page, 'Move').click()
  await page.getByRole('menuitem', { name: 'Desktop' }).click()
  await expect(toast(page)).toContainText('Move · 2 items → Desktop')
  await action(page, 'Tags').click()
  await page.getByRole('textbox', { name: 'Tag name' }).fill('Forest')
  await action(page, 'Apply').click()
  await expect(toast(page)).toContainText('2 items · Forest')
  const remove = async (n: number) => {
    await more(page).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog).toHaveAccessibleName('Delete ' + n + ' items?')
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(count(page)).toHaveText('0 selected')
  }
  await remove(2)
  await expect(all(page)).toBeFocused()
  await expect(panel(page).getByRole('listitem')).toHaveCount(8)
  await expect(panel(page, 1)).not.toContainText('北境雪原与灰狼.webp')
  await main(page, 0).click({ modifiers: ['Shift'] })
  await expect(count(page)).toHaveText('1 selected')
  await all(page).click()
  await remove(7)
  await expect(all(page)).toBeDisabled()
  await expect(reset(page)).toBeFocused()
  await expect(action(page, 'Exit selection')).toBeEnabled()
  await expect(panel(page).getByRole('listitem')).toHaveCount(1)
  await action(page, 'Load more').click()
  await expect(all(page)).toBeEnabled()
  await all(page).click()
  await expect(count(page)).toHaveText('5 selected')
  await reset(page).click()
  await expect(panel(page, 1).getByRole('listitem')).toHaveCount(10)
})

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  test('explicit entry keeps both samples stable and allows new choices on a touch screen', async ({
    page,
  }) => {
    const top = () => row(page, 0).evaluate(el => el.getBoundingClientRect().top)
    const y = await top()
    await expect(check(page, 1, 1)).toHaveCSS('opacity', '0')
    await action(page, 'Select').tap()
    expect(await top()).toBe(y)
    await expect(check(page, 1, 1)).toHaveCSS('opacity', '1')
    await check(page, 1, 1).tap()
    await expect(check(page, 1)).toBeChecked()
    await main(page, 3, 1).tap()
    await expect(count(page)).toHaveText('2 selected')
    await expect(bar(page)).toBeInViewport()
    const height = await bar(page).evaluate(el => el.clientHeight)
    await page.setViewportSize({ width: 320, height: 740 })
    await fit(page)
    expect(await bar(page).evaluate(el => el.clientHeight)).toBe(height)
    await fit(page)
    await more(page).tap()
    await page.getByRole('menuitem', { name: 'Clear selection' }).tap()
    await expect(count(page)).toHaveText('0 selected')
    await action(page, 'Exit selection').tap()
    await expect(bar(page)).toHaveCount(0)
    await expect(toast(page)).toHaveCount(0)
  })
})
