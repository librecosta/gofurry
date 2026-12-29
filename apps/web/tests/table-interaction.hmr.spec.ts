import { test, expect, type Page } from '@playwright/test'

const table = (page: Page) => page.locator('article table').first()
const viewport = (page: Page) => page.locator('article [data-axis=both] > [role=region]')
const rows = (page: Page) => table(page).locator('tbody tr')
const header = (page: Page) => table(page).locator('thead')
const picker = (page: Page) => header(page).getByRole('checkbox')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const mode = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).click()
const action = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true }).click()
const bar = (page: Page) => page.getByRole('group', { name: 'Selection actions' })
const names = (page: Page) => rows(page).locator('th').allTextContents()
async function simulate(page: Page, name: string) {
  await button(page, 'Simulate').click()
  await action(page, name)
}

test.use({ viewport: { width: 1440, height: 960 } })
test.beforeEach(async ({ page }) => {
  page.on('pageerror', err => {
    throw err
  })
  page.on('request', req => {
    if (req.method() !== 'GET' || req.url().includes('/api/')) throw Error('Unexpected business request')
  })
  await page.goto('/workspace/lab/ui/?appearance=light#table')
  await expect(rows(page)).toHaveCount(15)
  await page.evaluate(() => document.fonts.ready)
})

test('controlled sort directions, numeric sizes, timestamps, keyboard and persistent icons', async ({
  page,
}) => {
  await mode(page, 'Examples')
  const heads = header(page)
  const triggers = heads.locator('button')
  const unsorted = triggers.first()
  const widths = () => header(page).evaluate(el => Array.from(el.querySelectorAll('th'), c => c.offsetWidth))
  const before = await widths()
  await expect(unsorted.locator('svg')).toBeVisible()
  await unsorted.hover()
  await expect(unsorted.locator('svg')).toBeVisible()
  await page.mouse.move(0, 0)
  await triggers.nth(1).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(unsorted.locator('svg')).toBeVisible()
  const initial = await names(page)
  await page.keyboard.press('Enter')
  await expect(unsorted).toBeFocused()
  expect(await names(page)).toEqual([...initial].sort(new Intl.Collator('en', { numeric: true }).compare))
  await expect(heads.locator('[aria-sort=ascending]')).toHaveText('Name')
  await expect(heads.locator('[aria-sort]')).toHaveCount(1)
  await expect(unsorted).toHaveAccessibleName('Name · Sort descending')
  await unsorted.press('Space')
  await expect(heads.locator('[aria-sort=descending]')).toHaveText('Name')
  await triggers.nth(1).click()
  await expect(rows(page).first()).toContainText('122.6 MB')
  await expect(rows(page).last()).toContainText(/824 kB/i)
  await triggers.last().click()
  expect(await names(page)).toEqual(initial)
  await triggers.last().click()
  expect(await names(page)).toEqual(initial.reverse())
  expect(await widths()).toEqual(before)
  await mode(page, 'Storage')
  await header(page).locator('button').nth(1).click()
  await expect(rows(page).first()).toContainText('GIF')
  await mode(page, 'Activity log')
  await header(page).locator('button').first().click()
  await expect(rows(page).first()).toContainText('10:21:54')
})

test('range selection follows sorted IDs, preserves anchor and skips read-only files', async ({ page }) => {
  const files = rows(page)
  const checks = files.getByRole('checkbox')
  const open = files.locator('th button')
  const initialY = (await table(page).boundingBox())!.y
  await expect(checks.nth(2)).toBeDisabled()
  await open.first().click()
  await expect(page.locator('[data-toast]')).toContainText('Opened')
  await expect(bar(page)).toHaveCount(0)
  await checks.first().click()
  await expect(picker(page)).toHaveAttribute('aria-checked', 'mixed')
  expect((await table(page).boundingBox())!.y).toBe(initialY)
  await open.nth(3).click({ modifiers: ['Shift'] })
  await expect(bar(page)).toContainText('3 selected')
  await checks.first().click()
  await open.last().click({ modifiers: ['Control'] })
  await open.last().click({ modifiers: ['Meta'] })
  await open.nth(3).click()
  await expect(bar(page)).toContainText('1 selected')
  await open.nth(3).click()
  await header(page).locator('button').last().click()
  await expect(checks.nth(11)).toBeChecked()
  await mode(page, 'LG')
  await expect(header(page).locator('th[aria-sort]')).toHaveAttribute('aria-sort', 'ascending')
  await checks.nth(9).click({ modifiers: ['Shift'] })
  await expect(bar(page)).toContainText('4 selected')
  await expect(files.locator('[aria-selected]')).toHaveCount(0)
  await picker(page).click()
  await expect(bar(page)).toContainText('14 selected')
  await bar(page).getByRole('checkbox').click()
  await expect(bar(page)).toContainText('0 selected')
  await expect(button(page, 'Move')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Select')).toBeFocused()
})

test('a menu, dialog and tag editor own their Escape before selection', async ({ page }) => {
  await rows(page).first().locator('th button').press('Control+a')
  await expect(bar(page)).toContainText('14 selected')
  const menu = rows(page)
    .first()
    .getByRole('button', { name: /More actions/ })
  await menu.click()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await button(page, 'Tags').click()
  await page.getByRole('textbox').fill('Portrait')
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'More batch actions').click()
  await action(page, 'Delete')
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(bar(page)).toContainText('14 selected')
  await page.keyboard.press('Escape')
  await expect(bar(page)).toHaveCount(0)
})

