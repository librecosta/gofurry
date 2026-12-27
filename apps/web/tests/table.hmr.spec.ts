import { test, expect, type Page, type Locator } from '@playwright/test'

async function open(page: Page, theme = 'light') {
  await page.goto('/workspace/lab/ui/?appearance=' + theme + '#table')
  await expect(page.locator('article h1')).toHaveText('Table')
  await page.evaluate(() => document.fonts.ready)
  await choose(page, 'Sort icons')
}
const tables = (page: Page) => page.locator('article table')
const first = (page: Page) => tables(page).first()
const viewport = (page: Page) => page.getByRole('region', { name: 'Files', exact: true }).first()
const choose = async (page: Page, name: string) => {
  await page.getByRole('radio', { name, exact: true }).click()
  await page.mouse.move(1, 1)
}
async function fits(page: Page) {
  const overflow = await page
    .locator('html,article,article > section,article [data-axis=horizontal]')
    .evaluateAll(els => els.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.tagName))
  expect(overflow).toEqual([])
}

const geometry = (table: Locator) =>
  table.evaluate(el => {
    const origin = el.getBoundingClientRect()
    return [...el.querySelectorAll('th,td')].map(cell => {
      const box = cell.getBoundingClientRect(),
        css = getComputedStyle(cell)
      return [
        cell.textContent,
        cell.querySelector('img')?.getAttribute('src'),
        cell.querySelector('button')?.getAttribute('aria-label'),
        box.left - origin.left,
        box.top - origin.top,
        box.width,
        box.height,
        css.textAlign,
        css.font,
        css.color,
        css.padding,
        css.borderTop,
        css.borderBottom,
        css.backgroundColor,
      ]
    })
  })
async function compare(page: Page) {
  const [a, b] = await Promise.all([0, 1].map(i => geometry(tables(page).nth(i))))
  expect(a).toEqual(b)
  const heads = page.locator('article thead')
  expect(await heads.first().evaluate(e => getComputedStyle(e).backgroundColor)).toBe(
    await heads.last().evaluate(e => getComputedStyle(e).backgroundColor),
  )
  for (const [index, visibility] of ['visible', 'hidden'].entries()) {
    const head = heads.nth(index)
    await expect(head.locator('th[aria-sort]')).toHaveCount(1)
    await expect(head.locator('th[aria-sort] button svg')).toHaveCSS('visibility', 'visible')
    await expect(head.locator('th:not([aria-sort]) button svg').first()).toHaveCSS('visibility', visibility)
  }
  await expect(heads.last()).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
}

test.use({ viewport: { width: 1440, height: 1120 } })
test.beforeEach(({ page }) => {
  page.on('pageerror', err => {
    throw err
  })
  page.on('request', req => {
    if (req.method() !== 'GET' || req.url().includes('/api/')) throw Error('Unexpected business request')
  })
})
test('native structure, captions, scope, column widths and density', async ({ page }) => {
  await open(page)
  await expect(page.locator('nav a[href="#table"]')).toHaveCount(1)
  const table = first(page)
  await expect(table).toHaveAccessibleName('Files')
  await expect(table.locator('caption')).toHaveCSS('clip-path', 'inset(50%)')
  await expect(table.locator('colgroup col')).toHaveCount(6)
  await expect(table.locator('thead th[scope=col]')).toHaveCount(6)
  await expect(table.locator('tbody th[scope=row]')).toHaveCount(9)
  await expect(table.locator('tbody tr')).toHaveCount(9)
  await expect(
    table.locator('tr[tabindex],th[tabindex],td[tabindex],tr[role],button button,a button,[role=checkbox]'),
  ).toHaveCount(0)
  await expect(page.getByRole('grid')).toHaveCount(0)
  await expect(viewport(page)).toHaveAttribute('tabindex', '-1')
  const header = table.locator('thead tr')
  const body = table.locator('tbody tr')
  for (const [name, h, r] of [
    ['MD', 36, 40],
    ['SM', 32, 32],
    ['LG', 40, 52],
  ] as const) {
    await choose(page, name)
    await expect(header).toHaveCSS('height', h + 'px')
    expect(await body.evaluateAll(rows => rows.map(row => row.clientHeight))).toEqual(Array(9).fill(r))
    await compare(page)
  }
  await expect(header.locator('th').first()).toHaveCSS('border-bottom-width', '1px')
  await expect(body.first().locator('td').first()).toHaveCSS('border-top-width', '0px')
  await expect(body.last().locator('td').first()).toHaveCSS('border-top-width', '1px')
  await expect(body.last().locator('td').first()).toHaveCSS('border-bottom-width', '0px')
  const widths = () => header.evaluate(tr => [...tr.children].map(el => el.getBoundingClientRect().width))
  const wide = await widths()
  expect(wide.slice(1)).toEqual([90, 136, 112, 156, 76])
  await page.setViewportSize({ width: 1280, height: 960 })
  const smaller = await widths()
  expect(smaller[0]).toBeLessThan(wide[0])
  expect(smaller.slice(1)).toEqual(wide.slice(1))
  await fitColumns(table)
})

