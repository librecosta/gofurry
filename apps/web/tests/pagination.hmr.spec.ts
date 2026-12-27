import { expect, test, type Locator, type Page } from '@playwright/test'

const nav = (p: Page, name: string) => p.getByRole('navigation', { name, exact: true })
const btn = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true })
const current = (region: Locator) => region.locator('[aria-current="page"]')
const back = (region: Locator) => btn(region, 'Previous page')
const forward = (region: Locator) => btn(region, 'Next page')
const go = (region: Locator, n: number) => btn(region, 'Page ' + n)
const numbers = (region: Locator) => region.getByRole('button', { name: /^Page \d+$/ })
const append = (p: Page) =>
  p.locator('article section').filter({ has: p.getByRole('heading', { name: 'Load more' }) })
const box = async (el: Locator) => (await el.boundingBox())!
const a = (p: Page) => nav(p, 'A · Neutral Solid')
const b = (p: Page) => nav(p, 'B · Brand Soft')

async function open(p: Page, theme = 'light') {
  await p.goto('/workspace/lab/ui/?appearance=' + theme + '#pagination')
  await expect(a(p)).toBeVisible()
  await p.evaluate(() => document.fonts.ready)
}

async function mount(p: Page) {
  return p.evaluateHandle(async () => {
    const path = '/workspace/tests/pagination.tsx'
    return (await import(path)).mount() as () => void
  })
}

async function noOverflow(p: Page) {
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  const clipped = await p
    .locator('article nav, article section, article nav button > span')
    .evaluateAll(els =>
      els.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.outerHTML.slice(0, 120)),
    )
  expect(clipped).toEqual([])
  // Coarse pointers extend the IconButton hit box into its reserved margins.
  const outside = await p.locator('article nav button').evaluateAll(buttons =>
    buttons.some(button => {
      const nav = button.closest('nav')!.getBoundingClientRect()
      const rect = button.getBoundingClientRect()
      const margin = parseFloat(getComputedStyle(button).marginInlineStart)
      const content = button.firstElementChild!.getBoundingClientRect()
      return (
        rect.left - margin < nav.left - 1 ||
        rect.right + margin > nav.right + 1 ||
        content.width > rect.width ||
        content.height > rect.height
      )
    }),
  )
  expect(outside).toBe(false)
}