test('pagination resets only page selection and changing capacity returns to page one', async ({ page }) => {
  await picker(page).click()
  await button(page, 'Page 2').click()
  await expect(bar(page)).toHaveCount(0)
  await expect(picker(page)).not.toBeChecked()
  await expect(rows(page).first()).toContainText('Studio')
  await picker(page).click()
  await page.getByRole('combobox', { name: 'Items per page' }).click()
  await page.getByRole('option', { name: '30 per page' }).click()
  await expect(button(page, 'Page 1')).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('article')).toContainText('1–30 of 45')
  await expect(rows(page)).toHaveCount(30)
  await expect(bar(page)).toHaveCount(0)
  await expect(button(page, 'Load more')).toHaveCount(0)
})

test('append, failure and retry keep the loaded selection and equal-key order', async ({ page }) => {
  await mode(page, 'Load more')
  await expect(button(page, 'Page 1')).toHaveCount(0)
  await picker(page).click()
  await button(page, 'Load more').click()
  await expect(rows(page)).toHaveCount(30)
  await expect(picker(page)).toHaveAttribute('aria-checked', 'mixed')
  await expect(bar(page)).toContainText('14 selected')
  await simulate(page, 'Append error')
  await expect(button(page, 'Retry')).toBeVisible()
  await expect(rows(page)).toHaveCount(30)
  await button(page, 'Retry').click()
  await expect(rows(page)).toHaveCount(45)
  await expect(page.getByText('All items shown', { exact: true })).toBeVisible()
  await header(page).locator('button').nth(1).click()
  const firstThree = (await names(page)).slice(0, 3)
  expect(firstThree[0]).not.toContain('Studio')
  expect(firstThree[1]).toContain('Studio')
  expect(firstThree[2]).toContain('Original')
  await expect(table(page).locator('tbody tr[data-selected]')).toHaveCount(14)
  await picker(page).click()
  await expect(bar(page)).toContainText('42 selected')
  await mode(page, 'Pages')
  await expect(bar(page)).toHaveCount(0)
})

test('loading, errors, retries, empty and retained rows on refresh failure', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const files = rows(page)
  await picker(page).click()
  await simulate(page, 'Initial load')
  await expect(bar(page)).toHaveCount(0)
  await expect(table(page)).toHaveAttribute('aria-busy', 'true')
  await expect(files.first().locator('[data-shape]').first()).toHaveCSS('animation-name', 'none')
  await expect(header(page).locator('button').first()).toBeDisabled()
  await expect(files).toHaveCount(15)
  await simulate(page, 'Refresh error')
  await expect(page.getByText('Refreshing', { exact: true })).toBeAttached()
  await expect(files).toHaveCount(15)
  await expect(files.first().getByRole('button').last()).toBeDisabled()
  await expect(page.getByText(/Refresh failed/)).toBeVisible()
  await button(page, 'Retry').click()
  await expect(table(page)).toHaveAttribute('aria-busy', 'false')
  await expect(files).toHaveCount(15)
  await simulate(page, 'Empty folder')
  await expect(files.locator('td[colspan="8"]')).toContainText('This folder is empty')
  await simulate(page, 'No results')
  await button(page, 'Clear filters').click()
  await expect(files).toHaveCount(15)
  await simulate(page, 'Initial error')
  await expect(files).toContainText('Could not load files')
  await button(page, 'Retry').press('Enter')
  await expect(button(page, 'Retry')).toHaveAttribute('aria-busy', 'true')
  await expect(files).toHaveCount(15)
  await expect(button(page, 'Select')).toBeFocused()
})

async function scroll(page: Page, x: number, y: number) {
  await viewport(page).evaluate((el, [left, top]) => el.scrollTo(left, top), [x, y])
  await expect(viewport(page)).toHaveAttribute('data-overflow-x-start', '')
}
async function pinned(page: Page) {
  return viewport(page).evaluate(v => {
    const box = v.getBoundingClientRect()
    const cells = Array.from(v.querySelectorAll('thead th'))
    return cells.map(el => {
      const b = el.getBoundingClientRect()
      return [
        b.left - box.left,
        b.right - box.left,
        b.top - box.top,
        getComputedStyle(el).position,
        getComputedStyle(el, '::after').content,
      ]
    })
  })
}