async function fitColumns(table: Locator) {
  expect(
    await table.evaluate(el => {
      const columns = Array.from(el.querySelectorAll('thead th'))
      return Array.from(el.querySelectorAll('tbody tr,tfoot tr')).every(tr =>
        Array.from(tr.children).every((cell, i) => {
          const header = columns[i],
            a = header.getBoundingClientRect(),
            b = cell.getBoundingClientRect()
          return (
            a.left === b.left &&
            a.right === b.right &&
            getComputedStyle(header).textAlign === getComputedStyle(cell).textAlign &&
            cell.scrollWidth <= cell.clientWidth + 1
          )
        }),
      )
    }),
  ).toBe(true)
}

for (const theme of ['light', 'dark']) {
  test(theme + ' has matching sort icon variants on every sample and surface', async ({ page }) => {
    await open(page, theme)
    for (const scene of ['Files', 'Activity log', 'Storage']) {
      await choose(page, scene)
      await compare(page)
      await fitColumns(first(page))
      if (scene === 'Activity log') {
        await expect(first(page).locator('tbody tr')).toHaveCount(12)
        await expect(first(page).locator('tbody tr').last()).toHaveCSS('height', '32px')
        await expect(first(page)).toContainText('Processing')
        await expect(first(page)).toContainText('Failed')
      }
    }
    await choose(page, 'Files')
    for (const surface of ['Card', 'Secondary', 'Narrow']) {
      await choose(page, surface)
      await compare(page)
      await fitColumns(first(page))
      await fits(page)
      if (surface === 'Card')
        await expect(page.locator('article [data-surface=subtle][data-padding=none] table')).toHaveCount(2)
      if (surface === 'Secondary')
        await expect(page.locator('article [data-surface=surface] table')).toHaveCount(2)
    }
  })
}

test('empty body, natural layout, native attributes, colSpan, wrapping and unbroken data', async ({
  page,
}) => {
  await open(page)
  const fixture = await page.evaluateHandle(async () => {
    const path = '/workspace/tests/table.tsx'
    const module = (await import(path)) as typeof import('../../workspace/tests/table')
    return module.mount()
  })
  const empty = page.getByRole('table', { name: 'Empty' })
  await expect(empty.locator('caption')).toBeVisible()
  await expect(empty.getByRole('row')).toHaveCount(0)
  const table = page.locator('table#report')
  await expect(table.getByRole('columnheader')).toHaveAttribute('colspan', '2')
  await expect(table.locator('tfoot td')).toHaveAttribute('colspan', '2')
  await expect(table.getByRole('rowheader')).toHaveCSS('vertical-align', 'top')
  expect(await table.locator('tbody tr').evaluate(e => e.clientHeight)).toBeGreaterThan(40)
  await expect(table).toHaveCSS('width', '240px')
  const unbroken = page.getByRole('table', { name: 'Unbroken' })
  await expect(unbroken.locator('td').first()).toHaveCSS('white-space', 'nowrap')
  expect(await unbroken.evaluate(el => el.clientWidth)).toBeGreaterThan(240)
  await fixture.evaluate(stop => stop())
})