test.describe('Workspace UI Gallery Pagination', () => {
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
      theme + ' keeps both treatments synchronized with identical slot geometry, focus and hover',
      async ({ page: p }) => {
        await open(p, theme)
        const first = a(p),
          second = b(p)
        const geometry = (root: Locator) =>
          root.evaluate(el => {
            const left = el.getBoundingClientRect().left
            return [...el.children]
              .filter(child => child.getBoundingClientRect().height > 0)
              .map(child => {
                const rect = child.getBoundingClientRect()
                const style = getComputedStyle(child)
                return [
                  child.textContent,
                  rect.left - left,
                  rect.width,
                  rect.height,
                  style.font,
                  style.borderRadius,
                ]
              })
          })
        expect(await geometry(first)).toEqual(await geometry(second))
        await expect(current(first)).toHaveCSS(
          'background-color',
          theme === 'light' ? 'rgb(41, 43, 48)' : 'rgb(218, 220, 224)',
        )
        await expect(current(second)).toHaveCSS(
          'background-color',
          theme === 'light' ? 'rgb(255, 243, 233)' : 'rgb(57, 47, 40)',
        )
        await expect(numbers(first)).toHaveText(['1', '4', '5', '6', '20'])
        await expect(first.getByText('…', { exact: true })).toHaveCount(2)
        await expect(first.locator('span[aria-hidden=true]').filter({ hasText: '…' })).toHaveCount(2)
        await expect(first.locator('button button')).toHaveCount(0)
        const next = go(first, 6)
        const bounds = await box(next)
        expect(bounds.height).toBe(32)
        expect(bounds.width).toBe(32)
        expect(bounds.x - (await box(current(first))).x).toBe(36)
        await next.hover()
        await expect(next).toHaveCSS(
          'background-color',
          theme === 'light' ? 'rgb(240, 241, 243)' : 'rgb(48, 50, 55)',
        )
        expect(await box(next)).toEqual(bounds)
        await next.click()
        await expect(current(second)).toHaveText('6')
        const edge = await box(forward(first))
        await go(second, 20).press('Enter')
        await expect(go(second, 20)).toBeFocused()
        await expect(current(first)).toHaveText('20')
        await expect(forward(first)).toBeDisabled()
        expect(await box(forward(first))).toEqual(edge)
        await back(first).press('Space')
        await expect(current(second)).toHaveText('19')
        await forward(first).press('Enter')
        await expect(current(first)).toBeFocused()
        await expect(current(first)).toHaveCSS('outline-style', 'solid')
        await p.keyboard.press('Shift+Tab')
        await expect(go(first, 19)).toBeFocused()
        await go(first, 1).focus()
        await p.keyboard.press('Tab')
        await expect(go(first, 16)).toBeFocused()
        await go(first, 1).press('Space')
        await expect(back(first)).toBeDisabled()
        await expect(current(second)).toHaveText('1')
        expect(await geometry(first)).toEqual(await geometry(second))
        await noOverflow(p)
      },
    )
  }

  test('bounded pages, same page, disabled, empty, externally reduced counts and no render callbacks', async ({
    page: p,
  }) => {
    await open(p)
    const cleanup = await mount(p)
    const region = nav(p, 'Pagination')
    const log = p.locator('[data-workspace-design] > output')
    await expect(current(region)).toHaveText('500')
    await current(region).click()
    await expect(log).toHaveText('')
    await forward(region).click()
    await expect(log).toHaveText('501')
    await btn(p, 'Lock').click()
    await expect(region.getByRole('button').first()).toBeDisabled()
    await expect(region.locator('button:enabled')).toHaveCount(0)
    await forward(region).click({ force: true })
    await expect(log).toHaveText('501')
    await btn(p, 'Lock').click()
    await btn(p, 'Filter').click()
    await expect(current(region)).toHaveText('7')
    await expect(forward(region)).toBeDisabled()
    await expect(log).toHaveText('501')
    await back(region).click()
    await expect(log).toHaveText('501,6')
    await btn(p, 'Single').click()
    await expect(numbers(region)).toHaveText(['1'])
    await expect(back(region)).toBeDisabled()
    await expect(forward(region)).toBeDisabled()
    await btn(p, 'Empty').click()
    await expect(region).toHaveCount(0)
    await expect(nav(p, 'Range')).toHaveCount(0)
    await expect(p.getByText('0 items', { exact: true })).toBeVisible()
    await btn(p, 'Huge').click()
    await expect(current(region)).toHaveText('6 / 9007199254740991')
    await expect(log).toHaveText('501,6')
    await cleanup.evaluate(stop => stop())
  })

  test('resizes the same container from seven to five slots to compact and back', async ({ page: p }) => {
    await open(p)
    const cleanup = await mount(p)
    const region = nav(p, 'Pagination')
    const resize = async (width: number) =>
      region.evaluate((nav, w) => {
        nav.parentElement!.style.width = w + 'px'
      }, width)
    await expect(numbers(region)).toHaveText(['1', '499', '500', '501', '1000'])
    await current(region).focus()
    await resize(350)
    await expect(numbers(region)).toHaveText(['1', '500', '1000'])
    await expect(current(region)).toBeFocused()
    await resize(220)
    await expect(region).toHaveAttribute('data-variant', 'compact')
    await expect(current(region)).toHaveAccessibleName('Page 500 of 1000')
    await expect(back(region)).toBeFocused()
    await forward(region).press('Enter')
    await expect(current(region)).toHaveText('501 / 1000')
    expect(await region.evaluate(n => n.scrollWidth - n.clientWidth)).toBe(0)
    await resize(510)
    await expect(numbers(region)).toHaveText(['1', '500', '501', '502', '1000'])
    await expect(forward(region)).toBeFocused()
    await cleanup.evaluate(stop => stop())
  })

  test('short lists, four digits, compact width stability, reduced motion and forced colors', async ({
    page: p,
  }) => {
    await open(p)
    const short = nav(p, 'Short list')
    await expect(numbers(short)).toHaveText(['1', '2', '3', '4', '5', '6', '7'])
    await expect(back(short)).toBeDisabled()
    await expect(current(short)).toHaveCSS('height', '28px')
    await expect(current(short)).toHaveCSS('width', '28px')
    await expect(forward(nav(p, 'Last page example'))).toBeDisabled()
    const large = nav(p, 'Long list')
    const edge = await box(forward(large))
    await go(large, 1).click()
    await expect(current(large)).toHaveText('1')
    expect(await box(forward(large))).toEqual(edge)
    await go(large, 4096).click()
    await expect(current(large)).toHaveText('4096')
    await noOverflow(p)
    const compact = nav(p, 'Compact pages')
    await expect(compact.getByRole('button')).toHaveCount(2)
    await expect(compact.locator('input')).toHaveCount(0)
    const next = await box(forward(compact))
    for (let i = 0; i < 5; i++) await forward(compact).press('Space')
    await expect(current(compact)).toHaveText('10 / 20')
    expect(await box(forward(compact))).toEqual(next)
    await expect(nav(p, 'Disabled pages').locator('button:enabled')).toHaveCount(0)
    await p.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    await expect(current(short)).toHaveCSS('forced-color-adjust', 'none')
    await expect(current(short)).toHaveCSS('transition-duration', /^0s(, 0s)*$/)
  })

  test('bar ranges, synchronized per-page select, final partial page and localized labels', async ({
    page: p,
  }) => {
    await open(p)
    const bar = nav(p, 'Pages with range')
    const size = p.getByRole('combobox', { name: 'Items per page' })
    await expect(p.getByText('21–40 of 1,248 items', { exact: true })).toBeVisible()
    await expect(size).toHaveText('20 per page', { useInnerText: true })
    const field = await box(size),
      left = await box(back(bar))
    expect(field.y).toBe(left.y)
    expect(field.height).toBe(left.height)
    expect(left.x - field.x - field.width).toBe(16)
    await go(bar, 63).click()
    await expect(p.getByText('1,241–1,248 of 1,248 items', { exact: true })).toBeVisible()
    await expect(current(nav(p, 'Compact bar'))).toHaveText('63 / 63')
    for (const [amount, pages] of [
      [50, 25],
      [100, 13],
    ]) {
      await size.click()
      await p.getByRole('option', { name: amount + ' per page', exact: true }).click()
      await expect(current(bar)).toHaveText('1')
      await expect(current(nav(p, 'Total pages'))).toHaveText('1')
      await expect(current(nav(p, 'Compact bar'))).toHaveText('1 / ' + pages)
      await go(bar, pages).click()
      await expect(p.getByText('1,201–1,248 of 1,248 items', { exact: true })).toBeVisible()
    }
    await btn(p, '简体中文').click()
    const cn = nav(p, '范围分页')
    await expect(btn(cn, '上一页')).toBeEnabled()
    await expect(btn(cn, '下一页')).toBeDisabled()
    await expect(current(cn)).toHaveAccessibleName('第 13 页')
    await expect(p.getByText('第 1,201–1,248 项，共 1,248 项', { exact: true })).toBeVisible()
    await expect(p.getByRole('combobox', { name: '每页数量' })).toHaveText('每页 100 项', {
      useInnerText: true,
    })
  })
  test('append keeps rows, announces progress and errors, retries once and focuses completion', async ({
    page: p,
  }) => {
    await open(p)
    const root = append(p)
    const existing = root.getByRole('listitem')
    const status = root.getByRole('status')
    const start = btn(root, 'Load more')
    const fail = p.getByRole('checkbox', { name: 'Fail next request' })
    await expect(existing).toHaveCount(3)
    const first = await existing.first().elementHandle()
    const width = (await box(start)).width
    await fail.click()
    await start.press('Enter')
    const busy = btn(root, 'Loading')
    await expect(busy).toHaveAttribute('aria-busy', 'true')
    await expect(busy).toBeDisabled()
    await expect(busy).toBeFocused()
    expect((await box(busy)).width).toBe(width)
    await p.keyboard.press('Enter')
    await busy.click({ force: true })
    await expect(existing).toHaveCount(3)
    const retry = btn(root, 'Retry')
    await expect(status).toContainText('Could not load more items')
    await expect(retry).toBeFocused()
    await expect(existing).toHaveCount(3)
    await retry.press('Space')
    await expect(existing).toHaveCount(6)
    await expect(status).toContainText('Showing 6 / 9')
    await expect(start).toBeFocused()
    await start.press('Enter')
    await expect(existing).toHaveCount(9)
    expect(await first!.evaluate(n => n.isConnected)).toBe(true)
    await expect(status).toContainText('All items shown')
    await expect(status).toBeFocused()
    await expect(start).toHaveCount(0)
    await btn(root, 'Reset example').click()
    await expect(existing).toHaveCount(3)
    await start.click()
    await btn(root, 'Reset example').click()
    await p.waitForTimeout(1050)
    await expect(existing).toHaveCount(3)
    await expect(start).toBeEnabled()
  })

  test('disabled and unknown totals do not imply numeric pages, repeated input cannot duplicate a request', async ({
    page: p,
  }) => {
    await open(p)
    const cleanup = await mount(p)
    const host = p
      .locator('[data-workspace-design]')
      .filter({ has: nav(p, 'Pagination') })
      .last()
    const more = btn(host, 'Load more')
    await expect(host.getByText('0 items shown', { exact: true })).toBeVisible()
    await btn(p, 'Lock').click()
    await expect(more).toBeDisabled()
    await more.click({ force: true })
    await expect(more).toBeDisabled()
    await btn(p, 'Lock').click()
    await more.click()
    const pending = btn(host, 'Loading')
    await expect(pending).toBeDisabled()
    await pending.click({ force: true })
    await p.keyboard.press('Space')
    await expect(host.getByText('1 item shown', { exact: true })).toBeVisible()
    await cleanup.evaluate(stop => stop())
  })

  test('appending content keeps keyboard focus in view without following pointer activation', async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 390, height: 750 })
    await open(p)
    const root = append(p)
    const start = btn(root, 'Load more')
    await start.scrollIntoViewIfNeeded()
    await start.click()
    const top = (await box(root)).y
    await expect(root.getByRole('listitem')).toHaveCount(6)
    expect((await box(root)).y).toBe(top)
    await btn(root, 'Reset example').click()
    await start.scrollIntoViewIfNeeded()
    await start.press('Enter')
    await expect(root.getByRole('listitem')).toHaveCount(6)
    await expect(start).toBeFocused()
    await expect(start).toBeInViewport({ ratio: 1 })
    await start.press('Enter')
    await expect(root.getByRole('status')).toBeFocused()
    await expect(root.getByRole('status')).toBeInViewport({ ratio: 1 })
  })
  test.describe('touch', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    test('fits touch buttons and larger labels without clipping at mobile widths', async ({ page: p }) => {
      for (const theme of ['light', 'dark']) {
        await open(p, theme)
        await expect(numbers(a(p))).toHaveText(['1', '5', '20'])
        await forward(b(p)).tap()
        await expect(current(a(p))).toHaveText('6')
        await expect(nav(p, 'Compact pages')).toHaveAttribute('data-variant', 'compact')
        await noOverflow(p)
        await p.getByRole('combobox', { name: 'Items per page' }).tap()
        await p.getByRole('option', { name: '50 per page' }).tap()
        await expect(current(nav(p, 'Pages with range'))).toHaveText('1')
        await p.setViewportSize({ width: 320, height: 690 })
        await expect(a(p)).toHaveAttribute('data-variant', 'compact')
        await noOverflow(p)
        await p.setViewportSize({ width: 390, height: 844 })
      }
    })
  })
})