for (const theme of ['light', 'dark']) {
  test(theme + ' sticky intersections, edge lines, selection fills and overlays', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 900 })
    if (theme === 'dark') await page.goto('/workspace/lab/ui/?appearance=dark#table')
    await mode(page, 'Card')
    const port = viewport(page)
    await expect(port).toHaveAttribute('data-overflow-x-end', '')
    const width = await port.evaluate(v => v.clientWidth)
    const before = await pinned(page)
    expect(before[1][4]).toBe('none')
    expect(before[7][4]).toBe('""')
    await rows(page).nth(5).getByRole('checkbox').click()
    await scroll(page, 125, 128)
    const middle = await pinned(page)
    expect(middle[0]).toEqual([0, 40, 0, 'sticky', 'none'])
    expect(middle[1]).toEqual([40, 258, 0, 'sticky', '""'])
    expect(middle[7]).toEqual([width - 76, width, 0, 'sticky', '""'])
    expect(middle[3][0]).toBe(Number(before[3][0]) - 125)
    const selected = rows(page).nth(5)
    const mark = () =>
      selected.evaluate(row => {
        const ink = getComputedStyle(row).backgroundColor
        const th = row.closest('table')!.querySelector('thead th')!
        const head = getComputedStyle(th).backgroundColor
        const cells = Array.from(row.querySelectorAll('[data-sticky]'))
        return {
          ink,
          head,
          continuous: cells.every(c => getComputedStyle(c).backgroundColor === ink),
          uncovered: [th, ...cells].every(c => {
            const b = c.getBoundingClientRect()
            return c.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
          }),
        }
      })
    await page.mouse.move(0, 0)
    const idle = await mark()
    expect(idle.continuous && idle.uncovered).toBe(true)
    expect(idle.head).not.toContain('rgba(')
    await selected.locator('th').hover()
    const over = await mark()
    expect(over.continuous && over.uncovered).toBe(true)
    expect(over.ink).not.toEqual(idle.ink)
    const more = selected.locator('td:last-child button')
    await more.click()
    await expect(page.getByRole('menu')).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Escape')
    await expect(more).toBeFocused()
    await expect(bar(page)).toContainText('1 selected')
    await port.evaluate(v => (v.scrollLeft = v.scrollWidth))
    await expect(port).not.toHaveAttribute('data-overflow-x-end', '')
    expect((await pinned(page))[7][4]).toBe('none')
    // Locator.click auto-scrolls to the static cell position. Hit the painted sticky controls in place.
    const point = await picker(page).boundingBox()
    await page.mouse.click(point!.x + point!.width / 2, point!.y + point!.height / 2)
    await expect(bar(page)).toContainText('14 selected')
    const sort = await header(page).locator('button').first().boundingBox()
    await page.mouse.click(sort!.x + sort!.width / 2, sort!.y + sort!.height / 2)
    await expect(header(page).locator('[aria-sort]')).toHaveText('Name')
    expect(await port.evaluate(v => v.scrollTop)).toBe(128)
  })
}

test('container queries release pins and keep real keyboard targets exposed', async ({ page }) => {
  await mode(page, 'Narrow')
  const port = viewport(page)
  for (const width of [640, 480, 320, 280]) {
    if (width !== 640) {
      await page.getByRole('combobox', { name: 'Container width' }).click()
      await page.getByRole('option', { name: width + ' px' }).click()
    }
    await scroll(page, 225, 120)
    const cells = await pinned(page)
    expect(cells[1][3]).toEqual(width >= 600 ? 'sticky' : 'static')
    expect(cells[0][3]).toEqual(width >= 320 ? 'sticky' : 'static')
    expect(cells[7][3]).toEqual(width >= 320 ? 'sticky' : 'static')
    expect(await port.evaluate(v => v.clientWidth)).toBe(width)
    await port.focus()
    for (let n = 0; n < 7; n++) {
      await page.keyboard.press('Tab')
      const exposed = await port.evaluate(v => {
        const el = document.activeElement!
        const b = el.getBoundingClientRect()
        return (
          v.contains(el) &&
          [b.left + 2, b.right - 2].every(x => el.contains(document.elementFromPoint(x, b.y + 8)))
        )
      })
      expect(exposed, 'focus ' + n + ' at ' + width).toBe(true)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await simulate(page, 'Initial error')
  await scroll(page, 395, 0)
  await expect(button(page, 'Retry')).toBeInViewport({ ratio: 1 })
})

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('coarse input exposes persistent sort hints, selection, horizontal scrolling and row menus', async ({
    page,
  }) => {
    await mode(page, 'Examples')
    await expect(page.locator('article thead').last().locator('button svg').first()).toBeVisible()
    await mode(page, 'Resources')
    const cells = await pinned(page)
    expect(cells[1][1]).toEqual(cells[7][0])
    await rows(page).first().getByRole('checkbox').tap()
    await expect(bar(page)).toContainText('1 selected')
    await scroll(page, 256, 40)
    await rows(page).nth(2).locator('td:last-child button').tap()
    await expect(page.getByRole('menu')).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
})