test('read-only row tracking and tooltip only for clipped names', async ({ page }) => {
  await open(page, 'dark')
  const table = first(page),
    rows = table.locator('tbody tr')
  const short = rows.first(),
    long = rows.nth(5).getByRole('rowheader')
  const before = await geometry(table)
  await short.getByText('Arctic Wolf — Winter Portrait.webp').hover()
  await expect(short).toHaveCSS('cursor', 'auto')
  expect(await short.evaluate(el => getComputedStyle(el).backgroundColor)).not.toEqual(
    await rows.last().evaluate(el => getComputedStyle(el).backgroundColor),
  )
  expect(await geometry(table)).toEqual(before)
  await page.waitForTimeout(600)
  const hint = page.getByRole('tooltip')
  await expect(hint).toHaveCount(0)
  await short.locator('td').nth(1).click()
  await expect(page.locator('[data-toast], [role=menu]')).toHaveCount(0)
  const text = long.locator('span')
  const name = await text.innerText()
  await expect(long).toHaveAccessibleName(name)
  await expect(text).toHaveCSS('text-overflow', 'ellipsis')
  expect(await text.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true)
  await text.hover()
  await expect(hint).toHaveText(name)
  await page.keyboard.press('Escape')
  await expect(hint).toHaveCount(0)
  expect(await geometry(table)).toEqual(before)
})

test('storage percentages, Neutral meters and footer preserve numeric edges', async ({ page }) => {
  await open(page)
  await choose(page, 'Storage')
  const table = first(page)
  await expect(table.locator('caption')).toHaveText('Storage breakdown of sample files')
  await expect(table.locator('caption')).toHaveCSS('clip-path', 'none')
  await expect(table.locator('tfoot th')).toHaveText('Total')
  await expect(table.locator('tfoot td')).toHaveText(['2,386', '4 GB', '100%', ''])
  await expect(table.locator('tfoot th')).toHaveCSS('border-top-width', '1px')
  await expect(table.locator('thead th').nth(1)).toHaveCSS('text-align', 'end')
  const meters = table.getByRole('meter')
  for (const [i, percent] of [46, 27, 15, 8, 4].entries()) {
    const meter = meters.nth(i)
    await expect(meter).toHaveAttribute('data-tone', 'normal')
    await expect(meter).toHaveAttribute('aria-valuetext', percent + '%')
    expect(
      await meter.evaluate(
        el => Number(el.getAttribute('aria-valuenow')) / Number(el.getAttribute('aria-valuemax')),
      ),
    ).toBeCloseTo(percent / 100)
    expect(
      await meter.evaluate(
        el => el.firstElementChild!.getBoundingClientRect().width / el.getBoundingClientRect().width,
      ),
    ).toBeCloseTo(percent / 100)
  }
  for (const n of [2, 3, 4]) {
    const cells = table.locator('tr > :nth-child(' + n + ')')
    const ends = await cells.evaluateAll(els =>
      els.map(el => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return range.getBoundingClientRect().right
      }),
    )
    expect(Math.max(...ends) - Math.min(...ends)).toBeLessThan(1)
    await expect(cells.last()).toHaveCSS('font-variant-numeric', 'tabular-nums')
  }
})

