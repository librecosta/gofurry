import { expect, test, type Locator, type Page } from '@playwright/test'

const section = (page: Page, title: string) =>
  page
    .locator('article section')
    .filter({ has: page.getByRole('heading', { name: title, exact: true, level: 2 }) })
const button = (host: Locator, name: string) => host.getByRole('button', { name, exact: true })
const flow = (page: Page) => section(page, 'Content transitions')
const rect = (el: Locator) =>
  el.evaluate(node => {
    const { width, height } = node.getBoundingClientRect()
    return { width, height }
  })
async function open(page: Page, theme = 'light') {
  await page.goto('/workspace/lab/ui/?appearance=' + theme + '#content-states')
  await expect(page.locator('article h1')).toHaveText('States')
  await page.evaluate(() => document.fonts.ready)
}
async function freeze(page: Page) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await open(page)
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))
}

test.describe('Workspace content states', () => {
  test.use({ viewport: { width: 1440, height: 1440 } })
  test.beforeEach(({ page }) => {
    page.on('pageerror', error => {
      throw error
    })
    page.on('request', request => {
      if (request.method() !== 'GET' || request.url().includes('/api/'))
        throw Error('Unexpected business request')
    })
  })
  test('Prints keeps its viewBox, compact text needs no media and static examples stay quiet', async ({
    page,
  }) => {
    await open(page)
    const samples = section(page, 'EmptyState')
    const art = samples.locator('svg.prints')
    await expect(art).toHaveAttribute('viewBox', '0 0 240 168')
    expect(await rect(art)).toEqual({ width: 120, height: 84 })
    await expect(art.locator('g')).toHaveCount(2)
    await expect(art).toHaveAttribute('aria-hidden', 'true')
    await expect(samples.getByRole('heading', { level: 3, name: 'Your gallery is empty' })).toBeVisible()
    await expect(samples.getByRole('status').or(samples.getByRole('alert'))).toHaveCount(0)
    const compact = samples.locator('[data-variant="compact"]')
    await expect(compact).toHaveText(['No tags yet', 'No matching folders'])
    await expect(compact.first().locator('[aria-hidden=true] svg')).toHaveCSS('width', '20px')
    await expect(compact.last().locator('svg,button,h3')).toHaveCount(0)
    expect((await rect(compact.last())).height).toBe(20)
    const upload = button(samples, 'Upload images')
    await expect(upload).toHaveAttribute('data-variant', 'primary')
    await upload.press('Enter')
    await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(3)
    await page.keyboard.press('Escape')
    await expect(upload).toBeFocused()
  })

  test('only the four Phosphor glyphs differ between Regular and Duotone across themes and widths', async ({
    page,
  }) => {
    for (const theme of ['light', 'dark']) {
      await open(page, theme)
      const comparison = section(page, 'Standard icons')
      const groups = comparison.getByRole('group')
      await expect(groups).toHaveCount(2)
      const measure = (group: Locator) =>
        group.locator('[data-variant=standard]').evaluateAll(nodes =>
          nodes.map(node => {
            const box = node.parentElement!.getBoundingClientRect()
            const svg = node.querySelector('svg')!
            const ink = getComputedStyle(svg)
            return {
              text: node.textContent,
              background: getComputedStyle(node.parentElement!).backgroundColor,
              size: ink.width,
              color: ink.color,
              hidden: svg.parentElement!.ariaHidden,
              layout: [node, ...node.querySelectorAll('svg,h4,p,button')].map(child => {
                const { x, y, width, height } = child.getBoundingClientRect()
                return [x - box.x, y - box.y, width, height]
              }),
            }
          }),
        )
      for (const width of [1440, 1280, 960, 390]) {
        await page.setViewportSize({ width, height: 1100 })
        const a = await measure(groups.first())
        expect(a).toHaveLength(4)
        expect(a.every(icon => icon.size === '36px' && icon.hidden === 'true')).toBe(true)
        expect(await measure(groups.last())).toEqual(a)
        expect(
          await page
            .locator('article')
            .evaluate(
              el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
            ),
        ).toBe(true)
      }
      for (const group of [groups.first(), groups.last()]) {
        await expect(group.getByRole('heading', { level: 4 })).toHaveText([
          'This folder is empty',
          'No matching images',
          'Unable to load images',
          'No history yet',
        ])
        await expect(group.getByRole('button')).toHaveCount(3)
        await expect(group.locator('[data-variant=standard]').last().locator('p,button')).toHaveCount(0)
      }
      const paths = (group: Locator) =>
        group.locator('svg').evaluateAll(nodes => nodes.map(node => node.innerHTML))
      const regular = await paths(groups.first()),
        duotone = await paths(groups.last())
      expect(regular.every((glyph, i) => glyph !== duotone[i])).toBe(true)
    }
  })

  test('retry is single-flight, can fail repeatedly then recover, append retains previous data', async ({
    page,
  }) => {
    await freeze(page)
    const demo = section(page, 'ErrorState')
    const retry = button(demo, 'Retry')
    const fail = demo.getByRole('switch')
    const reset = button(demo, 'Reset')
    const status = demo.getByRole('status')
    await expect(status).toHaveCount(1)
    await expect(retry).toHaveAttribute('data-variant', 'secondary')
    const size = await rect(retry)
    const region = await rect(demo)
    await fail.click()
    await retry.press('Enter')
    await expect(retry).toBeDisabled()
    await expect(retry).toBeFocused()
    await expect(retry).toHaveAttribute('aria-busy', 'true')
    expect(await rect(retry)).toEqual(size)
    expect(await rect(demo)).toEqual(region)
    await expect(demo.locator('svg[class*=spinner]')).toHaveCount(1)
    await expect(demo.locator('[data-shape]')).toHaveCount(0)
    await page.clock.runFor(700)
    await page.keyboard.press('Space')
    await page.clock.runFor(500)
    await expect(status).toContainText('Still unavailable')
    await expect(retry).toBeFocused()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await fail.click()
    await retry.press('Enter')
    await page.clock.runFor(1200)
    await expect(reset).toBeFocused()
    const images = demo.getByRole('img')
    await expect(images).toHaveCount(3)
    await button(demo, 'Load more').click()
    await page.clock.runFor(1200)
    await expect(status).toContainText('Could not load more items')
    await expect(images).toHaveCount(3)
    await retry.click()
    await page.clock.runFor(1200)
    await expect(images).toHaveCount(4)
    await expect(status).toContainText('All items shown')
    await reset.click()
    await retry.click()
    await reset.click()
    await page.clock.runFor(1800)
    await expect(retry).toBeEnabled()
    await expect(images).toHaveCount(0)
  })

  test('five outcomes have distinct headings, summaries and ordered local actions', async ({ page }) => {
    await open(page, 'dark')
    const demo = section(page, 'ResultState')
    const select = demo.getByRole('combobox', { name: 'Result type' })
    const outcomes = [
      ['Success', 'success', 'Import complete', '24 images', 1],
      ['Info', 'info', 'Import history', 'available in your gallery', 0],
      ['Failed', 'error', 'Import failed', 'Check your files', 1],
      ['Restricted', 'restricted', 'Access restricted', 'permission', 1],
      [
        'Partial',
        'warning',
        'Some images were skipped',
        '22 images were imported. 2 could not be processed.',
        2,
      ],
    ] as const
    for (const [label, tone, title, detail, count] of outcomes) {
      await select.click()
      await page.getByRole('option', { name: label, exact: true }).click()
      const result = demo.locator('[data-variant=result]')
      await expect(result).toHaveAttribute('data-tone', tone)
      await expect(result.getByRole('heading', { level: 3 })).toHaveText(title)
      await expect(result.locator('p')).toContainText(detail)
      await expect(result.locator('[aria-hidden=true] svg')).toHaveCSS('width', '44px')
      await expect(result.getByRole('button')).toHaveCount(count)
    }
    const details = button(demo, 'View details')
    await select.press('Tab')
    await expect(details).toBeFocused()
    await details.press('Space')
    await expect(page.getByRole('dialog')).toContainText('Sunset.tiff')
    await page.keyboard.press('Escape')
    await expect(details).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(button(demo, 'Done')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(select).toBeFocused()
    await expect(demo.getByRole('heading', { level: 3 })).toHaveText('Import history')
  })

  test('a first read reserves space and never leaks a stale empty or failed result', async ({ page }) => {
    await freeze(page)
    const host = flow(page)
    const area = host.getByRole('region', { name: 'Images' })
    const frame = await rect(host)
    const images = area.getByRole('img')
    const blocks = area.locator('[data-shape=block]')
    const ready = button(host, 'Load images')
    const empty = button(host, 'Empty folder')
    const failure = button(host, 'Read failure')
    await expect(area).toHaveText('Choose a scenario to load images')
    await empty.click()
    await expect(area).toHaveAttribute('aria-busy', 'true')
    await expect(blocks).toHaveCount(3)
    await expect(area).toHaveText('')
    await page.clock.runFor(850)
    await failure.click()
    await page.clock.runFor(500)
    await expect(blocks).toHaveCount(3)
    await expect(area).toHaveText('')
    await page.clock.runFor(700)
    await expect(area.getByRole('heading')).toHaveText('Unable to load images')
    const retry = button(area, 'Retry')
    await retry.press('Enter')
    await expect(retry).toBeFocused()
    await expect(retry).toBeDisabled()
    await expect(blocks).toHaveCount(0)
    await page.clock.runFor(1200)
    await expect(ready).toBeFocused()
    await expect(images).toHaveCount(3)
    expect(await rect(host)).toEqual(frame)
    await empty.click()
    await page.clock.runFor(1200)
    await expect(area.getByRole('heading')).toHaveText('This folder is empty')
    await expect(area.getByRole('button')).toHaveCount(0)
    await ready.press('Enter')
    await expect(area).toHaveText('')
    const size = await rect(blocks.first())
    await page.clock.runFor(1200)
    await expect(images).toHaveCount(3)
    expect(await rect(images.first())).toEqual(size)
    await expect(area).toHaveAttribute('aria-busy', 'false')
    expect(await rect(host)).toEqual(frame)
  })

  test('filtering and refresh leave images in place, clear or retry restores data and focus', async ({
    page,
  }) => {
    await freeze(page)
    const host = flow(page)
    const area = host.getByRole('region')
    const status = host.getByRole('status')
    const images = area.getByRole('img')
    const filter = button(host, 'AVIF only')
    const refresh = button(host, 'Fail refresh')
    await button(host, 'Load images').click()
    await page.clock.runFor(1200)
    const initial = await rect(host)
    const sources = () => images.evaluateAll(nodes => nodes.map(img => img.getAttribute('src')))
    const before = await sources()
    expect(before).toHaveLength(3)
    await filter.press('Space')
    await page.clock.runFor(149)
    await expect(area).toHaveAttribute('aria-busy', 'true')
    await expect(status).toHaveCount(0)
    await page.clock.runFor(1)
    await expect(status).toHaveText('Updating')
    expect(await sources()).toEqual(before)
    await page.clock.runFor(1050)
    await expect(status).toHaveCount(1)
    await expect(area.getByRole('heading')).toHaveText('No images match your filters')
    await expect(filter).toHaveAttribute('aria-pressed', 'true')
    await button(area, 'Clear filters').press('Enter')
    await expect(filter).toBeFocused()
    await expect(filter).toHaveAttribute('aria-pressed', 'false')
    expect(await sources()).toEqual(before)
    const retained = await images.first().elementHandle()
    await refresh.press('Enter')
    await page.clock.runFor(650)
    await expect(status).toHaveText('Updating')
    await expect(area.locator('[data-shape]')).toHaveCount(0)
    await page.clock.runFor(550)
    await expect(status).toContainText('Refresh failed')
    await expect(refresh).toBeFocused()
    expect(await sources()).toEqual(before)
    expect(await rect(host)).toEqual(initial)
    const retry = button(host, 'Retry')
    await retry.press('Space')
    await expect(retry).toBeDisabled()
    await page.clock.runFor(1200)
    await expect(status).toHaveCount(0)
    await expect(refresh).toBeFocused()
    await expect(area).toHaveAttribute('aria-busy', 'false')
    expect(await retained.evaluate(el => el.isConnected)).toBe(true)
    expect(await sources()).toEqual(before)
    expect(await rect(host)).toEqual(initial)
  })

  test('superseding, resetting and leaving the gallery cancel each outstanding simulation', async ({
    page,
  }) => {
    await freeze(page)
    const timers = await page.evaluateHandle(() => {
      const pending = new Set<number>()
      const host: Window = window
      const schedule = host.setTimeout,
        clear = host.clearTimeout
      host.setTimeout = (fn, delay, ...args) => {
        const id = schedule(fn, delay, ...args)
        if (delay === 1200) pending.add(id)
        return id
      }
      host.clearTimeout = id => {
        if (id !== undefined) pending.delete(id)
        clear(id)
      }
      return pending
    })
    const count = () => timers.evaluate(items => items.size)
    await button(flow(page), 'Empty folder').click()
    expect(await count()).toBe(1)
    await button(flow(page), 'Load images').click()
    expect(await count()).toBe(1)
    await button(flow(page), 'Reset').click()
    expect(await count()).toBe(0)
    await button(flow(page), 'Read failure').click()
    await button(section(page, 'ErrorState'), 'Retry').click()
    expect(await count()).toBe(2)
    await page.locator('nav a[href="#loading"]').click()
    await expect(page.locator('article h1')).toHaveText('Loading')
    expect(await count()).toBe(0)
    await page.clock.runFor(2000)
    await page.locator('nav a[href="#content-states"]').click()
    await expect(flow(page).getByRole('region')).toHaveText('Choose a scenario to load images')
  })

  test('long text and two actions wrap in a narrow host, localized captions survive zoom and reduced motion', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page)
    const demo = section(page, 'ResultState')
    await demo.evaluate(el => el.scrollIntoView({ block: 'center' }))
    await demo.getByRole('combobox').click()
    await page.getByRole('option', { name: 'Partial' }).click()
    const result = demo.locator('[data-variant=result]')
    await result.evaluate(node => {
      node.style.width = '122px'
      node.querySelector('p')!.textContent = '无法导入很长的文件名 Archive2018to2026WinterFinalEdition.webp'
    })
    const buttons = result.getByRole('button')
    expect((await rect(result.locator('p'))).height).toBeGreaterThan(40)
    expect(
      await buttons.evaluateAll(
        items => items[0].getBoundingClientRect().bottom <= items[1].getBoundingClientRect().top,
      ),
    ).toBe(true)
    expect(await result.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.getByRole('button', { name: '简体中文', exact: true }).click()
    await expect(result.getByRole('heading')).toHaveText('部分图片未能导入')
    await expect(result).toContainText('已导入 22 张图片')
    const area = page.getByRole('region', { name: '图片内容' })
    await page.getByRole('button', { name: '读取失败', exact: true }).click()
    await expect(area.locator('[data-shape=block]')).toHaveCount(3)
    expect(await area.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0)
    await expect(area.getByRole('heading')).toHaveText('无法加载图片')
    await button(area, '重试').click()
    await expect(area.locator('svg[class*=spinner]')).toHaveCSS('animation-name', 'none')
    await expect(area.getByRole('img')).toHaveCount(3)
    await page.setViewportSize({ width: 960, height: 880 })
    expect(
      await page.locator('article').evaluate(el => {
        el.style.zoom = '2'
        return el.scrollWidth <= el.clientWidth
      }),
    ).toBe(true)
  })
})