test('details keep real links, avatars, long URLs and independent tag popovers', async ({ page }) => {
  await open(page)
  await choose(page, 'Details')
  await choose(page, 'Narrow')
  const table = first(page)
  const author = table.getByRole('link').nth(1)
  await expect(author).toHaveAccessibleName('青岚 · Aozora — Field Notes from Hokkaido')
  await expect(author).toHaveAttribute('href', '#avatar')
  await expect(table.locator('tbody img').first()).toHaveCSS('width', '32px')
  const url = table.getByText(/^https:\/\/example\.org/)
  expect(await url.evaluate(el => el.clientHeight > 52 && el.scrollWidth <= el.clientWidth)).toBe(true)
  const more = table.locator('tbody button').first()
  await more.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('Arctic Wolf')
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()
  await author.press('Enter')
  await expect(page).toHaveURL(/#avatar$/)
})

test('keyboard scrolls only the table, reaches the centered action and returns from its portal', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await choose(page, 'Narrow')
  const port = viewport(page),
    table = first(page)
  await expect(port).toHaveAttribute('tabindex', '0')
  await port.press('ArrowRight')
  await expect.poll(() => port.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
  await expect(port).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('Tab')
  const trigger = table.getByRole('button').first()
  await expect(trigger).toBeFocused()
  await expect(trigger).toBeInViewport({ ratio: 1 })
  await port.evaluate(el => (el.scrollLeft = el.scrollWidth))
  await fitColumns(table)
  const before = await geometry(table)
  const last = table.getByRole('button').last()
  await expect(last).toHaveAccessibleName('More actions for Tundra.jpg')
  expect(
    await last.evaluate(el => {
      const a = el.getBoundingClientRect(),
        b = el.closest('td')!.getBoundingClientRect()
      return Math.abs(a.x + a.width / 2 - b.x - b.width / 2)
    }),
  ).toBeLessThan(1)
  await last.press('Enter')
  const menu = page.getByRole('menu')
  await expect(menu).toBeInViewport({ ratio: 1 })
  await expect(port.getByRole('menu')).toHaveCount(0)
  expect(await geometry(table)).toEqual(before)
  await page.keyboard.press('Escape')
  await expect(last).toBeFocused()
  await last.click()
  await menu.getByRole('menuitem', { name: 'View details' }).click()
  await expect(page.locator('[data-toast]')).toHaveText('Demo · View details · Tundra.jpg')
  await expect(last).toBeFocused()
  expect(await geometry(table)).toEqual(before)
  await fits(page)
})

test('the last column stays accessible at narrow widths, zoom and different densities', async ({ page }) => {
  await open(page, 'dark')
  for (const width of [1440, 1280, 960, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const port = viewport(page)
    expect(await port.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(width < 1280)
    await port.evaluate(el => (el.scrollLeft = el.scrollWidth))
    await expect(first(page).locator('tbody button').first()).toBeInViewport({ ratio: 1 })
    await fitColumns(first(page))
    await fits(page)
  }
  await page.setViewportSize({ width: 960, height: 900 })
  await page.locator('article').evaluate(el => (el.style.zoom = '2'))
  await choose(page, 'LG')
  await viewport(page).evaluate(el => (el.scrollLeft = el.scrollWidth))
  await expect(first(page).locator('tbody button').first()).toBeInViewport({ ratio: 1 })
  await fits(page)
})

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  test('touch targets and uncut menu at the right edge of a card', async ({ page }) => {
    await open(page)
    await choose(page, 'Card')
    const table = first(page)
    const heights = await table.locator('tbody tr').evaluateAll(els => els.map(e => e.clientHeight))
    expect(new Set(heights).size).toBe(1)
    expect(heights[0]).toBeGreaterThanOrEqual(40)
    await viewport(page).evaluate(el => (el.scrollLeft = el.scrollWidth))
    const more = table.locator('tbody button').first()
    await expect(more).toHaveCSS('opacity', '1')
    await more.tap()
    await expect(page.getByRole('menu')).toBeInViewport({ ratio: 1 })
    await page.getByRole('menuitem', { name: 'Move to' }).tap()
    await expect(page.locator('[data-toast]')).toContainText('Move to · Arctic Wolf')
    await fits(page)
  })
})
